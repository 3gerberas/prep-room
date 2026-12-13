import { test, expect, type Page } from '@playwright/test';

// One browser on the Mac, keeping its copy in the computer's file. Runs only against a server whose sync file is a scratch folder:
// GRE_SYNC_DIR=<scratch> on the server and GRE_SYNC_E2E=1 here. Without that it would write test sessions into the real progress file.
test.skip(process.env.GRE_SYNC_E2E !== '1', 'Run against a server started with GRE_SYNC_DIR set, with GRE_SYNC_E2E=1.');

const card = (page: Page) => page.locator('.sync-card');
async function backups(page: Page) {
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  await expect(card(page)).toBeVisible();
}
async function syncOn(page: Page) {
  await backups(page);
  await card(page).getByRole('button', { name: 'Turn On Sync', exact: true }).click();
  await expect(card(page).getByRole('status')).toContainText('Synced.');
}
async function syncNow(page: Page) {
  await backups(page);
  await card(page).getByRole('button', { name: 'Sync Now', exact: true }).click();
  await expect(card(page).getByRole('status')).toContainText('Synced.');
}
/** Writes an IELTS Task 2 answer and leaves it unfinished. */
async function write(page: Page, test: number, words: string, timed = false) {
  await page.goto('/#ielts');
  await page
    .getByRole('group', { name: 'Tests by skill' })
    .getByRole('button', { name: `Test ${test} Writing` })
    .click();
  await page.getByRole('group', { name: 'Tasks' }).getByRole('button', { name: 'Task 2' }).click();
  await page
    .getByRole('group', { name: 'Time' })
    .getByRole('button', { name: timed ? '40 Minutes' : 'Untimed' })
    .click();
  await page
    .locator('.ielts-board')
    .getByRole('button', { name: /^(Start Practice|Start Over)$/ })
    .click();
  await page.getByRole('textbox').fill(words);
  await expect(page.getByText('Saved on this device', { exact: true })).toBeAttached();
  await page.getByRole('button', { name: 'Back to IELTS' }).click();
}
const rows = (page: Page) => page.locator('.session-row');

test('an IELTS answer reaches the Mac’s file, comes back to an emptied browser, and survives Start Fresh and a restore', async ({
  page,
  browser,
}) => {
  await write(page, 3, 'A sentence kept on the Mac.');
  await backups(page);
  await expect(card(page)).toContainText('a copy of your GRE and IELTS sessions');
  await expect(page.locator('.last-backup')).toHaveText('No backup downloaded from this browser yet.');
  await syncOn(page);

  // A browser with nothing saved, as after Firefox's data is cleared.
  const context = await browser.newContext(),
    emptied = await context.newPage();
  try {
    await syncOn(emptied);
    await emptied.goto('/#sessions');
    await expect(rows(emptied)).toHaveCount(1);
    await emptied
      .locator('.session-row')
      .getByRole('button', { name: /^Resume/ })
      .click();
    await expect(emptied.getByRole('textbox')).toHaveValue('A sentence kept on the Mac.');
  } finally {
    await context.close();
  }

  await backups(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Progress Backup' }).click();
  const file = await (await download).path();
  await expect(page.locator('.last-backup')).toHaveText(/^Last backup downloaded: .+ \(today\)\.$/);
  await page.reload();
  await expect(page.locator('.last-backup')).toHaveText(/\(today\)\.$/);

  await page.getByRole('button', { name: 'Export Progress Backup' }).click();
  await expect(page.getByText('Sync is on, so the copy in your Mac’s file is cleared too.', { exact: false })).toBeVisible();
  await page.getByLabel('Confirm Clearing All Sessions').fill('CLEAR');
  await page.getByRole('button', { name: 'Clear All Sessions' }).click();
  await expect(page.getByRole('heading', { name: 'My Sessions' })).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await syncNow(page);

  await page.getByLabel('Choose backup file').setInputFiles(file);
  await page.getByRole('button', { name: 'Import Without Replacing Local Records' }).click();
  await expect(page.getByText('Import complete', { exact: false })).toBeVisible();
  await syncNow(page);
  await syncNow(page);
  await page.goto('/#sessions');
  await expect(rows(page)).toHaveCount(1); // the restored answer is still there after syncing
});

test('sync resumes once a timed IELTS test’s time is up, though its page was left', async ({ page }) => {
  await page.clock.install();
  await syncOn(page);
  await write(page, 4, 'Timed.', true);
  await backups(page);
  await card(page).getByRole('button', { name: 'Sync Now', exact: true }).click();
  await expect(card(page).getByRole('status')).toHaveText('Sync waits while a timed section is running.');
  await page.clock.fastForward('41:00');
  await card(page).getByRole('button', { name: 'Sync Now', exact: true }).click();
  await expect(card(page).getByRole('status')).toContainText('Synced.');
});
