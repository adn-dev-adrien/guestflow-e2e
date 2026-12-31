// GuestFlow specs/tech/e2e-repository.md rule 2 — no run on a checkout that is not the commit it names.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const tools = () => import(pathToFileURL(path.join(ROOT, 'tools', 'refusals.mjs')).href);
const git = (cwd, ...args) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd }).status, 0, args.join(' '));

// A checkout that holds what the refusals read: its .nvmrc and its two helpers.
function fakeCheckout(problems = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gf-checkout-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.writeFileSync(path.join(dir, '.nvmrc'), '24.1.0\n');
  fs.writeFileSync(path.join(dir, 'scripts', 'fetch-plugins.mjs'), `export const lockProblems = () => ${JSON.stringify(problems)};\n`);
  fs.writeFileSync(path.join(dir, 'scripts', 'verify.mjs'), "export const nodeMatches = (v, n) => v.replace(/^v/, '').startsWith(n.split('.')[0] + '.');\n");
  git(dir, 'init', '-q');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'one');
  return dir;
}

test('rule 2: a clean checkout on its Node is accepted; uncommitted changes, other plugins and another Node are each refused', async () => {
  const { checkoutRefusals } = await tools();
  const clean = fakeCheckout();
  const stale = fakeCheckout(['plugin sas : differs from the lock']);
  try {
    assert.deepEqual(await checkoutRefusals(clean, { nodeVersion: 'v24.2.0' }), []);
    assert.match((await checkoutRefusals(clean, { nodeVersion: 'v22.0.0' }))[0], /does not match/);
    assert.deepEqual(await checkoutRefusals(stale, { nodeVersion: 'v24.2.0' }), ['plugin sas : differs from the lock']);
    fs.writeFileSync(path.join(clean, 'left.txt'), 'x');
    assert.match((await checkoutRefusals(clean, { nodeVersion: 'v24.2.0' }))[0], /uncommitted changes: \?\? left\.txt/);
    assert.match((await checkoutRefusals(path.join(clean, 'nowhere')))[0], /no GuestFlow checkout/);
  } finally {
    [clean, stale].forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
  }
});

test('rule 2: --guestflow wins over GUESTFLOW_DIR, which wins over the sibling; the flag is not forwarded', () => {
  const read = (args, env) => spawnSync(process.execPath, ['-e', `const c = require(${JSON.stringify(path.join(ROOT, 'tools', 'checkout.cjs'))}); console.log(JSON.stringify([c.GUESTFLOW, c.withoutCheckoutFlag(process.argv.slice(1))]))`, '--', ...args], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  const out = (r) => JSON.parse(r.stdout);
  const a = path.resolve(os.tmpdir(), 'a');
  const b = path.resolve(os.tmpdir(), 'b');
  assert.deepEqual(out(read(['x.spec.js', '--guestflow', a], { GUESTFLOW_DIR: b })), [a, ['x.spec.js']]);
  assert.equal(out(read([], { GUESTFLOW_DIR: b }))[0], b);
  assert.equal(out(read([], {}))[0], path.join(ROOT, '..', 'guestFlow'));
});
