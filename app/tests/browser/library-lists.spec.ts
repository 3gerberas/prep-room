import { test, expect, type Page } from '@playwright/test';
import { chooseCollection, chooseSource } from './helpers';

test('quiz rows show the short name, with the full title kept for screen readers', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'GregMat Quizzes');
  await expect(page.locator('.chapter strong').first()).toHaveText('Group 1');
  await expect(page.getByRole('button', { name: 'Start GRE Quant Flashcards Group 1 Quiz', exact: true })).toBeVisible();
  await chooseCollection(page, 'Verbal', 'Sentence Equivalence');
  await expect(page.locator('.chapter strong').first()).toHaveText('Groups 1-5 · CNFM');
});

test('Next Up starts the first quiz, then offers to resume it', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'GregMat Quizzes');
  const next = page.locator('.next-up');
  await expect(next).toContainText('Group 1');
  await next.getByRole('button', { name: /^Next Up: Start / }).click();
  await expect(page.getByText(/^Question 1 of/)).toBeVisible();
  await page.locator('.focus-bar > .text-button').click();
  await expect(next).toContainText('Group 1');
  await expect(next.getByRole('button', { name: /^Next Up: Resume / })).toBeVisible();
  await expect(page.locator('.chapter').first()).toContainText('in progress');
});

test('Vocab Progress is split under two headings; a collection with one kind of quiz has none', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'GregMat Quizzes');
  await expect(page.locator('h3.family')).toHaveCount(0);
  await chooseCollection(page, 'Verbal', 'Vocab Progress');
  await expect(page.locator('h3.family')).toHaveText(['Progress Quizzes', 'Module Quizzes']);
});

test('book sets say how many questions they hold, and say nothing about "not started"', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'ETS Verbal Book');
  await expect(page.locator('.chapter p').first()).toHaveText(/^\d+ questions$/);
  await expect(page.locator('.library')).not.toContainText('not started');
  await expect(page.locator('details.about')).not.toHaveAttribute('open', '');
});

test('on a phone the sets are one column of rows with finger-sized buttons', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await chooseSource(page, 'ETS Quant Book');
  const first = (await page.locator('.chapter').nth(0).boundingBox())!,
    second = (await page.locator('.chapter').nth(1).boundingBox())!;
  expect(second.y).toBeGreaterThan(first.y + first.height - 1);
  expect((await page.locator('.chapter button').first().boundingBox())!.height).toBeGreaterThanOrEqual(42);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
