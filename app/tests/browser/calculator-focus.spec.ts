import { test, expect } from '@playwright/test';
import { original } from './helpers';
async function start(page: import('@playwright/test').Page) {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Calculator', exact: false }).click();
}

test('calculator focus routes arithmetic keys and Enter without selecting answers', async ({ page }) => {
  await start(page);
  const screen = page.locator('.calc-value');
  await expect(page.locator('.calculator.active')).toBeVisible();
  await page.keyboard.type('(12+3)*2-4/2');
  await page.keyboard.press('Enter');
  await expect(screen).toHaveText('28.');
  await expect(page.locator('.desk-question input:checked')).toHaveCount(0);
  // A focused calculator button must not receive a second native click from Enter.
  await page.locator('.calculator-keys').getByRole('button', { name: 'C', exact: true }).click();
  await page.keyboard.type('7+2');
  await page.keyboard.press('Enter');
  await expect(screen).toHaveText('9.');
  await page.keyboard.press('Backspace');
  await expect(screen).toHaveText('0.');
  await page.keyboard.type('1.5+2.5');
  await page.keyboard.press('=');
  await expect(screen).toHaveText('4.');
  await page.keyboard.press('Escape');
  await expect(screen).toHaveCount(0);
  await page.keyboard.press('2');
  await expect(page.locator('.desk-question').getByRole('radio').nth(1)).toBeChecked();
});

test('clicking question text hands keys back while leaving the calculator open', async ({ page }) => {
  await start(page);
  const screen = page.locator('.calc-value');
  await page.keyboard.type('12+3');
  await page.locator('.desk-count').click();
  await expect(page.locator('.calculator.active')).toHaveCount(0);
  await page.keyboard.press('2');
  await expect(page.locator('.desk-question').getByRole('radio').nth(1)).toBeChecked();
  await expect(screen).toHaveText('3.');
  await page.locator('.calculator .calc-screen').click();
  await expect(page.locator('.calculator.active')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(screen).toHaveText('15.');
  await expect(page.locator('.desk-question').getByRole('radio').nth(1)).toBeChecked();
});

test('a clicked calculator key keeps the keyboard for the calculator, and the answer shortcuts stay quiet', async ({ page }) => {
  await start(page);
  const screen = page.locator('.calc-value');
  await page.locator('.calculator-keys').getByRole('button', { name: '3', exact: true }).click();
  await expect(page.locator('.calculator.active')).toBeVisible();
  await page.keyboard.type('+4');
  await page.keyboard.press('Enter');
  await expect(screen).toHaveText('7.');
  await expect(page.locator('.desk-question input:checked')).toHaveCount(0);
});
