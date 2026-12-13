import { test, expect } from '@playwright/test';
import { original } from './helpers';
test('practice, save, reload, resume, submit, and review a complete section', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Mark for Review' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
  await page.reload();
  await expect(page.getByText('Question 2 of 12', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Question 1, marked, answered', exact: true }).click();
  await expect(page.getByRole('radio').first()).toBeChecked();
  for (let n = 2; n <= 12; n++) {
    await page.getByRole('button', { name: new RegExp(`^Question ${n}, unanswered$`) }).click();
    const radios = page.getByRole('radio');
    if (await radios.count()) await radios.first().check();
    else if (await page.getByRole('checkbox').count()) await page.getByRole('checkbox').first().check();
    else await page.getByRole('textbox').first().fill('1');
  }
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByText('12 of 12 questions have an answer.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Correct Answer', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Watch explanation/ })).toBeVisible();
  await expect(page.getByRole('radio').first()).toBeDisabled();
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
  await page.reload();
  await expect(page.getByText('Section Complete', { exact: true })).toBeVisible();
});
