import { test, expect, type Page } from '@playwright/test';

const tab = (page: Page, name: string) => page.locator('nav.tabs').getByRole('button', { name, exact: true });
async function open(page: Page, name: string) {
  await page.goto('/#settings');
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await tab(page, name).click();
}

test('Offline Access and Updates are two separate tabs of Settings, each with its own heading', async ({ page }) => {
  await page.goto('/#settings');
  await expect(page.locator('nav.tabs button')).toHaveText(['General', 'Backups', 'Offline Access', 'Updates']);
  await tab(page, 'Offline Access').click();
  await expect(page.getByRole('heading', { name: 'Offline Access', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Updates', exact: true })).toHaveCount(0);
  await tab(page, 'Updates').click();
  await expect(page.getByRole('heading', { name: 'Updates', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Offline Access', exact: true })).toHaveCount(0);
});

// The rest needs the packaged app (a production preview), where offline access exists: GRE_OFFLINE_E2E=1.
test.describe('packaged app', () => {
  test.skip(process.env.GRE_OFFLINE_E2E !== '1', 'Run against an existing production preview with GRE_OFFLINE_E2E=1.');

  test('Enable lives in Offline Access, updates live in Updates, and Updates points to Offline Access until it is on', async ({ page }) => {
    await open(page, 'Updates');
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('Not on');
    await expect(page.getByRole('button', { name: 'Check for App Updates' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Go to Offline Access' }).click();
    await expect(page.getByRole('heading', { name: 'Offline Access', exact: true })).toBeVisible();
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('Off');
    await page.getByRole('button', { name: 'Enable Offline Access', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Offline download ready:' })).toBeVisible();
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('On');
    await expect(page.getByRole('button', { name: 'Enable Offline Access' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Check for App Updates' })).toHaveCount(0); // that belongs to Updates
    await tab(page, 'Updates').click();
    await expect(page.getByRole('button', { name: 'Check for App Updates' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enable Offline Access' })).toHaveCount(0);
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('Up to date');
    await page.getByRole('button', { name: 'Check for App Updates' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'The cached app is up to date.' })).toBeVisible();
  });

  test('when the browser has cleared the stored files, Offline Access says so and downloads them again', async ({ page, context }) => {
    await open(page, 'Offline Access');
    await page.getByRole('button', { name: 'Enable Offline Access', exact: true }).click();
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('On');
    await page.evaluate(async () => {
      for (const name of await caches.keys()) await caches.delete(name);
    }); // what a browser's storage clean-up does
    await page.reload();
    await tab(page, 'Offline Access').click();
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('Incomplete');
    await expect(page.getByRole('alert')).toContainText('incomplete');
    await expect(page.getByRole('status').filter({ hasText: 'Offline download ready' })).toHaveCount(0); // no "ready" line next to "Incomplete"
    await page.getByRole('button', { name: 'Download Again', exact: true }).click();
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('On', { timeout: 60_000 });
    expect(
      await page.evaluate(async () =>
        (await Promise.all((await caches.keys()).map(async n => (await (await caches.open(n)).keys()).length))).some(n => n > 700),
      ),
    ).toBe(true);
    await context.setOffline(true); // the repaired copy really serves the app with no network
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await context.setOffline(false);
  });
});

// The sidebar's Update App button (2026-11-22). The computer's /offline-inventory.json is answered with a newer release; no real second build is needed.
test.describe('Update App in the sidebar (packaged app)', () => {
  test.skip(process.env.GRE_OFFLINE_E2E !== '1', 'Run against an existing production preview with GRE_OFFLINE_E2E=1.');
  const NEWER = 'f'.repeat(20);
  const newer = async (page: import('@playwright/test').Page) =>
    page.route('**/offline-inventory.json', async route => {
      try {
        const real = await (await route.fetch()).json();
        await route.fulfill({ json: { ...real, version: NEWER, worker: `/sw-${NEWER}.js`, versions: [] } });
      } catch {
        /* the page closed while the request was being answered */
      }
    });

  test('no button while this device is up to date; it appears when the computer has a newer release, and opens Updates', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, 'Offline Access');
    await page.getByRole('button', { name: 'Enable Offline Access', exact: true }).click();
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('On');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(page.getByRole('button', { name: /Update App/ })).toHaveCount(0);
    await newer(page);
    await page.evaluate(() => window.dispatchEvent(new Event('focus'))); // the app asks again when the window is focused
    const button = page.getByRole('button', { name: /Update App/ });
    await expect(button).toBeVisible({ timeout: 20_000 });
    await expect(button).toContainText('A new version is ready');
    const [box, side] = await Promise.all([button.boundingBox(), page.locator('.sidebar').boundingBox()]);
    expect(box!.y + box!.height).toBeGreaterThan(side!.y + side!.height - 40); // at the foot of the sidebar
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'GRE', exact: true }).click();
    await expect(button).toBeVisible(); // on every page
    await button.click();
    await expect(page).toHaveURL(/#settings/);
    await expect(page.getByRole('heading', { name: 'Updates', exact: true })).toBeVisible();
    // One click starts the update (nothing unfinished is affected): it goes for the new release, which this test made up, so the failure is reported and the old app stays.
    await expect(page.getByRole('status').filter({ hasText: /could not be installed|could not be activated|download failed/ })).toBeVisible(
      { timeout: 20_000 },
    );
    await expect(page.getByRole('button', { name: 'Update Now' })).toBeVisible(); // and Update Now is still there to try again
  });

  test('the button works when Updates is already open, and again after a first try (the user, 2026-11-24: pressing it did nothing)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, 'Offline Access');
    await page.getByRole('button', { name: 'Enable Offline Access', exact: true }).click();
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('On');
    await page.reload();
    await page.waitForTimeout(1500);
    await newer(page);
    let asked = 0;
    await page.route('**/offline-inventory.json', route => {
      asked += 1;
      return route.fallback();
    });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    const button = page.getByRole('button', { name: /Update App/ });
    await expect(button).toBeVisible({ timeout: 20_000 });
    await tab(page, 'Updates').click(); // Updates is open before the button is pressed
    await expect(page.getByRole('heading', { name: 'Updates', exact: true })).toBeVisible();
    await page.waitForTimeout(1500);
    const before = asked;
    await button.click();
    await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThan(before); // it asked the computer for the release again, so the press did something
    await expect(page.getByRole('status').filter({ hasText: /could not be installed|could not be activated|download failed/ })).toBeVisible(
      { timeout: 20_000 },
    );
    const second = asked;
    await button.click(); // and a second press after that first try works too
    await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThan(second);
  });

  test('on a phone there is no Update App button (a phone has no sidebar)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, 'Offline Access');
    await page.getByRole('button', { name: 'Enable Offline Access', exact: true }).click();
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('On');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await newer(page);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByRole('button', { name: /Update App/ })).toBeVisible({ timeout: 20_000 });
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(page.getByRole('button', { name: /Update App/ })).toBeHidden();
  });
});

// The Updating Prep Room dialog (the user, 2026-12-05: pressing Retry while the update downloaded did nothing, so the page seemed slow to reload).
// The download is held (the browser's worker registration never answers) so the dialog's states can be checked; a real update was checked by hand.
test.describe('Updating Prep Room dialog (packaged app)', () => {
  test.skip(process.env.GRE_OFFLINE_E2E !== '1', 'Run against an existing production preview with GRE_OFFLINE_E2E=1.');
  const retry = (page: Page) => page.getByRole('button', { name: 'Retry Activation After Closing Other App Tabs' });

  test('while it downloads there is no Retry button; it appears only when another app tab blocks the switch, and then reloads the page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, 'Offline Access');
    await page.getByRole('button', { name: 'Enable Offline Access', exact: true }).click();
    await expect(page.locator('.offline-panel .sync-state')).toHaveText('On');
    await page.reload();
    await page.route('**/offline-inventory.json', async route => {
      try {
        const real = await (await route.fetch()).json();
        await route.fulfill({ json: { ...real, version: 'e'.repeat(20), worker: `/sw-${'e'.repeat(20)}.js`, versions: [] } });
      } catch {
        /* the page closed */
      }
    });
    await tab(page, 'Updates').click();
    await page.getByRole('button', { name: 'Check for App Updates' }).click();
    await page.evaluate(() => {
      navigator.serviceWorker.register = () => new Promise(() => {});
      (window as unknown as { marker: boolean }).marker = true;
    });
    await page.getByRole('button', { name: 'Update Now' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toContainText('Downloading only what changed.');
    await expect(retry(page)).toHaveCount(0);
    await page.evaluate(() =>
      navigator.serviceWorker.dispatchEvent(
        new MessageEvent('message', { data: { type: 'UPDATE_BLOCKED', message: 'Close other Prep Room tabs before updating.' } }),
      ),
    );
    await expect(dialog).toContainText('Close other Prep Room tabs before updating.');
    await retry(page).click(); // no worker is waiting any more here, so Retry reloads the page
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { marker?: boolean }).marker ?? false), { timeout: 15_000 })
      .toBe(false);
  });
});
