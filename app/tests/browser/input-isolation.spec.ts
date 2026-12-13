import { test, expect } from '@playwright/test';
import { oneSection } from './helpers';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assembleLibrary, COLLECTIONS, type Collection, type SourceDefinition } from '../../src/content/assemble';
import { createDrill } from '../../src/engine/progress';
import type { Library } from '../../src/content/types';
const root = resolve('..');
const definitions = Object.values(JSON.parse(readFileSync(resolve(root, 'content/meta/sources.json'), 'utf8')).items) as SourceDefinition[];
const sources = definitions.map(definition => ({
  definition,
  files: Object.fromEntries(COLLECTIONS.map(n => [n, readFileSync(resolve(root, definition.dataRoot, `${n}.json`), 'utf8')])) as Record<
    Collection,
    string
  >,
}));
const library = assembleLibrary(sources, { tags: readFileSync(resolve(root, 'content/meta/tags.json'), 'utf8') }) as unknown as Library;
async function original(page: any) {
  const b = page.locator('.original');
  await b.waitFor();
  await oneSection(page);
  return b;
}

test('calculator-focused number keys do not secretly select question answers', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Calculator', exact: false }).click();
  await page.locator('.calculator-keys').getByRole('button', { name: '7', exact: true }).click();
  await page.keyboard.press('3');
  await expect(page.locator('.desk-question input:checked')).toHaveCount(0);
});

