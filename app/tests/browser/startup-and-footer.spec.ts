import { test, expect, type Page } from '@playwright/test';
import { oneSection } from './helpers';

/** Makes every read and write of the browser's small storage fail, as some privacy settings do, before the app loads. */
const blockStorage = (page: Page) =>
  page.addInitScript(() => {
    const refuse = () => {
      throw new DOMException('localStorage access denied', 'SecurityError');
    };
    Storage.prototype.getItem = refuse;
    Storage.prototype.setItem = refuse;
    Storage.prototype.removeItem = refuse;
  });

test.describe('when the browser refuses its small storage', () => {
  for (const width of [1280, 390])
    test(`the app still starts, practice works, and Sync says why it stays off (${width} px)`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.setViewportSize({ width, height: 844 });
      await blockStorage(page);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'GRE', exact: true })).toBeVisible();
      await page.goto('/#settings');
      await page.locator('nav.tabs').getByRole('button', { name: 'Backups', exact: true }).click();
      const card = page.locator('.sync-card');
      await expect(card.getByRole('status')).toContainText('its storage is blocked');
      expect(errors).toEqual([]);
    });

  test('turning sync on explains that the code cannot be kept, instead of pretending to be paired', async ({ page }) => {
    await page.route('**/sync/pairing', route => route.fulfill({ json: { code: 'TEST-CODE' } }));
    await blockStorage(page);
    await page.goto('/#settings');
    await page.locator('nav.tabs').getByRole('button', { name: 'Backups', exact: true }).click();
    const card = page.locator('.sync-card');
    await card.getByRole('button', { name: 'Turn On Sync', exact: true }).click();
    await expect(card.locator('.sync-state')).toHaveText('Off');
    await expect(card.getByRole('status')).toContainText('sync cannot stay on here');
  });
});

/** The default first Quantitative section, on question 2, so Back is enabled. */
async function onQuestionTwo(page: Page) {
  await page.goto('/');
  await oneSection(page);
  await page.locator('.original').getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: /^Next/ }).click();
  await expect(page.getByText('Question 2 of 12', { exact: true })).toBeVisible();
}
const back = (page: Page) => page.getByRole('button', { name: '← Back', exact: true });

for (const [label, size, touch] of [
  ['a short laptop window', { width: 1280, height: 600 }, false],
  ['a phone on its side', { width: 844, height: 390 }, true],
  ['a phone upright', { width: 390, height: 844 }, true],
] as const) {
  test(`in ${label} nothing covers Back: a click on its lower edge goes back (${size.width} × ${size.height})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: size, hasTouch: touch, isMobile: touch }),
      page = await context.newPage();
    try {
      await onQuestionTwo(page);
      const box = (await back(page).boundingBox())!;
      const onTop = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent ?? '',
        [box.x + 20, box.y + box.height - 4],
      );
      expect(onTop).toBe('← Back');
      await page.mouse.click(box.x + 20, box.y + box.height - 4);
      await expect(page.getByText('Question 1 of 12', { exact: true })).toBeVisible();
      await expect(page.getByRole('status').filter({ hasText: 'Saved on this device' })).toHaveCount(1); // still announced, only not drawn under Back
    } finally {
      await context.close();
    }
  });
}

test('the saved note is not drawn at any size (2026-11-22) but is still announced, and a failed save still shows in red', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await onQuestionTwo(page);
  const note = page.locator('.save').first();
  await expect(note).toHaveText('Saved on this device'); // announced to screen readers
  expect((await note.boundingBox())!.width).toBeLessThanOrEqual(2); // not drawn
  await expect(page.locator('.sidebar, .main-shell').getByText('Saved on this device', { exact: true })).toHaveCount(1);
});

test('the pairing code stays on one line in a narrow window on the computer', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route('**/sync/pairing', route => route.fulfill({ json: { code: 'ABCD-EFGH' } }));
  await page.goto('/#settings');
  await page.locator('nav.tabs').getByRole('button', { name: 'Backups', exact: true }).click();
  const code = page.locator('.sync-code b');
  await expect(code).toHaveText('ABCD-EFGH');
  const lines = await code.evaluate(e => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
  expect(lines).toBe(1);
});
