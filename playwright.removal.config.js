// @ts-check
// The removal matrix's E2E suite (specs/plugins/plugin-removal-resilience.md rules 8-12, 15-17): the production
// build on the seeded database of a cell. `node scripts/plugin-removal.mjs cell <id>` runs it with the
// plugin removed; `... sweep` runs the toggle sweep with every plugin present.
const { defineConfig, devices } = require('@playwright/test');
const path = require('path');

const PORT = process.env.E2E_REMOVAL_PORT || '4400';
const isCI = Boolean(process.env.CI);
// Each matrix job writes its report, traces and session file in its own work folder (specs/tech/e2e-repository.md rule 5).
const OUT = process.env.REMOVAL_WORK || __dirname;

module.exports = defineConfig({
  testDir: path.join(__dirname, 'removal'),
  outputDir: path.join(OUT, 'test-results'),
  timeout: 240_000,
  expect: { timeout: 10_000 },
  retries: 0,
  // A `test.only` left behind would make a green proof of one test.
  forbidOnly: isCI,
  workers: 1,
  reporter: isCI ? [['list'], ['html', { open: 'never', outputFolder: path.join(OUT, 'playwright-report-removal') }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    storageState: path.join(OUT, '.auth', `removal-admin-${PORT}.json`),
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  globalSetup: require.resolve('./removal/global-setup.js'),
  webServer: {
    command: 'node removal/serve.js',
    url: `http://127.0.0.1:${PORT}/api/version`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
