import { test, expect } from '@playwright/test';
import { original, randomMix } from './helpers';

test('empty marked review shows a clear empty state and All restores the question', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
  const filters = page.getByRole('group', { name: 'Show', exact: true });
  await filters.getByRole('button', { name: 'Marked', exact: true }).click();
  await expect(page.getByText('No question is marked.', { exact: true })).toBeVisible();
  expect(
    await page.locator('.review-empty').evaluate(e => {
      const r = e.getBoundingClientRect();
      return Math.min(r.left, innerWidth - r.right);
    }),
  ).toBeGreaterThanOrEqual(16); // inside the desk's margins, not edge to edge
  await expect(page.locator('.desk-count')).toHaveCount(0);
  await page.keyboard.press('n');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.desk-count')).toHaveCount(0);
  await filters.getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.locator('.desk-count')).toHaveText('Question 1 of 12');
});

test('timed-section review buttons and arrows follow the marked filter', async ({ page }) => {
  await page.goto('/');
  const box = await original(page);
  await box.getByRole('button', { name: 'Timed', exact: true }).click();
  await box.getByRole('button', { name: 'Start Timed Section', exact: true }).click();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await page.getByRole('button', { name: 'Mark for Review', exact: true }).click();
  await page.getByRole('button', { name: /^Question 3,/ }).click();
  await page.getByRole('button', { name: 'Mark for Review', exact: true }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm Finish', exact: true }).click();
  const filters = page.getByRole('group', { name: 'Show', exact: true });
  await filters.getByRole('button', { name: 'Marked', exact: true }).click();
  await expect(page.locator('.desk-count')).toHaveText('Question 1 of 12');
  await page.getByRole('button', { name: 'Next', exact: false }).click();
  await expect(page.locator('.desk-count')).toHaveText('Question 3 of 12');
  await expect(page.getByRole('button', { name: 'Next', exact: false })).toBeDisabled();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.desk-count')).toHaveText('Question 1 of 12');
  await expect(page.getByRole('button', { name: 'Back', exact: false }).last()).toBeDisabled();
});

test('exited timed sets ignore arrows but still expire in the background', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await randomMix(page);
  await page.getByRole('button', { name: 'Timed', exact: true }).first().click();
  await page.getByRole('button', { name: 'Custom Minutes', exact: true }).click();
  await page.getByLabel('Minutes for the whole set').fill('1');
  await page.getByRole('button', { name: 'Start Timed Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await page.getByRole('button', { name: '← GRE', exact: true }).click();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Continue Where You Left Off', exact: true }).click();
  await expect(page.locator('.desk-count:visible')).toHaveText('Question 1 of 10');
  await page.getByRole('button', { name: '← GRE', exact: true }).click();
  await page.clock.fastForward('01:05');
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Review Quantitative/ })).toBeVisible();
});
