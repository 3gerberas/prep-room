import { test, expect, type Page } from '@playwright/test';
import { original } from './helpers';

// Runs only against a server whose sync file is a scratch folder: GRE_SYNC_DIR=<scratch> on the server and GRE_SYNC_E2E=1 here.
// Without that it would write test sessions into the real progress file.
test.skip(process.env.GRE_SYNC_E2E !== '1', 'Run against a server started with GRE_SYNC_DIR set, with GRE_SYNC_E2E=1.');

const card = (page: Page) => page.locator('.sync-card');
async function backups(page: Page) {
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  await expect(card(page)).toBeVisible();
}
/** A second device: its own storage, and (like a phone) not given the pairing code by the computer. */
async function phone(browser: import('@playwright/test').Browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
    page = await context.newPage();
  await page.route('**/sync/pairing', route =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: '{"error":"The pairing code is shown only on the computer itself."}',
    }),
  );
  return { context, page };
}

test('a session made on the computer reaches the phone, and a deletion on the phone reaches the computer', async ({ page, browser }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('radio').first().check();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await backups(page);
  const code = (await card(page).locator('.sync-code b').innerText()).trim();
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await card(page).getByRole('button', { name: 'Turn On Sync', exact: true }).click();
  await expect(card(page).getByRole('status')).toContainText('Synced.');
  await expect(card(page)).toContainText('Last synced just now.');

  const other = await phone(browser);
  try {
    await backups(other.page);
    await expect(card(other.page).locator('.sync-code')).toHaveCount(0); // a phone is never shown the code
    await card(other.page).getByLabel('Pairing Code').fill('AAAA-AAAA');
    await card(other.page).getByRole('button', { name: 'Pair This Device', exact: true }).click();
    await expect(card(other.page).getByRole('status')).toContainText('The pairing code is not right.');
    await card(other.page).getByLabel('Pairing Code').fill(code.toLowerCase());
    await card(other.page).getByRole('button', { name: 'Pair This Device', exact: true }).click();
    await expect(card(other.page).getByRole('status')).toContainText('Synced. One session was updated on this device.');
    expect(await other.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

    // The session is on the phone, with the answer given on the computer.
    await other.page.goto('/#sessions');
    await expect(other.page.locator('.session-row')).toHaveCount(1);
    await other.page
      .locator('.session-row')
      .getByRole('button', { name: /^Resume/ })
      .click();
    await expect(other.page.getByRole('radio').first()).toBeChecked();

    // Deleted on the phone, then gone from the computer after both sync.
    await other.page.goto('/#sessions');
    await other.page.getByRole('button', { name: 'Select Sessions' }).click();
    await other.page.getByRole('checkbox').last().check();
    await other.page
      .getByRole('group', { name: 'Delete sessions' })
      .getByRole('button', { name: /^Delete/ })
      .click();
    await other.page
      .getByRole('dialog', { name: 'Delete sessions' })
      .getByRole('button', { name: /^Delete/ })
      .click();
    await expect(other.page.locator('.session-row')).toHaveCount(0);
    await backups(other.page);
    await card(other.page).getByRole('button', { name: 'Sync Now', exact: true }).click();
    await expect(card(other.page).getByRole('status')).toContainText('Synced.');
  } finally {
    await other.context.close();
  }

  await card(page).getByRole('button', { name: 'Sync Now', exact: true }).click();
  await expect(card(page).getByRole('status')).toContainText('Synced.'); // the computer's own automatic sync may already have applied the deletion, so the message can say "already up to date"
  await page.goto('/#sessions');
  await expect(page.locator('.session-row')).toHaveCount(0);
});

test('a device that has never been paired sends nothing', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', r => {
    if (new URL(r.url()).pathname === '/sync') requests.push(r.method());
  });
  await backups(page);
  await expect(card(page).getByRole('button', { name: 'Turn On Sync', exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(requests).toEqual([]);
});
