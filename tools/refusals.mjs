/** Why a run does not start: the checkout under test (rule 2), and this repository for a proof (rule 10). */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
const load = (dir, script) => import(pathToFileURL(path.join(dir, 'scripts', script)).href);

/** Rule 2 — an empty list means the checkout may be tested. The plugin and Node checks are the checkout's own. */
export async function checkoutRefusals(dir, { nodeVersion = process.version } = {}) {
  if (!fs.existsSync(path.join(dir, '.git')) || !fs.existsSync(path.join(dir, '.nvmrc'))) {
    return [`no GuestFlow checkout at ${dir} (--guestflow <folder> or GUESTFLOW_DIR)`];
  }
  const out = [];
  const status = git(dir, 'status', '--porcelain');
  const dirty = status.status === 0 ? status.stdout.split('\n').filter(Boolean) : [`git status failed: ${status.stderr.trim()}`];
  if (dirty.length) out.push(`${dir} has uncommitted changes: ${dirty.slice(0, 5).join(', ')}${dirty.length > 5 ? ', …' : ''}`);
  const { lockProblems } = await load(dir, 'fetch-plugins.mjs');
  out.push(...lockProblems(dir));
  const { nodeMatches } = await load(dir, 'verify.mjs');
  const nvmrc = fs.readFileSync(path.join(dir, '.nvmrc'), 'utf8').trim();
  if (!nodeMatches(nodeVersion, nvmrc)) out.push(`Node ${nodeVersion.replace(/^v/, '')} does not match the checkout's .nvmrc (${nvmrc})`);
  return out;
}

/** Rule 10 — a proof names a commit anyone can read: nothing uncommitted, `HEAD` on a branch or tag of `origin`. */
export function repositoryRefusals(dir) {
  const out = [];
  if (git(dir, 'status', '--porcelain').stdout.trim()) out.push('guestflow-e2e has uncommitted work');
  const fetched = git(dir, 'fetch', '--quiet', '--prune', '--tags', 'origin');
  if (fetched.status !== 0) out.push(`guestflow-e2e: git fetch origin failed (${fetched.stderr.trim()})`);
  else if (!git(dir, 'branch', '-r', '--contains', 'HEAD').stdout.trim()) out.push('guestflow-e2e has unpushed work: HEAD is on no branch of origin');
  return out;
}
