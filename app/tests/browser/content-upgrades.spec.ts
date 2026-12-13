import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');
const plan = JSON.parse(readFileSync(resolve(root, 'content/upgrades/promotion.json'), 'utf8'));
const sections = JSON.parse(readFileSync(resolve(root, 'content/ets-quant/data/sections.json'), 'utf8')).items;
const p = sections['ets-quant/arithmetic'].positions;
const gregmat = 'c4e8e0270c8d2a75e7acb67ecfec449af7191aa22ec8279bc974fbf4d44a7848';
async function importOld(page: Page, attempts: object[], drills: object[]) {
  const b = {
    format: 'gre-studio-backup',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    datasetVersion: gregmat,
    attempts,
    exams: [],
    drills,
  };
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  await page
    .getByLabel('Choose backup file')
    .setInputFiles({ name: 'old-ets-progress.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(b)) });
  for (const row of await page.locator('.backup-preview tbody tr').all()) await expect(row.locator('td').last()).toHaveText('0');
  await page.getByRole('button', { name: 'Import Without Replacing Local Records', exact: true }).click();
  await expect(page.getByText(/Import complete:/)).toBeVisible();
}

test('an image-era ETS attempt resumes in the main native chapter with answers, marks and position intact', async ({ page }) => {
  const time = new Date().toISOString();
  const a = {
    schemaVersion: 1,
    id: 'legacy-ets-attempt-1',
    datasetVersion: plan.fromVersion,
    sectionId: 'ets-quant/arithmetic',
    createdAt: time,
    updatedAt: time,
    revision: 5,
    currentIndex: 10,
    currentPositionId: p[10].id,
    responses: { [p[0].id]: { kind: 'choices', selected: ['B'] } },
    marked: [p[0].id],
    status: 'in_progress',
  };
  await importOld(page, [a], []);
  await page.getByRole('button', { name: 'GRE', exact: true }).click();
  await page.getByRole('button', { name: 'Continue Where You Left Off', exact: true }).click();
  await expect(page.getByText('Question 11 of 19', { exact: true })).toBeVisible();
  await expect(page.locator('.desk-question label.choice img')).toHaveCount(0);
  await page.getByRole('button', { name: /^Question 1,/ }).click();
  await expect(page.locator('.desk-question').getByRole('radio').nth(1)).toBeChecked();
  await expect(page.getByRole('button', { name: 'Marked for Review', exact: true })).toBeVisible();
  await expect(page.locator('.desk-question math')).not.toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Question 1 of 19', { exact: true })).toBeVisible();
  await expect(page.locator('.desk-question').getByRole('radio').nth(1)).toBeChecked();
  await page.getByRole('button', { name: 'Back to GRE', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Progress Backup', exact: true }).click();
  const file = await waiting;
  const b = JSON.parse(readFileSync((await file.path())!, 'utf8'));
  expect(b.attempts[0].datasetVersion).toBe(plan.fromVersion);
  expect(b.attempts[0].responses).toEqual(a.responses);
  expect(b.attempts[0].marked).toEqual(a.marked);
});

test('an old mixed-source retry remains usable with its deadline and response preserved', async ({ page }) => {
  const now = Date.now(),
    time = new Date(now).toISOString();
  const d = {
    schemaVersion: 1,
    id: 'legacy-mixed-retry-1',
    datasetVersion: [plan.fromVersion, gregmat].sort().join('+'),
    title: 'Legacy mixed retry',
    positionIds: [p[0].id, 'test-1/quant-first-01'],
    responses: { [p[0].id]: { kind: 'choices', selected: ['B'] } },
    marked: [p[0].id],
    currentIndex: 0,
    revision: 2,
    createdAt: time,
    updatedAt: time,
    status: 'in_progress',
    clock: { startedAt: now, durationSeconds: 600, deadline: now + 600000 },
  };
  await importOld(page, [], [d]);
  await page.getByRole('button', { name: 'Progress', exact: true }).click(); // the backup is restored in Settings; retries are under Progress
  await page.getByRole('button', { name: 'Retry Questions', exact: true }).click();
  await page.getByRole('button', { name: 'Resume Retry', exact: true }).click();
  await expect(page.getByText('Question 1 of 2', { exact: true })).toBeVisible();
  await expect(page.locator('.desk-question').getByRole('radio').nth(1)).toBeChecked();
  await expect(page.getByRole('button', { name: 'Marked for Review', exact: true })).toBeVisible();
  await expect(page.getByRole('timer')).toContainText(/(?:9|10):\d\d/);
  await page.reload();
  await expect(page.locator('.desk-question').getByRole('radio').nth(1)).toBeChecked();
  await expect(page.getByRole('timer')).toBeVisible();
});
