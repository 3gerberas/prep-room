import { test, expect, type Page } from '@playwright/test';

const open = async (page: Page, tab: RegExp = /^Performance/) => {
  await page.goto('/#progress');
  await page.getByRole('button', { name: tab }).click();
};

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the filters sit behind one Filters row and the results start right under it', async ({ page }) => {
    await open(page);
    const row = page.locator('.filter-sheet > summary');
    await expect(row).toBeVisible();
    await expect(row).toContainText('Filters');
    await expect(row).toContainText('None');
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(42);
    await expect(page.getByRole('group', { name: 'Subject' })).toBeHidden();
    const results = (await page.getByText('Complete a practice session to see your performance.').boundingBox())!; // a new browser has no results yet: the invitation comes first
    expect(results.y, 'results on the first screen').toBeLessThan(844 - 120);
  });

  test('opening the row shows the four groups, and a change shows in the row', async ({ page }) => {
    await open(page);
    await page.locator('.filter-sheet > summary').click();
    for (const g of ['Subject', 'Test', 'Session Type', 'Period']) await expect(page.getByRole('group', { name: g })).toBeVisible();
    await page.getByRole('group', { name: 'Subject' }).getByRole('button', { name: 'Verbal' }).click();
    await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: 'Last 7 Days' }).click();
    await page.locator('.filter-sheet > summary').click();
    await expect(page.locator('.filter-sheet > summary')).toContainText('Verbal · Last 7 Days');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('the choices are remembered, and Retry Questions has the same row with its list and size', async ({ page }) => {
    await open(page);
    await page.locator('.filter-sheet > summary').click();
    await page.getByRole('group', { name: 'Subject' }).getByRole('button', { name: 'Verbal' }).click();
    await page.reload();
    await expect(page.locator('.filter-sheet > summary')).toContainText('Verbal');
    await page.getByRole('button', { name: /^Retry Questions/ }).click();
    await expect(page.locator('.filter-sheet > summary')).toContainText('All Missed · Up to 10');
  });
});

test('on a computer the filters show in full with no folded row', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page);
  await expect(page.locator('.filter-sheet')).toHaveCount(0);
  for (const g of ['Subject', 'Test', 'Session Type', 'Period']) await expect(page.getByRole('group', { name: g })).toBeVisible();
});
