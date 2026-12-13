import { defineConfig } from '@playwright/test';
// Generous limits on purpose: the dev server needs a few seconds to serve the page again after a reload, and several browsers load it at once.
// Short limits made tests fail only under load (checked by running the reload tests 36 times in parallel: 4 failures at 4 s, none at 12 s).
const port = process.env.GRE_PORT ?? '5180'; // the dev server's port, as in package.json
export default defineConfig({
  timeout: 60_000,
  expect: { timeout: 12_000 },
  testDir: './tests/browser',
  use: { baseURL: `http://127.0.0.1:${port}`, headless: true },
  webServer: { command: 'npm run dev', url: `http://127.0.0.1:${port}`, reuseExistingServer: true },
  reporter: 'list',
});
