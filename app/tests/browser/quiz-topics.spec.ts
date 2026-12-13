import { test, expect, type Page } from '@playwright/test';
import { randomMix, chooseSource } from './helpers';

const pick = async (page: Page, source: string) => {
  await page.goto('/');
  await chooseSource(page, source);
  if (source !== 'All Sources') await randomMix(page);
  await page
    .getByRole('button', { name: /^Verbal/ })
    .first()
    .click();
  const unrated = page.getByRole('group', { name: 'Difficulty', exact: true }).getByRole('button', { name: /^Unrated,/ });
  if (await unrated.count()) await unrated.click(); // a source with only unrated questions has no difficulty row to click
};
const topics = (page: Page) => page.getByRole('group', { name: 'Topic', exact: true });

test('All Sources: Unrated Verbal offers Sentence Equivalence and Vocabulary, and hides topics with no questions in that difficulty', async ({
  page,
}) => {
  await pick(page, 'All Sources');
  await expect(topics(page).getByRole('button', { name: /^Sentence Equivalence · [1-9]/ })).toBeEnabled();
  await expect(topics(page).getByRole('button', { name: /^Vocabulary · [1-9]/ })).toBeEnabled();
  for (const name of [/^Reading Comprehension · 0/, /^Text Completion · 0/])
    await expect(topics(page).getByRole('button', { name })).toHaveCount(0);
});

test('TOEFL Vocab has only the Vocabulary topic, so there is no topic or difficulty row to choose from', async ({ page }) => {
  await pick(page, 'TOEFL Vocab');
  await expect(topics(page)).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Difficulty', exact: true })).toHaveCount(0);
  await expect(page.locator('.setup-card .start-bar')).toContainText('Verbal · Unrated');
});

test('GregMat Quizzes offers only the two topics it has, and no difficulty row because every quiz question is unrated', async ({
  page,
}) => {
  await pick(page, 'GregMat Quizzes');
  await expect(page.getByRole('group', { name: 'Difficulty', exact: true })).toHaveCount(0);
  await expect(topics(page).getByRole('button')).toHaveText([/^All Topics/, /^Sentence Equivalence · \d+/, /^Vocabulary · \d+/]);
});

test('a 5-question Vocabulary set starts', async ({ page }) => {
  await pick(page, 'All Sources');
  await topics(page)
    .getByRole('button', { name: /^Vocabulary/ })
    .click();
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
});
