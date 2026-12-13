import { test, expect, type Page } from '@playwright/test';
import { original, chooseSource } from './helpers';

const order = async (page: Page, total: number) => {
  const seen: string[] = [];
  for (let i = 1; i <= total; i++) {
    await expect(page.getByText(`Question ${i} of ${total}`, { exact: true })).toBeVisible();
    seen.push((await page.locator('.desk-question .rich').first().innerText()).slice(0, 80));
    if (i < total) await page.keyboard.press('ArrowRight');
  }
  return seen;
};

test('a book chapter can start shuffled, as a practice set with the same questions', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'ETS Verbal Book');
  await page.getByRole('button', { name: /^Start Text Completion · Set 1 \(Easy\)$/ }).click();
  const inBook = await order(page, 9);
  await page.locator('.focus-bar > .text-button').click();
  await page.getByRole('group', { name: 'Question Order' }).getByRole('button', { name: 'Shuffled' }).click();
  await expect(page.getByRole('group', { name: 'Question Order' }).getByRole('button', { name: 'Shuffled' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  let shuffled: string[] = [];
  for (let attempt = 0; attempt < 5; attempt++) {
    // a shuffle can come out in book order by chance: nine questions, about 1 in 362,880
    await page.getByRole('button', { name: /^(Start|New Attempt:) Text Completion · Set 1 \(Easy\), shuffled$/ }).click();
    await expect(page.locator('.focus-title strong')).toHaveText('ETS Verbal · Text Completion · Set 1 (Easy) (Shuffled)');
    shuffled = await order(page, 9);
    if (shuffled.join() !== inBook.join()) break;
    await page.locator('.focus-bar > .text-button').click();
  }
  expect([...shuffled].sort()).toEqual([...inBook].sort()); // same nine questions
  expect(shuffled.join()).not.toBe(inBook.join()); // in a different order
});

test('original sections can start shuffled too, and the choice is plainly labelled', async ({ page }) => {
  await page.goto('/');
  const box = await original(page);
  await box.getByRole('group', { name: 'Question Order' }).getByRole('button', { name: 'Shuffled' }).click();
  await box.getByRole('button', { name: 'Start Shuffled Practice' }).click();
  await expect(page.getByText('Question 1 of 12', { exact: true })).toBeVisible();
  await expect(page.getByText(/\(Shuffled\)/).first()).toBeVisible();
});
