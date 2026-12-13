import { test, expect, type Page } from '@playwright/test';
import { beginFullTest, original } from './helpers';

async function finishStage(page: Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await page.getByRole('button', { name: 'Confirm Finish', exact: true }).click();
}

test('an adaptive full test hides the difficulty, then explains how each second section was chosen', async ({ page }) => {
  await beginFullTest(page); // Adaptive is the default
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await finishStage(page, 'Submit');
  for (const first of ['Quantitative', 'Verbal']) {
    await page.getByRole('button', { name: 'Start Next Section', exact: true }).click();
    await expect(page.getByText(`${first} · First Section`).first()).toBeVisible();
    await finishStage(page, 'Submit');
  }
  await expect(page.getByRole('heading', { name: 'Next: Quantitative · Second Section', exact: true })).toBeVisible();
  await expect(page.getByText(/Second Section · (Easy|Medium|Hard)/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Start Next Section', exact: true }).click();
  await expect(page.getByText('Quantitative · Second Section', { exact: true }).first()).toBeVisible();
  await finishStage(page, 'Submit');
  await page.getByRole('button', { name: 'Start Next Section', exact: true }).click();
  await finishStage(page, 'Submit');
  await expect(page.getByText('Test Complete', { exact: true })).toBeVisible();
  await expect(page.getByText('0 of 12 correct in the first section led to the easy second section.')).toHaveCount(2);
  await expect(page.getByText('Quantitative · Second Section · Easy').first()).toBeVisible();
});

test('a manual full test still lets you choose the second sections', async ({ page }) => {
  await beginFullTest(page, 'Practice Test 1', { second: 'I Choose', quant: 'Hard' });
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await finishStage(page, 'Submit');
  await expect(page.getByText('Quantitative · Second Section · Hard')).toBeVisible();
});

test('after an untimed first section, review suggests the matching second section', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
  await expect(page.getByText('Suggested next: Quantitative · Second Section · Easy.')).toBeVisible();
  await page.getByRole('button', { name: 'Start This Section' }).click();
  await expect(page.getByText('Question 1 of 15', { exact: true })).toBeVisible();
  await expect(page.getByText('Quantitative · Second Section · Easy', { exact: true })).toBeVisible();
});
