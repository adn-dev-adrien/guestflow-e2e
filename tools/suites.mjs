/** The three Playwright suites as steps to run, from this repository, against the checkout. */
import { spawn } from 'node:child_process';
import checkout from './checkout.cjs';

const { E2E_ROOT, fromGuestflow } = checkout;

const playwright = (args, env) => ({ cmd: 'npx', args: ['playwright', 'test', ...args], cwd: E2E_ROOT, env });
const wipe = (env) => ({ cmd: process.execPath, args: ['wipe-db.js'], cwd: E2E_ROOT, env });

/** → the steps of `e2e` (smoke), `bare` or `prod`; `args` go to Playwright (a spec path, `--headed`…). */
export function suiteSteps(suite, args = [], env = {}) {
  if (suite === 'e2e') return [wipe(env), playwright(args, env)];
  if (suite === 'bare') {
    const bare = { ...env, GUESTFLOW_E2E_DB_PATH: process.env.GUESTFLOW_E2E_DB_PATH || '/tmp/guestflow-e2e-bare.db' };
    return [wipe(bare), playwright(['-c', 'playwright.bare.config.js', ...args], bare)];
  }
  // prod/serve.js builds only what is missing: a build left by another commit would be the one tested.
  if (suite === 'prod') {
    return [
      { cmd: 'npm', args: ['run', 'build'], cwd: fromGuestflow('client'), env },
      { cmd: process.execPath, args: ['scripts/build-plugin-packages.mjs'], cwd: fromGuestflow(), env },
      playwright(['-c', 'playwright.prod.config.js', ...args], env),
    ];
  }
  throw new Error(`unknown suite "${suite}" (e2e, bare, prod)`);
}

/** Playwright's closing line (`  148 passed (3.2m)`): the tests that passed, 0 when it shows none. */
export function passedCount(output) {
  const m = output.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').match(/^\s*(\d+) passed/m);
  return m ? Number(m[1]) : 0;
}

function runStep({ cmd, args, cwd, env }) {
  return new Promise((resolve) => {
    let tail = '';
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['inherit', 'pipe', 'pipe'] });
    const keep = (stream) => (chunk) => { stream.write(chunk); tail = (tail + chunk).slice(-200_000); };
    child.stdout.on('data', keep(process.stdout));
    child.stderr.on('data', keep(process.stderr));
    child.on('error', (err) => resolve({ ok: false, output: err.message }));
    child.on('close', (code) => resolve({ ok: code === 0, output: tail }));
  });
}

/** Runs the steps of one suite, stopping at the first red one. → `{ ok, passed }` */
export async function runSuite(steps, run = runStep) {
  let output = '';
  for (const step of steps) {
    const result = await run(step);
    output = result.output;
    if (!result.ok) return { ok: false, passed: passedCount(output) };
  }
  return { ok: true, passed: passedCount(output) };
}
