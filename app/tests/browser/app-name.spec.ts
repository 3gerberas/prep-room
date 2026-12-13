import { test, expect } from '@playwright/test';

test('the app is called Prep Room in the tab, the logo and the backup file, and the sidebar mark is the app icon', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Prep Room · Practice at your pace');
  const brand = page.locator('.brand');
  await expect(brand).toHaveText('Prep Room');
  await expect(brand).toHaveAccessibleName('Prep Room');
  const mark = brand.locator('img.brand-mark');
  await expect(mark).toHaveAttribute('src', '/icon.svg');
  await expect.poll(() => mark.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await mark.evaluate(img => getComputedStyle(img).borderRadius)).toBe('8px');
  const icon = await page.request.get('/icon.svg');
  expect(await icon.text()).toContain('M146 120H276'); // the serif P
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Progress Backup', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/^prep-room-backup-\d{4}-\d{2}-\d{2}T.*\.json$/);
});
