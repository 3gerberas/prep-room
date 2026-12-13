import { test, expect, type Page } from '@playwright/test';
import { oneSection } from './helpers';
import { open } from './ielts-helpers';

/** Every save goes wrong with a message of the browser's own kind, which has no full stop. */
const breakStorage = (page: Page) =>
  page.evaluate(() => {
    IDBObjectStore.prototype.put = function () {
      throw new Error('IDBTransaction will abort due to uncaught exception in an event handler');
    };
  });
const WIDTHS = [1280, 820, 540, 390];

/** The red box sits inside the window: 16 px in from each side, and not against the top. */
async function expectInset(page: Page, banner: ReturnType<Page['getByRole']>, width: number) {
  await expect(banner).toBeVisible();
  const box = (await banner.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(16);
  expect(box.x + box.width).toBeLessThanOrEqual(width - 16);
  expect(box.y).toBeGreaterThanOrEqual(8);
}

for (const width of WIDTHS) {
  test(`a failed save in GRE practice shows its red box inside the window, with the advice before the browser's words (${width} px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await oneSection(page);
    await page.locator('.original').getByRole('button', { name: 'Start Practice', exact: true }).click();
    await breakStorage(page);
    await page.getByRole('radio').first().check();
    const banner = page.getByRole('alert').filter({ hasText: 'Your latest changes have not been saved.' });
    await expectInset(page, banner, width);
    await expect(banner.locator('p')).toHaveText(/^Keep this tab open and retry\. The browser reported: .+[.!?]$/);
  });

  test(`a failed save on an IELTS test screen shows its red box inside the window (${width} px)`, async ({ page }) => {
    await open(page, 1, 1, true);
    await page.setViewportSize({ width, height: 844 });
    await breakStorage(page);
    await page.locator('.gap input').first().fill('x');
    const banner = page.getByRole('alert').filter({ hasText: 'Your latest answers have not been saved.' });
    await expectInset(page, banner, width);
  });

  test(`the "Saved Sessions Are Unavailable" box sits inside the window (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new Error('storage unavailable');
      };
    }); // on the prototype: WebKit ignores a property set on indexedDB itself
    await page.goto('/');
    await expectInset(page, page.getByRole('alert').filter({ hasText: 'Saved Sessions Are Unavailable' }), width);
  });
}

test('each page names itself in the browser tab, a test names itself, and its name is the page heading', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Prep Room · Practice at your pace');
  await page.goto('/#ielts');
  await expect(page).toHaveTitle('IELTS · Prep Room');
  await page.goto('/#sessions');
  await expect(page).toHaveTitle('My Sessions · Prep Room');
  await page.goto('/#progress');
  await expect(page).toHaveTitle('Progress · Prep Room');
  await page.goto('/#settings');
  await expect(page).toHaveTitle('Settings · Prep Room');
  await open(page, 1, 1, true);
  await expect(page).toHaveTitle(/^Cambridge IELTS 21, Test 1 · .* · Prep Room$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(await page.locator('.focus-title strong').innerText());
  await page.getByRole('button', { name: 'Back to IELTS' }).click();
  await expect(page).toHaveTitle('IELTS · Prep Room');
});