test('a hidden saved radio response cannot erase a visible selection for the same question', async ({ page }) => {
  const position = library.sections['test-1/quant-first'].positions[0];
  const q = library.questions[position.questionId];
  const d = createDrill([position.id], library, new Date().toISOString(), undefined, {
    title: 'Synthetic overlap',
    plan: { subject: 'quant', tier: 'unrated', topic: null },
  });
  d.responses[position.id] = { kind: 'choices', selected: [q.choices[0].id] };
  const backup = {
    format: 'gre-studio-backup',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    datasetVersion: library.version,
    attempts: [],
    exams: [],
    drills: [d],
  };
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  await page
    .getByLabel('Choose backup file', { exact: true })
    .setInputFiles({ name: 'synthetic-overlap.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('button', { name: 'Import Without Replacing Local Records', exact: true }).click();
  await expect(page.getByText(/Import complete: 0 practice, 0 timed, 1 retry/)).toBeVisible();
  await page.getByRole('button', { name: 'GRE', exact: true }).click();
  await page.getByRole('button', { name: 'Continue Where You Left Off', exact: true }).click();
  await expect(page.locator('.desk-question:visible').getByRole('radio').first()).toBeChecked();
  await page.getByRole('button', { name: '← GRE', exact: true }).click();
  await (await original(page)).getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.keyboard.press('2');
  await expect(page.locator('.desk-question:visible').getByRole('radio').nth(1)).toBeChecked();
});

test('three-blank question has all nine numbered shortcuts in order', async ({ page }) => {
  const section = Object.values(library.sections).find(
    s =>
      s.testId === 'test-1' &&
      s.subject === 'verbal' &&
      s.positions.some(p => library.questions[p.questionId].type === 'multi_blank' && library.questions[p.questionId].blanks.length === 3),
  )!;
  const position = section.positions.find(
    p => library.questions[p.questionId].type === 'multi_blank' && library.questions[p.questionId].blanks.length === 3,
  )!;
  await page.goto('/');
  const box = await original(page);
  const label = section.stage === 1 ? 'First Section' : `Second · ${section.difficulty[0].toUpperCase() + section.difficulty.slice(1)}`;
  await box.getByRole('button', { name: new RegExp(`^Verbal, ${label},`) }).click();
  await box.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: new RegExp(`^Question ${position.number},`) }).click();
  await expect(page.locator('.blanks .letter')).toHaveText(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  for (const n of ['3', '6', '9']) await page.keyboard.press(n);
  const inputs = page.locator('.blanks input');
  for (const i of [2, 5, 8]) await expect(inputs.nth(i)).toBeChecked();
});

test('calculator buttons and handle suppress answer, navigation and marking shortcuts', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Calculator', exact: false }).click();
  await page.keyboard.press('3');
  await expect(page.locator('.desk-question input:checked')).toHaveCount(0);
  await page.locator('.calculator-keys').getByRole('button', { name: '7', exact: true }).click();
  for (const key of ['3', 'n', 'p', 'm', 'ArrowRight', 'ArrowDown']) await page.keyboard.press(key);
  await expect(page.locator('.desk-count')).toHaveText('Question 1 of 12');
  await expect(page.locator('.desk-question input:checked')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mark for Review', exact: true })).toHaveAttribute('aria-pressed', 'false');
  const handle = page.getByRole('group', { name: /Move calculator/ });
  await handle.focus();
  const before = (await handle.boundingBox())!;
  await page.keyboard.press('ArrowLeft');
  expect((await handle.boundingBox())!.x).toBeLessThan(before.x);
  for (const key of ['2', 'm', 'n']) await page.keyboard.press(key);
  await expect(page.locator('.desk-count')).toHaveText('Question 1 of 12');
  await expect(page.locator('.desk-question input:checked')).toHaveCount(0);
  const screen = page.locator('.calc-value');
  await page.keyboard.press('Delete');
  await page.keyboard.type('12+3');
  await page.keyboard.press('Enter');
  await expect(screen).toHaveText('15.');
  await page.keyboard.press('Escape');
  await expect(screen).toHaveCount(0);
  await page.keyboard.press('2');
  await expect(page.locator('.desk-question').getByRole('radio').nth(1)).toBeChecked();
});

test('overlapping multi-blank questions retain independent visible selections', async ({ page }) => {
  const section = Object.values(library.sections).find(
    s =>
      s.testId === 'test-1' &&
      s.subject === 'verbal' &&
      s.positions.some(p => library.questions[p.questionId].type === 'multi_blank' && library.questions[p.questionId].blanks.length > 1),
  )!;
  const position = section.positions.find(
    p => library.questions[p.questionId].type === 'multi_blank' && library.questions[p.questionId].blanks.length > 1,
  )!;
  const q = library.questions[position.questionId];
  const d = createDrill([position.id], library, new Date().toISOString(), undefined, {
    title: 'Synthetic blank overlap',
    plan: { subject: 'verbal', tier: 'unrated', topic: null },
  });
  d.responses[position.id] = { kind: 'blanks', values: Object.fromEntries(q.blanks.map(b => [b.id, b.choices[0].id])) };
  const backup = {
    format: 'gre-studio-backup',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    datasetVersion: library.version,
    attempts: [],
    exams: [],
    drills: [d],
  };
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  await page
    .getByLabel('Choose backup file', { exact: true })
    .setInputFiles({ name: 'synthetic-blanks.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('button', { name: 'Import Without Replacing Local Records', exact: true }).click();
  await expect(page.getByText(/Import complete: 0 practice, 0 timed, 1 retry/)).toBeVisible();
  await page.getByRole('button', { name: 'GRE', exact: true }).click();
  await page.getByRole('button', { name: 'Continue Where You Left Off', exact: true }).click();
  await page.getByRole('button', { name: '← GRE', exact: true }).click();
  const box = await original(page);
  const label = section.stage === 1 ? 'First Section' : `Second · ${section.difficulty[0].toUpperCase() + section.difficulty.slice(1)}`;
  await box.getByRole('button', { name: new RegExp(`^Verbal, ${label},`) }).click();
  await box.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: new RegExp(`^Question ${position.number},`) }).click();
  const blanks = page.locator('.desk-question:visible .blanks fieldset');
  let offset = 0;
  for (let i = 0; i < q.blanks.length; i++) {
    await page.keyboard.press(String(offset + 2));
    await expect(blanks.nth(i).locator('input').nth(1)).toBeChecked();
    offset += q.blanks[i].choices.length;
  }
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.reload();
  for (let i = 0; i < q.blanks.length; i++)
    await expect(page.locator('.desk-question:visible .blanks fieldset').nth(i).locator('input').nth(1)).toBeChecked();
  await page.getByRole('button', { name: 'Back to GRE', exact: true }).click();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await page.getByRole('button', { name: /^Resume Synthetic blank overlap,/ }).click();
  for (let i = 0; i < q.blanks.length; i++)
    await expect(page.locator('.desk-question:visible .blanks fieldset').nth(i).locator('input').first()).toBeChecked();
});
