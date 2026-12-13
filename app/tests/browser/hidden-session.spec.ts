import { test, expect } from '@playwright/test';
import { randomMix } from './helpers';
test('typing a shortcut on the library must not edit the set that was exited', async ({ page }) => {
  await page.goto('/');
  await randomMix(page);
  await page
    .getByRole('button', { name: /^Verbal/ })
    .first()
    .click();
  await page
    .getByRole('group', { name: 'Topic', exact: true })
    .getByRole('button', { name: /^Sentence Equivalence/ })
    .click();
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(page.locator('.desk-count')).toHaveText('Question 1 of 5');
  await page.getByRole('button', { name: '← GRE', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'GRE', exact: true })).toBeVisible();
  await page.keyboard.press('1');
  await page.getByRole('button', { name: 'Continue Where You Left Off', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('saved');
  await page.reload();
  await expect(page.locator('.desk-question:visible').getByRole('checkbox').first()).not.toBeChecked();
});
