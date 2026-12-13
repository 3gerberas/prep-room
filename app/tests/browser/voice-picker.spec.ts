import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** The examiner's voice list is the app's own (not the browser's menu): it opens under the pill, stays inside the window, ticks the chosen voice and works by keyboard. */
const tone = readFileSync(new URL('./fixtures/tone-2s.mp3', import.meta.url));
test.beforeEach(async ({ page }) => {
  await page.route('**/speaking-audio/**', route => route.fulfill({ status: 200, body: tone, contentType: 'audio/mpeg' }));
});

const openSettings = async (page: Page, width = 1280, height = 900) => {
  await page.setViewportSize({ width, height });
  await page.goto('/#settings');
  return page.getByRole('combobox', { name: 'Voice' });
};

test('the list is a true drop-down joined to the pill, titled by group, with the chosen voice ticked and in the pen tint', async ({
  page,
}) => {
  const pill = await openSettings(page);
  await pill.click();
  const list = page.getByRole('listbox');
  await expect(pill).toHaveAttribute('aria-expanded', 'true');
  const [p, l] = [(await pill.boundingBox())!, (await list.boundingBox())!];
  expect(Math.abs(l.x - p.x)).toBeLessThan(1.5); // a true drop-down: the pill's own width and left edge
  expect(Math.abs(l.width - p.width)).toBeLessThan(1.5);
  const joined = Math.abs(l.y - (p.y + p.height)) < 1.5 || Math.abs(l.y + l.height - p.y) < 1.5; // hanging from its bottom edge, or standing on its top edge
  expect(joined).toBe(true);
  const chosen = list.getByRole('option', { name: 'Nicole' });
  await expect(chosen).toHaveAttribute('aria-selected', 'true');
  await expect(chosen.locator('svg')).toHaveCount(1); // the tick
  expect(await chosen.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  await expect(list.locator('.voice-group-title').first()).toHaveText('American Female');
});

test('keys: Down opens it, Down and Up move, Enter chooses and gives the focus back, Escape closes without choosing, a letter jumps', async ({
  page,
}) => {
  const pill = await openSettings(page);
  await pill.focus();
  await page.keyboard.press('ArrowDown');
  const list = page.getByRole('listbox');
  await expect(list).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(list.getByRole('option', { name: 'Alloy' })).toHaveClass(/active/);
  await page.keyboard.press('Enter');
  await expect(list).toHaveCount(0);
  await expect(pill).toHaveText('Alloy');
  await expect(pill).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('b'); // Bella
  await expect(list.getByRole('option', { name: 'Bella', exact: true })).toHaveClass(/active/);
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(pill).toHaveText('Alloy'); // nothing was chosen
  await pill.click();
  await page.keyboard.press('End');
  await expect(list.getByRole('option').last()).toHaveClass(/active/);
  await page.keyboard.press('Home');
  await expect(list.getByRole('option').first()).toHaveClass(/active/);
});

for (const [width, height] of [
  [1280, 800],
  [820, 700],
  [540, 640],
  [390, 640],
])
  test(`the list stays inside the window (${width} x ${height})`, async ({ page }) => {
    const pill = await openSettings(page, width, height);
    await pill.scrollIntoViewIfNeeded();
    await pill.click();
    const box = (await page.getByRole('listbox').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    await expect(page.getByRole('listbox')).toBeVisible(); // and a scroll that leaves the pill where it is does not close it
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

test('a click outside closes it, and the pill keeps its voice', async ({ page }) => {
  const pill = await openSettings(page);
  await pill.click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.getByRole('heading', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(pill).toHaveText('Nicole');
});
