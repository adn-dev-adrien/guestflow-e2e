// GuestFlow specs/tech/e2e-repository.md rules 10 and 12 — the `local/e2e` status, its refusals, and `--redo`. Nothing here
// calls GitHub: every effect of the release comes through its `deps`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const load = (name) => import(pathToFileURL(path.join(ROOT, 'tools', name)).href);

function fakeDeps({ red = [], matrixCode = 0, matrixResult = null, refused = [], moved = false, changed = [], quality = true, passed = 10, postError = null } = {}) {
  const seen = { suites: [], posts: [], matrix: [] };
  let reads = 0;
  const deps = {
    refusals: () => refused,
    treeRefusals: () => changed,
    quality: () => quality,
    shas: () => { reads += 1; return { guestflow: moved && reads > 1 ? 'def' : 'abc', e2e: '1234567890abcdef' }; },
    suite: async (suite, env) => { seen.suites.push([suite, env]); return { ok: !red.includes(suite), passed }; },
    matrix: async (options) => { seen.matrix.push(options); return matrixResult || { code: matrixCode, jobs: 25, ran: 25 }; },
    post: (sha, status) => { seen.posts.push([sha, status]); return postError; },
    log: () => {},
  };
  return { deps, seen };
}

test('rule 10: green — the four parts run, `local/e2e` goes to the checkout\'s SHA with the tests\' commit, the count and the matrix', async () => {
  const { release } = await load('release.mjs');
  const { deps, seen } = fakeDeps();
  assert.equal(await release([], deps), 0);
  assert.deepEqual(seen.suites.map(([s]) => s), ['e2e', 'bare', 'prod']);
  assert.equal(seen.suites[0][1].CI, 'true');
  assert.equal(seen.suites[0][1].E2E_WORKERS, process.env.E2E_WORKERS || '4');
  assert.equal(seen.suites[1][1].E2E_WORKERS, undefined);
  assert.deepEqual(seen.posts, [['abc', { context: 'local/e2e', state: 'success', description: 'guestflow-e2e 123456789 · 30 tests · matrix 25 jobs' }]]);
});

test('rule 10: red is published too, every part still runs, and the description names what is red', async () => {
  const { release } = await load('release.mjs');
  const { deps, seen } = fakeDeps({ red: ['e2e'], matrixCode: 1 });
  assert.equal(await release([], deps), 1);
  assert.equal(seen.suites.length, 3);
  assert.equal(seen.posts[0][1].state, 'failure');
  assert.match(seen.posts[0][1].description, /^RED: smoke, matrix · guestflow-e2e/);
});

test('rule 10: --no-matrix says so; --redo reaches the matrix', async () => {
  const { release } = await load('release.mjs');
  const without = fakeDeps();
  assert.equal(await release(['--no-matrix'], without.deps), 0);
  assert.equal(without.seen.matrix.length, 0);
  assert.match(without.seen.posts[0][1].description, /no matrix$/);
  const redo = fakeDeps();
  redo.deps.matrix = async (options) => { redo.seen.matrix.push(options); return { code: 0, jobs: 25, ran: 2 }; };
  await release(['--redo'], redo.deps);
  assert.match(redo.seen.posts[0][1].description, /matrix 25 jobs, 2 rerun$/);
  assert.deepEqual(redo.seen.matrix, [{ redo: true }]);
});

test('rule 10: a refusal runs and publishes nothing; a moved HEAD publishes nothing; a refused post is a red run', async () => {
  const { release } = await load('release.mjs');
  const refused = fakeDeps({ refused: ['guestflow-e2e has uncommitted work'] });
  assert.equal(await release([], refused.deps), 1);
  assert.deepEqual([refused.seen.suites, refused.seen.posts], [[], []]);
  const moved = fakeDeps({ moved: true });
  assert.equal(await release([], moved.deps), 1);
  assert.deepEqual(moved.seen.posts, []);
  assert.equal(await release([], fakeDeps({ postError: 'HTTP 422' }).deps), 1);
});

test('rule 10: no test run, a red `npm test` or a matrix that did not start is red; an edit made during the run publishes nothing', async () => {
  const { release } = await load('release.mjs');
  for (const [setup, name] of [[{ passed: 0 }, /^RED: smoke, bare, production build/], [{ quality: false }, /^RED: npm test/], [{ matrixResult: { code: 1, refused: true } }, /^RED: matrix not run.*no matrix$/]]) {
    const { deps, seen } = fakeDeps(setup);
    assert.equal(await release([], deps), 1);
    assert.equal(seen.posts[0][1].state, 'failure');
    assert.match(seen.posts[0][1].description, name);
  }
  const edited = fakeDeps({ changed: ['guestflow-e2e has uncommitted work'] });
  assert.equal(await release([], edited.deps), 1);
  assert.deepEqual(edited.seen.posts, []);
});

