'use strict';
// GuestFlow specs/plugins/plugin-removal-resilience.md rules 20-36 — the matrix (its tree helpers are tested in GuestFlow).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { GUESTFLOW } = require('../tools/checkout.cjs');

const ROOT = path.resolve(__dirname, '..');
const tool = () => import(pathToFileURL(path.join(ROOT, 'tools', 'matrix.mjs')).href);
const checkoutTool = () => import(pathToFileURL(path.join(GUESTFLOW, 'scripts', 'plugin-removal.mjs')).href);
const script = fs.readFileSync(path.join(ROOT, 'tools', 'matrix.mjs'), 'utf8');

test('rule 36: `all` plans the bare pass, the two sweep shards and one cell per plugin, each job on its own ports', async () => {
  const { planJobs } = await tool();
  const { listPlugins } = await checkoutTool();
  const jobs = planJobs(GUESTFLOW);
  const ids = listPlugins(GUESTFLOW);
  assert.deepEqual(jobs.map((j) => j.name), ['bare', 'sweep 1/2', 'sweep 2/2', ...ids.map((id) => `cell ${id}`)]);
  assert.deepEqual(jobs[0].args, ['bare']);
  assert.deepEqual(jobs[1].args.slice(0, 3), ['sweep', '--shard', '1/2']);
  assert.deepEqual(jobs[2].args.slice(0, 3), ['sweep', '--shard', '2/2']);
  const ports = jobs.flatMap((j) => {
    if (j.args[0] === 'cell') return [Number(j.args[j.args.indexOf('--port') + 1]), Number(j.args[j.args.indexOf('--snapshot-port') + 1])];
    if (j.args[0] === 'sweep') return [Number(j.args[j.args.indexOf('--port') + 1])];
    return [];
  });
  assert.equal(new Set(ports).size, ports.length, 'no two jobs, no cell and its snapshot server, share a port');
  assert.ok(ports.length > 2 * ids.length);
  jobs.filter((j) => j.args[0] === 'cell').forEach((j) => {
    assert.equal(Number(j.args[j.args.indexOf('--snapshot-port') + 1]), Number(j.args[j.args.indexOf('--port') + 1]) + 2);
  });
});

test('rule 36: `all` runs jobs three at a time by default, from copies under TMPDIR, refuses a Node that is not the .nvmrc one, and exits 1 on any red', () => {
    assert.match(script, /flag\('--jobs', '3'\)/);
  assert.match(script, /checkoutRefusals\(GUESTFLOW\)/);
  assert.match(script, /gf-removal-all-/);
  assert.match(script, /--sandbox/);
  assert.match(script, /red\.length \? 1 : 0/);
  assert.match(script, /logs: \$\{folder\}/);
  assert.match(script, /claimPorts\(planned, taken\)/, 'a port block that answers is skipped, not shared');
});

test('rule 36: the failing titles of a step log are the node `✖` lines and the numbered Playwright failures', async () => {
  const { failingTitles } = await checkoutTool();
  const log = ['✔ fine (1ms)', '✖ rule 3: reads a plugin it does not name (12.5ms)', '  1) [chromium] › removal.spec.js:10:5 › the page loads', '✖ failing tests:', '✖ rule 3: reads a plugin it does not name (2ms)'].join('\n');
  assert.deepEqual(failingTitles(log), ['rule 3: reads a plugin it does not name', '[chromium] › removal.spec.js:10:5 › the page loads']);
  assert.equal(failingTitles(Array.from({ length: 9 }, (_, i) => `✖ t${i}`).join('\n')).length, 3);
});

