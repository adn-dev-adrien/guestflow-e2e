#!/usr/bin/env node
/**
 * The quality rules of the tests (GuestFlow specs/tech/test-suite-diet.md rules 4 to 10), run by `npm test`: no refused
 * pattern, no path of a developer's machine, and no literal date added since this repository's first commit. The last two
 * judgements are the checkout's own.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import checkout from './checkout.cjs';
import { main as patterns } from './check-e2e-patterns.mjs';

const { E2E_ROOT, GUESTFLOW } = checkout;
const fromCheckout = (script) => import(pathToFileURL(path.join(GUESTFLOW, 'scripts', script)).href);
const { machinePaths } = await fromCheckout('check-machine-paths.mjs');
const { parseAddedLines, findDateBombs, localToday } = await fromCheckout('check-test-dates.mjs');

const git = (...args) => execFileSync('git', args, { cwd: E2E_ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
const read = (file) => fs.readFileSync(path.join(E2E_ROOT, file), 'utf8');

const found = [];
for (const file of git('ls-files', '-z').split('\0').filter((f) => /\.[cm]?js$/.test(f) && fs.existsSync(path.join(E2E_ROOT, f)))) {
  found.push(...machinePaths(read(file)).map((hit) => `${file}:${hit.line}  machine path ${hit.literal}…`));
}
// A full clone is needed: in a shallow one the first commit is `HEAD`, and nothing is read.
const first = git('rev-list', '--max-parents=0', 'HEAD').trim();
// The checkout's judgement knows a test file by its folder: everything here sits under `e2e/` as it did there.
const added = parseAddedLines(git('diff', '--unified=0', '--no-renames', '--diff-filter=AM', first))
  .map((f) => ({ file: `e2e/${f.file}`, content: read(f.file), added: f.added }));
found.push(...findDateBombs({ files: added, today: localToday() }).map((b) => `${b.file.slice(4)}:${b.line}  literal date ${b.literal}`));

if (found.length) console.error(`Refused (GuestFlow test-suite-diet rules):\n  ${found.join('\n  ')}`);
else console.log('machine paths and added literal dates: none.');
process.exit(patterns() || (found.length ? 1 : 0));
