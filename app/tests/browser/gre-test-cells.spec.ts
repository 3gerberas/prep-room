import { test, expect } from '@playwright/test';
import { oneSection } from './helpers';

/** The GRE board's tests are cells like the IELTS grid's (the user, 2026-12-05): the name, then where the test stands, the edge showing it. */
test('a GRE test cell says Not Started, dashed, and after a section is submitted "1 Section Done" with a solid edge', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const first = page.locator('.test-cells').first().locator('.test-cell').first();
  await expect(first).toHaveAccessibleDescription('Not Started');
  await expect(first).toHaveClass(/\bnew\b/);
  expect(
    await page
      .locator('.test-cell')
      .nth(1)
      .evaluate(e => getComputedStyle(e).borderTopStyle),
    'a test not chosen, not started',
  ).toBe('dashed'); // the chosen one is solid, as on the IELTS page
  const name = await first.getAttribute('aria-label');
  await first.click();
  await oneSection(page);
  await page.locator('.original').getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('dialog', { name: 'Submit This Section' }).getByRole('button', { name: 'Submit Section' }).click();
  await page.getByRole('button', { name: 'Back to GRE' }).click();
  const cell = page.getByRole('button', { name: name!, exact: true });
  await expect(cell).toHaveAccessibleDescription('1 Section Done');
  await expect(cell).toHaveClass(/\bdone\b/);
  expect(await cell.evaluate(e => getComputedStyle(e).borderBottomStyle)).toBe('solid');
});

for (const width of [1280, 820, 540, 390, 320])
  test(`the test cells fit at ${width} px: names wrap inside, no sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.locator('.test-cell')).toHaveCount(5);
    expect(
      await page.locator('.test-cell').evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)),
    ).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
