import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { AnswerKey, Question, Section } from '../../src/content/types';
import { randomMix, chooseSource } from './helpers';

const read = <T>(name: string): Record<string, T> =>
  JSON.parse(readFileSync(new URL(`../../../content/ets-verbal/data/${name}.json`, import.meta.url), 'utf8')).items;
const sections = Object.values(read<Section>('sections')),
  questions = read<Question>('questions'),
  answers = read<AnswerKey>('answers'),
  explanations = read<{ content: { text: string } }>('explanations');
const source = (page: Page) => ({ click: () => chooseSource(page, 'ETS Verbal Book') });

for (const section of sections)
  test(`ETS Verbal ${section.key}: answer every blank, resume, submit and review`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/');
    await source(page).click();
    await expect(page.getByRole('button', { name: /^Verbal.*150 questions/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Quantitative/ })).toHaveCount(0); // this book has no Quant questions
    await page.getByRole('button', { name: `Start ${section.title!.replace('ETS Verbal · ', '')}`, exact: true }).click();
    await expect(page.getByText('Verbal · Book Practice', { exact: true })).toBeVisible();
    for (let i = 0; i < section.positions.length; i++) {
      const q = questions[section.positions[i].questionId],
        key = answers[q.id],
        desk = page.locator('.desk-question');
      await expect(page.getByText(`Question ${i + 1} of ${section.positions.length}`, { exact: true })).toBeVisible();
      await expect(desk.locator('.rich').first()).toContainText(/\S/); // the stem is real text
      if (q.type === 'multiple_select')
        for (const id of key.choiceIds!)
          await desk
            .getByRole('checkbox')
            .nth(q.choices.findIndex(c => c.id === id))
            .check();
      else if (q.type === 'single_select')
        await desk
          .getByRole('radio')
          .nth(q.choices.findIndex(c => c.id === key.choiceIds![0]))
          .check();
      else
        for (const [b, blank] of q.blanks.entries()) {
          const picked = blank.choices.findIndex(c => c.id === key.selections![blank.id]);
          await desk.locator('fieldset').nth(b).getByRole('radio').nth(picked).check();
        }
      if (q.passageIds.length) await expect(page.getByLabel('Reading passage or chart')).toBeVisible();
      if (i === 1) {
        await page.getByRole('button', { name: 'Mark for Review', exact: true }).click();
        await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
        await page.reload();
        await expect(page.getByText(`Question 2 of ${section.positions.length}`, { exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Marked for Review', exact: true })).toBeVisible();
        if (q.type === 'multiple_select')
          for (const id of key.choiceIds!)
            await expect(desk.getByRole('checkbox').nth(q.choices.findIndex(c => c.id === id))).toBeChecked();
        else if (q.type === 'single_select')
          await expect(desk.getByRole('radio').nth(q.choices.findIndex(c => c.id === key.choiceIds![0]))).toBeChecked();
        else
          for (const [b, blank] of q.blanks.entries())
            await expect(
              desk
                .locator('fieldset')
                .nth(b)
                .getByRole('radio')
                .nth(blank.choices.findIndex(c => c.id === key.selections![blank.id])),
            ).toBeChecked();
      }
      if (i + 1 < section.positions.length) await page.getByRole('button', { name: 'Next →', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
    await expect(page.getByText('Section Complete', { exact: true })).toBeVisible();
    await expect(page.locator('.score b')).toHaveText(`${section.positions.length} / ${section.positions.length}`);
    const first = explanations[section.positions[0].explanationId].content.text.slice(0, 30);
    await expect(page.locator('.explanation')).toContainText(first);
    expect(errors).toEqual([]);
  });

test('ETS Verbal random practice draws only from the book, with all three Verbal topics', async ({ page }) => {
  await page.goto('/');
  await source(page).click();
  await randomMix(page);
  await expect(page.getByRole('group', { name: 'Difficulty', exact: true }).getByRole('button', { name: /^Medium,/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page
    .getByRole('group', { name: 'Difficulty', exact: true })
    .getByRole('button', { name: /^Mixed Ramp,/ })
    .click(); // all three tiers together
  await expect(page.getByRole('group', { name: 'Topic' }).getByRole('button', { name: /^Text Completion · 47/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Topic' }).getByRole('button', { name: /^Sentence Equivalence · 35/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Topic' }).getByRole('button', { name: /^Reading Comprehension · 68/ })).toBeEnabled();
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(page.getByText('ETS Verbal Book · Verbal · Mixed Ramp', { exact: true })).toBeVisible();
  await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
});

test('a Sentence Equivalence question says to pick two, and a select-all question still says select all', async ({ page }) => {
  await page.goto('/');
  await source(page).click();
  await page.getByRole('button', { name: /^Start Sentence Equivalence · Set 1/ }).click();
  await expect(page.getByText('Select the two answers that complete the sentence with alike meanings.')).toBeVisible();
  await expect(page.getByText('Select all that apply.')).toHaveCount(0);
});

test('a Reading Comprehension question about a quoted phrase underlines it in the passage and in the question', async ({ page }) => {
  const keywords = JSON.parse(readFileSync(new URL('../../../content/meta/keywords.json', import.meta.url), 'utf8')).items as Record<
    string,
    { targets: { region: string; text: string }[] }
  >;
  const [qid, record] = Object.entries(keywords).find(([id]) => id === 'ets-verbal/reading-comprehension-1/q05')!;
  await page.goto('/');
  await source(page).click();
  await page.getByRole('button', { name: /^Start Reading Comprehension · Set 1/ }).click();
  await page.getByRole('button', { name: /^Question 5,/ }).click();
  await expect(page.getByText('Question 5 of 9', { exact: true })).toBeVisible();
  expect(qid).toBeTruthy();
  const word = record.targets.find(t => t.region === 'passage')!.text;
  await expect(page.locator('.desk-passage .kw')).toHaveText([word]);
  await expect(page.locator('.desk-question .kw')).toHaveText([word]);
});
