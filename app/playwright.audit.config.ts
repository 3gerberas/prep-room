import { defineConfig } from '@playwright/test';
// For audits (AUDIT-PLAYBOOK.md): the same limits as playwright.config.ts, but it never starts a server and never uses 5173 or 5180 (the user's app).
// Start your own server first (a production preview is the baseline), then:
//   AUDIT_PORT=5190 AUDIT_OUT=<scratch>/out AUDIT_JSON=<scratch>/results.json GRE_SYNC_DIR=<scratch sync> node node_modules/@playwright/test/cli.js test --config playwright.audit.config.ts --project=chromium
const port = Number(process.env.AUDIT_PORT ?? 5190);
if (port === 5173 || port === 5180) throw new Error(`${port} serves a real app and its progress: use another port`);
export default defineConfig({
  timeout: 60_000,
  expect: { timeout: 12_000 },
  testDir: './tests/browser',
  reporter: [['list'], ['json', { outputFile: process.env.AUDIT_JSON ?? 'test-results/audit-results.json' }]],
  outputDir: process.env.AUDIT_OUT ?? 'test-results/audit',
  use: { baseURL: `http://127.0.0.1:${port}`, headless: true },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
});
