import { test, expect } from '@playwright/test';
import { original, beginFullTest } from './helpers';

test('My sessions is its own page and reopens a practice session', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Back to GRE' }).click();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Sessions', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'My Sessions', exact: true })).toHaveClass(/nav-active/);
  await page.getByRole('button', { name: /^Resume Practice Test 1, Practice/ }).click();
  await expect(page.getByText('Question 1 of 12', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio').first()).toBeChecked();
});

test('My sessions also lists timed tests and reopens them', async ({ page }) => {
  await beginFullTest(page);
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await page.getByRole('button', { name: '← GRE' }).click();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.getByText(/Full Test · Stage 1 of 5/)).toBeVisible();
  await page.getByRole('button', { name: /^Resume Practice Test 1, Full Test/ }).click();
  await expect(page.getByRole('timer')).toBeVisible();
});
