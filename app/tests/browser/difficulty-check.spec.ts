import { test, expect } from '@playwright/test';
import { original } from './helpers';

test('the performance tab shows its charts after one section, and a topic Retry opens Retry Questions filtered to that topic', async ({
  page,
}) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice', exact: false }).click();
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
  await page.getByRole('button', { name: 'Back to GRE' }).click();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await page.getByRole('button', { name: 'Performance', exact: true }).click();

  const overall = page.getByRole('region', { name: 'Raw Accuracy' });
  await expect(overall).toContainText('of 12 answers correct'); // one first section of 12 questions, unanswered ones counted as wrong
  await expect(overall.getByRole('img', { name: /^Accuracy by week over the last 12 weeks/ })).toBeVisible();
  for (const name of ['Topics, Weakest First', 'By Question Difficulty', 'Practice Calendar', 'Question Types', 'Section Routes'])
    await expect(page.getByRole('region', { name })).toBeVisible();

  const card = page.getByRole('region', { name: 'By Question Difficulty' });
  await expect(card.getByRole('list', { name: 'Accuracy by difficulty' }).getByRole('listitem')).toHaveCount(3);
  await expect(card.getByText('Not enough answers yet to check difficulty (needs about 20 per level).')).toBeVisible();
  await expect(card.getByText(/not an official rating/)).toBeVisible();
  await expect(card.getByRole('columnheader', { name: 'Rated by the source' })).toBeHidden(); // the exact numbers sit behind Show Numbers
  await card.getByText('Show Numbers').click();
  await expect(card.getByRole('columnheader', { name: 'Rated by the source' })).toBeVisible();
  await expect(card.getByRole('rowheader', { name: 'Hard' })).toBeVisible();

  const topics = page.getByRole('region', { name: 'Topics, Weakest First' }),
    retry = topics.getByRole('button', { name: /^Retry \d+ missed / }).first();
  const label = (await retry.getAttribute('aria-label'))!,
    [, count, topic] = label.match(/^Retry (\d+) missed (.+) questions?$/)!;
  await retry.click();
  await expect(page.getByRole('heading', { name: 'Give the Difficult Ones Another Try' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Topic' }).getByRole('button', { name: topic, exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText(`${count} ${count === '1' ? 'question' : 'questions'} available`)).toBeVisible(); // the same missed questions the button counted
});
