import { test, expect, type Page } from '@playwright/test';
import { randomMix, chooseCollection, chooseSource } from './helpers';

const pressed = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).first();

test('the library stays on ETS Verbal Book after a practice set is opened and exited, and after a reload', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'ETS Verbal Book');
  await randomMix(page);
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
  await page.locator('.focus-bar > .text-button').click();
  await expect(page.getByRole('heading', { name: 'GRE', exact: true })).toBeVisible();
  await expect(pressed(page, 'ETS Verbal Book')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Random Mix' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.reload();
  await expect(pressed(page, 'ETS Verbal Book')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Random Mix' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('the library stays on GregMat Quizzes and its collection after a quiz is opened and exited', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'GregMat Quizzes');
  await chooseCollection(page, 'Verbal', 'Sentence Equivalence');
  await page
    .getByRole('button', { name: /^Start / })
    .first()
    .click();
  await expect(page.getByText(/^Question 1 of/)).toBeVisible();
  await page.locator('.focus-bar > .text-button').click();
  await expect(pressed(page, 'GregMat Quizzes')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Sentence Equivalence', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^Verbal/ })).toHaveAttribute('aria-pressed', 'true');
});

test('the board’s Full Test, My Sessions and Settings keep their choices after leaving and after a reload', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'GregMat Practice Tests');
  const board = page.locator('.original');
  await board.getByRole('group', { name: 'Practice', exact: true }).getByRole('button', { name: 'Full Test' }).click();
  await board.getByRole('group', { name: 'How', exact: true }).getByRole('button', { name: 'Untimed', exact: true }).click();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await page.getByRole('button', { name: 'Completed', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Backups', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Completed', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'GRE', exact: true }).click();
  await expect(board.getByRole('group', { name: 'Practice', exact: true }).getByRole('button', { name: 'Full Test' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    board.getByRole('group', { name: 'How', exact: true }).getByRole('button', { name: 'Untimed', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});
