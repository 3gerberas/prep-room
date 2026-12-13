import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { AnswerKey, Question, Section } from '../../src/content/types';
import { randomMix, chooseSource } from './helpers';

const read = <T>(name: string): Record<string, T> =>
  JSON.parse(readFileSync(new URL(`../../../content/ets-quant/data/${name}.json`, import.meta.url), 'utf8')).items;
const sections = Object.values(read<Section>('sections')),
  questions = read<Question>('questions'),
  answers = read<AnswerKey>('answers');
const source = (page: Page, name = 'ETS Quant Book') => ({ click: () => chooseSource(page, name) });
async function loadedImages(page: Page, selector = '.desk-question img') {
  if ((await page.locator(selector).count()) === 0) {
    const scope = selector.startsWith('.desk-passage') ? '.desk-passage' : '.desk-question';
    await expect(page.locator(scope + ' .rich').first()).toBeVisible();
    await expect.poll(() => page.locator(scope).innerText()).toMatch(/\S/);
    return;
  }
  await expect
    .poll(() =>
      page
        .locator(selector)
        .evaluateAll((imgs: HTMLImageElement[]) => imgs.length > 0 && imgs.every(im => im.complete && im.naturalWidth > 0)),
    )
    .toBe(true);
}

for (const section of sections)
  test(`ETS ${section.key}: answer every question, resume, submit and review`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/');
    await source(page).click();
    await expect(page.getByRole('button', { name: /^Quantitative.*150 questions/ })).toBeVisible();
    await page.getByRole('button', { name: `Start ${section.title!.replace('ETS Quant · ', '')}`, exact: true }).click();
    await expect(page.getByText('Quantitative · Book Practice', { exact: true })).toBeVisible();
    for (let i = 0; i < section.positions.length; i++) {
      const p = section.positions[i],
        q = questions[p.questionId],
        key = answers[q.id];
      await expect(page.getByText(`Question ${i + 1} of ${section.positions.length}`, { exact: true })).toBeVisible();
      await expect(page.locator('.book-reference')).toContainText(`Book question ${i + 1}`);
      await loadedImages(page);
      if (q.passageIds.length) {
        await expect(page.getByLabel('Reading passage or chart')).toBeVisible();
        await loadedImages(page, '.desk-passage img');
      }
      const desk = page.locator('.desk-question');
      if (q.type === 'numeric_entry') {
        const fields = desk.getByRole('textbox');
        for (const [j, value] of key.capturedValues!.entries()) await fields.nth(j).fill(value);
      } else {
        const choices = desk.getByRole(q.type === 'multiple_select' ? 'checkbox' : 'radio');
        for (const id of key.choiceIds!) await choices.nth(q.choices.findIndex(c => c.id === id)).check();
      }
      if (i === 1) {
        await page.getByRole('button', { name: 'Mark for Review', exact: true }).click();
        await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
        await page.reload();
        await expect(page.getByText(`Question 2 of ${section.positions.length}`, { exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Marked for Review', exact: true })).toBeVisible();
        if (q.type !== 'numeric_entry')
          await expect(
            desk.getByRole(q.type === 'multiple_select' ? 'checkbox' : 'radio').nth(q.choices.findIndex(c => c.id === key.choiceIds![0])),
          ).toBeChecked();
      }
      if (i + 1 < section.positions.length) await page.getByRole('button', { name: 'Next →', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
    await expect(page.getByText('Section Complete', { exact: true })).toBeVisible();
    await expect(page.locator('.score b')).toHaveText(`${section.positions.length} / ${section.positions.length}`);
    await expect(page.locator('.explanation')).toContainText('Published explanation');
    await loadedImages(page, '.explanation img');
    await expect(page.getByText(/Suggested next:/)).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.score b')).toHaveText(`${section.positions.length} / ${section.positions.length}`);
    expect(errors).toEqual([]);
  });

test('ETS random practice, source isolation, backup preview and progress filters', async ({ page }) => {
  await page.goto('/');
  await source(page).click();
  await randomMix(page);
  await expect(page.getByRole('group', { name: 'Difficulty', exact: true }).getByRole('button', { name: /^Medium,/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('group', { name: 'Difficulty', exact: true }).getByRole('button', { name: /^Unrated,/ })).toHaveCount(0); // every book question now has a difficulty
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(page.getByText('ETS Quant Book · Quantitative · Medium', { exact: true })).toBeVisible();
  await loadedImages(page);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Set', exact: true }).click();
  await expect(page.getByText('Set complete', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '← GRE', exact: true }).click();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await page.getByRole('group', { name: 'Test', exact: true }).getByRole('button', { name: 'ETS Quant Book', exact: true }).click();
  const overall = page.getByRole('region', { name: 'Raw Accuracy' }); // the Performance tab's headline: 0 of 5, 0%
  await expect(overall).toContainText('0 of 5 answers correct');
  await expect(overall.locator('.perf-big')).toHaveText('0%');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Progress Backup', exact: true }).click();
  const file = await download;
  await page.getByLabel('Choose backup file').setInputFiles((await file.path())!);
  const row = page.locator('.backup-preview tbody tr').filter({ hasText: 'Retries and Practice Sets' });
  await expect(row.locator('td').last()).toHaveText('0');
});
