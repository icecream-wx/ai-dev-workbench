const { defineConfig } = require('@playwright/test');
const path = require('node:path');
const runId = new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;
const artifacts = path.join(__dirname, 'e2e/artifacts', runId);
module.exports = defineConfig({
  testDir: './e2e',
  outputDir: path.join(artifacts, 'results'),
  reporter: [['list'], ['json', { outputFile: path.join(artifacts, 'report.json') }],
    ['html', { outputFolder: path.join(artifacts, 'html'), open: 'never' }]],
  retries: 0,
  use: { headless: true, trace: 'off', screenshot: 'only-on-failure',
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {} },
  projects: [
    { name: 'fixtures', testMatch: '**/*.fixture.spec.cjs' },
    { name: 'auth', testMatch: '**/auth.setup.cjs', timeout: 45000, use: { trace: 'off', screenshot: 'off' } },
    { name: 'app', testMatch: '**/*.app.spec.cjs', dependencies: ['auth'],
      use: { storageState: path.join(__dirname, 'e2e/.auth/user.json') } },
  ],
});
