const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// specs/tech/e2e-playwright-smoke-suite.md rule 23 — every server an E2E suite starts carries the flag.
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('rule 23: the main webServer command (also the bare suite\'s) sets GUESTFLOW_DISABLE_OUTBOUND=1', () => {
  assert.match(read('playwright.config.js'), /GUESTFLOW_DISABLE_OUTBOUND=1[\s'"`+]/);
  assert.match(read('playwright.bare.config.js'), /require\('\.\/playwright\.config'\)/);
});

test('rule 23: the production-build and removal servers set it in their environment', () => {
  for (const file of ['prod/serve.js', 'removal/serve.js']) {
    assert.match(read(file), /GUESTFLOW_DISABLE_OUTBOUND: '1'/, file);
  }
});

test('rule 23: every E2E server pins the Qonto hosts to a dead local port', () => {
  for (const file of ['prod/serve.js', 'removal/serve.js']) {
    assert.match(read(file), /QONTO_API_BASE: 'http:\/\/127\.0\.0\.1:9'/, file);
    assert.match(read(file), /QONTO_OAUTH_BASE: 'http:\/\/127\.0\.0\.1:9'/, file);
  }
  assert.match(read('playwright.config.js'), /QONTO_API_BASE=http:\/\/127\.0\.0\.1:9 QONTO_OAUTH_BASE=http:\/\/127\.0\.0\.1:9/);
});
