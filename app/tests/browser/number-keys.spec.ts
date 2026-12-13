import { test, expect } from '@playwright/test';
import { original } from './helpers';

test('number keys replace letters and persist the selected answer', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice', exact: true }).click();
  const choices = page.locator('.desk-question').getByRole('radio');
  await expect(page.locator('.desk-question .letter')).toHaveText(['1', '2', '3', '4']);
  await page.keyboard.press('a');
  await expect(page.locator('.desk-question input:checked')).toHaveCount(0);
  await page.keyboard.press('2');
  await expect(choices.nth(1)).toBeChecked();
  await page.keyboard.press('2');
  await expect(choices.nth(1)).toBeChecked();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.keyboard.press('3');
  await page.getByRole('button', { name: 'Keep Practicing', exact: true }).click();
  await expect(choices.nth(1)).toBeChecked();
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.reload();
  await expect(choices.nth(1)).toBeChecked();
});

test('typing digits into a numeric answer does not select choices or navigate', async ({ page }) => {
  await page.goto('/');
  const box = await original(page);
  await box.getByRole('button', { name: /^Quantitative, Second · Easy,/ }).click();
  await box.getByRole('button', { name: 'Start Practice', exact: true }).click();
  // Find a numeric-entry question by walking the captured section, rather than changing its data.
  for (let i = 0; i < 14 && (await page.locator('.numeric input').count()) === 0; i++)
    await page.getByRole('button', { name: 'Next', exact: false }).click();
  const field = page.locator('.numeric input').first();
  await expect(field).toBeVisible();
  const number = await page.locator('.desk-count').innerText();
  await field.pressSequentially('123');
  await expect(field).toHaveValue('123');
  await expect(page.locator('.desk-count')).toHaveText(number);
});
