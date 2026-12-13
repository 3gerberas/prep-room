import { test, expect } from '@playwright/test';
import { original } from './helpers';

test('the page you are on is marked as current in the menu, and a submit question has a name', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'GRE', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'IELTS', exact: true })).not.toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'IELTS', exact: true }).click();
  await expect(page.getByRole('button', { name: 'IELTS', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'GRE', exact: true })).not.toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'GRE', exact: true }).click();
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Submit This Section' })).toBeVisible();
});
