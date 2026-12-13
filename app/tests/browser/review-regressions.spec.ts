import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from '@playwright/test';
import { COLLECTIONS, sourceVersion, type Collection } from '../../src/content/assemble';
import type { Question, Response, Section } from '../../src/content/types';
import { createAttempt } from '../../src/engine/attempts';
import { original, randomMix } from './helpers';

for (const invalid of ['0', '', '241'])
  test(`invalid custom minutes ${JSON.stringify(invalid)} do not block switching to untimed`, async ({ page }) => {
    await page.goto('/');
    await randomMix(page);
    const setup = page.getByRole('region', { name: 'Quantitative practice setup' });
    await setup.getByRole('button', { name: 'Timed', exact: true }).click();
    await setup.getByRole('button', { name: 'Custom Minutes', exact: true }).click();
    await setup.getByLabel('Minutes for the whole set').fill(invalid);
    await expect(setup.getByRole('button', { name: 'Start Timed Practice' })).toBeDisabled();
    await setup.getByRole('button', { name: 'Untimed', exact: true }).click();
    await expect(setup.getByLabel('Minutes for the whole set')).toHaveCount(0);
    await expect(setup.getByRole('button', { name: 'Start Practice', exact: true })).toBeEnabled();
    // Switching back must still validate the stored time.
    await setup.getByRole('button', { name: 'Timed', exact: true }).click();
    await expect(setup.getByRole('button', { name: 'Start Timed Practice' })).toBeDisabled();
    await setup.getByRole('button', { name: 'Untimed', exact: true }).click();
    await setup.getByRole('button', { name: 'Start Practice', exact: true }).click();
    await expect(page.locator('.desk-count')).toHaveText('Question 1 of 10');
    await expect(page.getByRole('timer')).toHaveCount(0);
  });

/** A portable, synthetic history: every Medium Quant question answered, no Easy or Hard questions answered. */
function mediumHistory() {
  const root = resolve(import.meta.dirname, '../../../content/data');
  const files = Object.fromEntries(COLLECTIONS.map(name => [name, readFileSync(resolve(root, `${name}.json`), 'utf8')])) as Record<
    Collection,
    string
  >;
  const version = sourceVersion(files),
    now = new Date().toISOString();
  const questions = JSON.parse(files.questions).items as Record<string, Question>;
  const sections = Object.values(JSON.parse(files.sections).items) as Section[];
  const medium = sections.filter(s => s.subject === 'quant' && (s.difficulty === 'medium' || s.difficulty === 'shared')); // second sections placed in the medium route, and first sections whose questions are now rated medium too
  const seen = new Set(medium.flatMap(s => s.positions.map(p => p.questionId)));
  const response = (q: Question): Response =>
    q.type === 'numeric_entry'
      ? { kind: 'numeric', values: q.entryFormat === 'fraction' ? ['0', '1'] : ['0'] }
      : q.type === 'multi_blank'
        ? { kind: 'blanks', values: Object.fromEntries(q.blanks.map(b => [b.id, b.choices[0].id])) }
        : { kind: 'choices', selected: [q.choices[0].id] };
  const attempts = medium.map(s => ({
    ...createAttempt(s.id, version),
    status: 'submitted',
    submittedAt: now,
    responses: Object.fromEntries(s.positions.map(p => [p.id, response(questions[p.questionId])])),
  }));
  return {
    seen,
    sections,
    backup: { format: 'gre-studio-backup', schemaVersion: 1, exportedAt: now, datasetVersion: version, attempts, exams: [], drills: [] },
  };
}

test('mixed ramp preview matches the new and repeated questions in the actual saved set', async ({ page }) => {
  const fixture = mediumHistory();
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  await page.getByLabel('Choose backup file', { exact: true }).setInputFiles({
    name: 'synthetic-medium-history.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fixture.backup)),
  });
  await page.getByRole('button', { name: 'Import Without Replacing Local Records' }).click();
  await expect(page.getByText(/Import complete: 6 practice/)).toBeVisible();
  await page.getByRole('button', { name: 'GRE', exact: true }).click();
  await randomMix(page);
  await page
    .getByRole('group', { name: 'Difficulty' })
    .getByRole('button', { name: /^Mixed Ramp,/ })
    .click();
  const preference = page.getByLabel(/Prefer questions I haven't answered/);
  await expect(preference).toBeChecked();
  await expect(page.getByText(/6 new, 4 seen before/)).toBeVisible();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(page.locator('.desk-count')).toHaveText('Question 1 of 10');
  await page.getByRole('button', { name: '← GRE', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Progress Backup' }).click();
  const backup = JSON.parse(readFileSync((await (await download).path())!, 'utf8'));
  const set = backup.drills.find((d: { plan?: unknown }) => d.plan);
  const questionOf = new Map(fixture.sections.flatMap(s => s.positions.map(p => [p.id, p.questionId] as const)));
  expect(set.positionIds.filter((id: string) => !fixture.seen.has(questionOf.get(id)!))).toHaveLength(6);
});

test('focused passages scroll with vertical arrows while answer choices retain question navigation', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await page.goto('/');
  const box = await original(page);
  await box
    .getByRole('button', { name: /Verbal/ })
    .filter({ hasText: /Hard/ })
    .first()
    .click();
  await box.getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: /^Question 13,/ }).click();
  const passage = page.getByLabel('Reading passage or chart');
  expect(await passage.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await passage.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.desk-count')).toHaveText('Question 13 of 15');
  await expect.poll(() => passage.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => passage.evaluate(el => el.scrollTop)).toBe(0);
  await expect(page.locator('.desk-count')).toHaveText('Question 13 of 15');
  await page.locator('.desk-question').getByRole('radio').first().check();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.desk-count')).toHaveText('Question 14 of 15');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.desk-question').getByRole('radio').first()).toBeChecked();
});