test('rule 10: the description stays within 140 characters, red parts first', async () => {
  const { statusDescription, DESCRIPTION_MAX } = await load('release.mjs');
  const long = statusDescription({ e2eSha: 'a'.repeat(40), tests: 1, matrix: null, red: ['x'.repeat(200)] });
  assert.equal(long.length, DESCRIPTION_MAX);
  assert.match(long, /^RED: x/);
});

test('rule 10: this repository is refused with uncommitted work, or with a HEAD origin does not hold', async () => {
  const { repositoryRefusals } = await load('refusals.mjs');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gf-e2e-repo-'));
  const git = (cwd, ...args) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd }).status, 0, args.join(' '));
  try {
    const origin = path.join(base, 'origin.git');
    const clone = path.join(base, 'clone');
    git(base, 'init', '-q', '--bare', '-b', 'main', origin);
    git(base, 'clone', '-q', origin, clone);
    git(clone, 'commit', '-q', '--allow-empty', '-m', 'one');
    assert.match(repositoryRefusals(clone).join(), /unpushed/);
    git(clone, 'push', '-q', 'origin', 'HEAD:main');
    assert.deepEqual(repositoryRefusals(clone), []);
    fs.writeFileSync(path.join(clone, 'fix.spec.js'), 'x');
    assert.match(repositoryRefusals(clone).join(), /uncommitted/);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('rule 12: --redo keeps the red jobs of the recorded run, on the same checkout SHA, after a fix of test files alone', async () => {
  const { redoJobs } = await load('matrix.mjs');
  const queue = [{ name: 'bare' }, { name: 'sweep 1/2' }, { name: 'cell alpha' }, { name: 'cell beta' }];
  const record = { guestflow: 'abc', red: ['cell alpha', 'sweep 1/2'] };
  const fixFiles = ['specs/a/b.spec.js', 'removal/smoke.js', 'fixtures/dbSeed.js'];
  assert.deepEqual(redoJobs(queue, record, { guestflow: 'abc', fixFiles }).map((j) => j.name), ['sweep 1/2', 'cell alpha']);
  assert.throws(() => redoJobs(queue, null, { guestflow: 'abc', fixFiles }), /no earlier run/);
  assert.throws(() => redoJobs(queue, record, { guestflow: 'def', fixFiles }), /whole matrix/);
  assert.throws(() => redoJobs(queue, record, { guestflow: 'abc', fixFiles: ['specs/a/b.spec.js', 'tools/matrix.mjs'] }), /tools\/matrix\.mjs/);
  assert.throws(() => redoJobs(queue, record, { guestflow: 'abc', fixFiles: [] }), /changes nothing/);
});

test('rule 12: a green run stands for a fix outside the removal tests, never for one that changes them; a deleted file counts as changed', async () => {
  const { redoJobs, changedSince } = await load('matrix.mjs');
  const green = { guestflow: 'abc', red: [] };
  assert.deepEqual(redoJobs([{ name: 'bare' }], green, { guestflow: 'abc', fixFiles: ['specs/a.spec.js'] }), []);
  assert.throws(() => redoJobs([{ name: 'bare' }], green, { guestflow: 'abc', fixFiles: ['removal/removal.spec.js'] }), /whole matrix/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gf-e2e-diff-'));
  const git = (...args) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir }).status, 0, args.join(' '));
  try {
    git('init', '-q');
    fs.writeFileSync(path.join(dir, 'gone.mjs'), 'x');
    git('add', 'gone.mjs');
    git('commit', '-q', '-m', 'one');
    git('rm', '-q', 'gone.mjs');
    git('commit', '-q', '-m', 'two');
    assert.deepEqual(changedSince(dir, 'HEAD~1'), ['gone.mjs']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the Playwright count of a suite is its « passed » line', async () => {
  const { passedCount, runSuite, suiteSteps } = await load('suites.mjs');
  assert.equal(passedCount('  2 failed\n\u001b[32m  148 passed\u001b[39m (3.2m)'), 148);
  assert.equal(passedCount('nothing'), 0);
  const run = [];
  const result = await runSuite(suiteSteps('prod'), async (step) => { run.push(step.args.join(' ')); return { ok: run.length < 2, output: '' }; });
  assert.deepEqual([result.ok, run], [false, ['run build', 'scripts/build-plugin-packages.mjs']]);
});