test('rule 36: a job of `all` running past its cap is reported red and killed with every process it started, a detached one too', async () => {
  const { runJob, JOB_TIMEOUT_MS } = await tool();
  assert.equal(JOB_TIMEOUT_MS, 45 * 60 * 1000);
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gf-cap-'));
  try {
    const pidFile = path.join(folder, 'pids');
    const script = path.join(folder, 'job.js');
    // A step (spawnSync, like the cell's) that starts a detached server, as Playwright does with its webServer, then hangs.
    fs.writeFileSync(script, `
      const { spawn, spawnSync } = require('child_process');
      const server = spawn('sleep', ['60'], { detached: true, stdio: 'ignore' });
      require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(server.pid));
      spawnSync('sleep', ['60']);
    `);
    const r = await runJob({ name: 'cell fx', args: [] }, { folder, script, timeoutMs: 5000 });
    assert.equal(r.ok, false);
    assert.match(r.failing[0], /killed after/);
    const server = Number(fs.readFileSync(pidFile, 'utf8'));
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    for (let i = 0; i < 50 && alive(server); i += 1) await new Promise((res) => setTimeout(res, 20));
    assert.equal(alive(server), false, 'the detached server the job started is gone');
    assert.equal(fs.existsSync(path.join(folder, 'sandbox-cell_fx')), false, 'the copy of the tree is removed, red or green');
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('rule 36: the cap kills a job with the steps it started, none left running', async () => {
  const { killGroup } = await tool();
  const { spawn } = require('child_process');
  const job = spawn(process.execPath, ['-e', "const c = require('child_process').spawn('sleep', ['30'], { stdio: 'ignore' }); console.log(c.pid); setInterval(() => {}, 1000);"], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const grandchild = await new Promise((resolve) => job.stdout.once('data', (d) => resolve(Number(String(d).trim()))));
  const closed = new Promise((resolve) => job.once('close', resolve));
  killGroup(job);
  await closed;
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  for (let i = 0; i < 50 && alive(grandchild); i += 1) await new Promise((r) => setTimeout(r, 20));
  assert.equal(alive(grandchild), false, 'the step the job started is gone too');
});

test('rule 36: removal:all kills its running jobs when it is interrupted', () => {
  const source = script;
  const all = source.slice(source.indexOf('async function all('));
  assert.match(all, /SIGNAL_CODES = \{ SIGHUP: 129, SIGINT: 130, SIGTERM: 143 \}/);
  assert.match(all, /killGroup\(child\);\s+fs\.rmSync\(child\.sandbox/);
});

test('rule 36: `all` starts the sweeps outside the --jobs workers', () => {
  assert.match(script, /const sweeps = queue\.filter\(\(j\) => j\.args\[0\] === 'sweep'\)/);
  assert.match(script, /sweeps\.forEach\(\(j\) => queue\.splice\(queue\.indexOf\(j\), 1\)\)/);
  assert.match(script, /Promise\.all\(\[\.\.\.sweeps\.map\(runOne\), \.\.\.Array\.from\(\{ length: concurrency \}, worker\)\]\)/);
});

test('rule 20: the snapshot server port is a flag of the cell, port + 2 by default', () => {
  const source = script;
  assert.match(source, /const snapshotPort = Number\(flag\('--snapshot-port', String\(port \+ 2\)\)\)/);
  assert.match(source, /SNAPSHOT_PORT: String\(snapshotPort\)/);
  assert.doesNotMatch(source, /SNAPSHOT_PORT: String\(port \+ 2\)/);
});

// specs/plugins/plugin-removal-resilience.md rule 24 (loop r1 R2a, 2026-11-28) — the cells' seed issues vouchers, so their environment holds the pepper.
test('rule 24: the cell and the sweep both run their steps with a GIFT_VOUCHER_PEPPER', () => {
  const source = script;
  const baseEnvs = source.match(/const baseEnv = \{[^}]*\};/g);
  assert.equal(baseEnvs.length, 2, 'the cell and the sweep');
  baseEnvs.forEach((line) => assert.match(line, /GIFT_VOUCHER_PEPPER: REMOVAL_PEPPER/));
  assert.match(source, /const REMOVAL_PEPPER = '[^']{16,}'/);
});

// specs/plugins/plugin-removal-resilience.md rule 26 (loop r1 R2c, 2026-11-28) — the sweep tries a plugin's blocker once its dependants are off.
test('rule 26: the toggle sweep expects REQUIRED_BY first and the plugin\'s own blocker only after deactivating its dependants', () => {
  const source = fs.readFileSync(path.join(ROOT, 'removal', 'toggle-sweep.spec.js'), 'utf8');
  const required = source.indexOf("toBe('REQUIRED_BY')");
  const dependants = source.indexOf('group.slice(1).reverse()');
  const blocker = source.indexOf('blocker.cause()');
  assert.ok(required > 0 && required < dependants && dependants < blocker, 'REQUIRED_BY, then the dependants, then the blocker');
});

// specs/plugins/plugin-removal-resilience.md rule 28 (loop r2 RR2-12, 2026-11-28) — a group holding the feed writes its seed back.
test('rule 28: the toggle sweep writes the Google Vacation Rentals seed back before its first move and after a purge reinstall, ahead of every expectCatchUp', () => {
  const source = fs.readFileSync(path.join(ROOT, 'removal', 'toggle-sweep.spec.js'), 'utf8');
  const helper = source.indexOf('const reseedFeed');
  const firstCatchUp = source.indexOf('await expectCatchUp(beforeActivation');
  const firstCall = source.indexOf('    reseedFeed();');
  const afterPurge = source.indexOf('reseedFeed();', source.indexOf('after the purge`);'));
  assert.ok(helper > 0 && firstCall > helper && firstCall < firstCatchUp, 'the reseed runs at the start of the case, before the first catch-up expectation');
  assert.ok(afterPurge > source.indexOf('after the purge`);'), 'and again right after the reinstall that follows a purge');
  const body = source.slice(helper, source.indexOf('const expectCatchUp'));
  assert.match(body, /partnerId/);
  assert.match(body, /enabled: true/);
  assert.match(body, /group\.includes\('google-vacation-rentals'\)/);
});

// specs/plugins/plugin-removal-resilience.md rule 33 — the cell prints the count and the criteria, and `--full-suite` keeps the old run.
test('rule 33: `cell` prints how many files it selected and why, and `--full-suite` still runs the whole server suite', () => {
  const source = script;
  assert.match(source, /args\.includes\('--full-suite'\)/);
  assert.match(source, /'--full-suite'\)\) \{\n\s+serverSuite\(step, root, work, null\);/);
  assert.match(source, /server-suite\.selection\.log/);
  assert.match(source, /server test files selected for the removal of/);
});
