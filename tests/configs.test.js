// The four Playwright configs and the weekly workflow (GuestFlow specs/tech/e2e-repository.md rules 5, 9, 16).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

// specs/tech/test-suite-overhaul.md rule 17 — zero tolerance: no automatic re-run (`retries: 0`) and the trace kept on a failure, in every config.
test('rule 26; test-suite-overhaul rule 17: every Playwright config keeps the trace of a failure, and retries stay at 0', () => {
  const configs = fs.readdirSync(ROOT).filter((name) => /^playwright(\.\w+)?\.config\.js$/.test(name));
  assert.equal(configs.length, 4);
  for (const name of configs) {
    const code = read(name).split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n');
    // The bare config spreads the main one and overrides neither.
    if (/\.\.\.base,/.test(code)) {
      assert.doesNotMatch(code, /trace:|retries:/, `${name} overrides what it inherits`);
    } else {
      assert.match(code, /trace: 'retain-on-failure'/, name);
      assert.match(code, /retries: 0/, name);
    }
  }
});

// specs/tech/test-suite-diet.md rule 2
test('test-suite-diet rule 2: the config reads E2E_WORKERS, CI alone stays one worker, and every serialised project keeps workers: 1', () => {
  const config = fs.readFileSync(path.join(ROOT, 'playwright.config.js'), 'utf8');
  assert.match(config, /workers: process\.env\.E2E_WORKERS \? Number\(process\.env\.E2E_WORKERS\) : \(isCI \? 1 : undefined\)/);
  const { PROJECTS } = require(path.join(ROOT, 'projects.js'));
  for (const p of PROJECTS.filter((x) => x.name !== 'chromium')) assert.equal(p.workers, 1, p.name);
});

test('rule 16: no launcher loads GuestFlow\'s unit-test preload', () => {
  for (const rel of ['playwright.config.js', 'playwright.bare.config.js', 'playwright.prod.config.js', 'playwright.removal.config.js', 'prod/serve.js', 'removal/serve.js']) {
    assert.doesNotMatch(read(rel), /isolateDefaultDb|tests\/setup/, rel);
  }
});

test('rule 5: the removal config writes report, traces and session file in the job\'s work folder', () => {
  const load = (work) => {
    const file = require.resolve('../playwright.removal.config.js');
    delete require.cache[file];
    process.env.REMOVAL_WORK = work;
    process.env.CI = 'true';
    return require(file);
  };
  const before = { work: process.env.REMOVAL_WORK, ci: process.env.CI };
  try {
    const paths = [path.join('jobs', 'a'), path.join('jobs', 'b')].map((work) => {
      const config = load(work);
      const out = [config.outputDir, config.reporter[1][1].outputFolder, config.use.storageState];
      out.forEach((p) => assert.ok(p.startsWith(work + path.sep), p));
      return out;
    });
    paths[0].forEach((p, i) => assert.notEqual(p, paths[1][i]));
  } finally {
    for (const [key, value] of [['REMOVAL_WORK', before.work], ['CI', before.ci]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('rule 9: e2e.yml is weekly and on demand, read-only, on GitHub runners, every action pinned, never the matrix', () => {
  const code = read('.github/workflows/e2e.yml').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(code, /schedule:\n\s+- cron: '\d+ \d+ \* \* 1'/);
  assert.match(code, /workflow_dispatch:/);
  assert.match(code, /\npermissions:\n  contents: read\n/);
  assert.doesNotMatch(code, /pull_request|push:|self-hosted|removal|secrets\./);
  for (const [, ref] of code.matchAll(/uses: (\S+)/g)) assert.match(ref, /@[0-9a-f]{40}$/, ref);
  for (const line of code.split('\n')) {
    if (/npm ci|npx playwright install/.test(line)) assert.match(line, /ci-retry\.sh" (npm ci|npx playwright install)/, line.trim());
  }
  assert.match(code, /repository: adn-dev-adrien\/guestFlow\n\s+ref: master/);
});
