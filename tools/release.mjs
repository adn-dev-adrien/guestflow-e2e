#!/usr/bin/env node
/**
 * `npm run release [-- --no-matrix | --redo | --guestflow <folder>]` — the proof a GuestFlow release requires
 * (specs/tech/e2e-repository.md rules 10, 12): smoke, bare install, production build and the removal matrix on the
 * checkout's `HEAD`, then the commit status `local/e2e` on that SHA, green or red.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import checkout from './checkout.cjs';
import { checkoutRefusals, repositoryRefusals } from './refusals.mjs';
import { runSuite, suiteSteps } from './suites.mjs';

export const CONTEXT = 'local/e2e';
export const DESCRIPTION_MAX = 140;
const SUITES = [['e2e', 'smoke'], ['bare', 'bare'], ['prod', 'production build']];

/** The status description, ≤ 140 characters: what is red first, then the commit of the tests, their number and the matrix. */
export function statusDescription({ e2eSha, tests, matrix, red = [] }) {
  const parts = [`guestflow-e2e ${e2eSha.slice(0, 9)}`, `${tests} tests`, matrix ? `matrix ${matrix.jobs} jobs${matrix.ran < matrix.jobs ? `, ${matrix.ran} rerun` : ''}` : 'no matrix'];
  const text = (red.length ? [`RED: ${red.join(', ')}`, ...parts] : parts).join(' · ');
  return text.length > DESCRIPTION_MAX ? `${text.slice(0, DESCRIPTION_MAX - 1)}…` : text;
}

/** The whole run; every effect comes through `deps`, so the unit tests never call GitHub. → the exit code */
export async function release(argv, deps) {
  const refused = await deps.refusals();
  if (refused.length) {
    deps.log(`release refused:\n  ${refused.join('\n  ')}`);
    return 1;
  }
  const before = deps.shas();
  const red = [];
  if (!await deps.quality()) red.push('npm test');
  let tests = 0;
  // As `npm run verify` ran them: CI reporters, four workers for the smoke suite, one for the others.
  for (const [suite, name] of SUITES) {
    const result = await deps.suite(suite, { CI: 'true', ...(suite === 'e2e' ? { E2E_WORKERS: process.env.E2E_WORKERS || '4' } : {}) });
    tests += result.passed;
    // A suite that ran no test (a stray `test.skip`, a wrong folder) proves nothing.
    if (!result.ok || !result.passed) red.push(name);
  }
  let matrix = null;
  if (!argv.includes('--no-matrix')) {
    matrix = await deps.matrix({ redo: argv.includes('--redo') });
    if (matrix.code !== 0) red.push(matrix.refused ? 'matrix not run' : 'matrix');
    if (matrix.refused) matrix = null;
  }
  const after = deps.shas();
  if (after.guestflow !== before.guestflow || after.e2e !== before.e2e) {
    deps.log('proof not published: a HEAD moved during the run');
    return 1;
  }
  // An edit made during the run was tested without being in either commit.
  const changed = await deps.treeRefusals();
  if (changed.length) {
    deps.log(`proof not published:\n  ${changed.join('\n  ')}`);
    return 1;
  }
  const status = { context: CONTEXT, state: red.length ? 'failure' : 'success', description: statusDescription({ e2eSha: before.e2e, tests, matrix, red }) };
  const error = deps.post(before.guestflow, status);
  deps.log(error ? `proof not published: ${error}` : `${CONTEXT} ${status.state} published on ${before.guestflow} — ${status.description}`);
  return red.length || error ? 1 : 0;
}

const sh = (cmd, args, cwd) => spawnSync(cmd, args, { cwd, encoding: 'utf8' });
const head = (dir) => sh('git', ['rev-parse', 'HEAD'], dir).stdout.trim();

async function realDeps(argv) {
  const { GUESTFLOW, E2E_ROOT } = checkout;
  const matrixTool = await import('./matrix.mjs');
  const treeRefusals = async () => [...repositoryRefusals(E2E_ROOT), ...await checkoutRefusals(GUESTFLOW)];
  const refusals = await treeRefusals();
  if (!refusals.length) refusals.push(...matrixTool.matrixRefusals({ redo: argv.includes('--redo'), noMatrix: argv.includes('--no-matrix') }));
  let repo = null;
  // The status cannot be posted on a commit GitHub does not hold: say so before an hour of tests, not after.
  if (!refusals.length) {
    const { repoSlug } = await import(pathToFileURL(path.join(GUESTFLOW, 'scripts', 'verify.mjs')).href);
    repo = repoSlug(sh('git', ['remote', 'get-url', 'origin'], GUESTFLOW).stdout);
    if (!repo || sh('gh', ['api', `repos/${repo}/commits/${head(GUESTFLOW)}`, '--silent'], GUESTFLOW).status !== 0) {
      refusals.push('the checkout\'s HEAD is not on GitHub, or gh is not authenticated: nothing could be published');
    }
  }
  return {
    refusals: () => refusals,
    treeRefusals,
    quality: () => spawnSync('npm', ['test'], { cwd: E2E_ROOT, stdio: 'inherit' }).status === 0,
    shas: () => ({ guestflow: head(GUESTFLOW), e2e: head(E2E_ROOT) }),
    suite: (suite, env) => runSuite(suiteSteps(suite, [], env)),
    matrix: async (options) => matrixTool.all(options),
    post: (sha, { context, state, description }) => {
      const posted = sh('gh', ['api', `repos/${repo}/statuses/${sha}`, '-f', `state=${state}`, '-f', `context=${context}`, '-f', `description=${description}`, '--silent'], GUESTFLOW);
      return posted.status === 0 ? null : (posted.stderr || 'gh api failed').trim();
    },
    log: (text) => console.log(text),
  };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const argv = checkout.withoutCheckoutFlag(process.argv.slice(2));
  const unknown = argv.filter((a) => !['--no-matrix', '--redo'].includes(a));
  if (unknown.length || argv.length > 1) {
    console.error(`usage: npm run release [-- --no-matrix | --redo | --guestflow <folder>] ${unknown.length ? ` (unknown: ${unknown.join(' ')})` : ''}`);
    process.exit(2);
  }
  process.exit(await release(argv, await realDeps(argv)));
}
