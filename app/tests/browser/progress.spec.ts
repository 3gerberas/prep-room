import { test, expect } from '@playwright/test';
import { original } from './helpers';

test('backup restores into an empty browser, keeps duplicate local IDs and preserves retry progress', async ({ page, browser }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice', exact: false }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
  await page.getByRole('button', { name: 'Back to GRE' }).click();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await page.getByRole('button', { name: 'Retry Questions', exact: true }).click();
  await page.getByRole('button', { name: 'Start Focused Retry', exact: true }).click();
  await page.getByRole('radio').first().check();
  await expect(page.getByRole('status').filter({ hasText: 'Retry sessions saved' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio').first()).toBeChecked();
  await page.getByRole('button', { name: '← Progress & Retries', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Progress Backup', exact: true }).click();
  const path = await (await download).path();
  expect(path).toBeTruthy();
  const context = await browser.newContext();
  try {
    const restored = await context.newPage();
    await restored.goto(`${new URL(page.url()).origin}/#settings`);
    await restored.getByRole('button', { name: 'Backups', exact: true }).click();
    await restored.getByLabel('Choose backup file', { exact: true }).setInputFiles(path!);
    await expect(restored.getByRole('heading', { name: 'Import Preview' })).toBeVisible();
    await restored.getByRole('button', { name: 'Import Without Replacing Local Records', exact: true }).click();
    await expect(restored.getByText(/Import complete: 1 practice, 0 timed, 1 retry/)).toBeVisible();
    await restored.getByLabel('Choose backup file', { exact: true }).setInputFiles(path!);
    await restored.getByRole('button', { name: 'Import Without Replacing Local Records', exact: true }).click();
    await expect(restored.getByText(/Import complete: 0 practice, 0 timed, 0 retry/)).toBeVisible();
    await restored.getByRole('button', { name: 'Progress', exact: true }).click();
    await restored.getByRole('button', { name: 'Retry Questions', exact: true }).click();
    await restored.getByRole('button', { name: 'Resume Retry', exact: true }).click();
    await expect(restored.getByRole('radio').first()).toBeChecked();
  } finally {
    await context.close();
  }
});

test('packaged app reloads offline after opt-in caching', async ({ page, context }) => {
  test.skip(process.env.GRE_OFFLINE_E2E !== '1', 'Run against an existing production preview with GRE_OFFLINE_E2E=1.');
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Offline Access', exact: true }).click();
  await page.getByRole('button', { name: 'Enable Offline Access', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Offline download ready:' })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'GRE', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'GRE', exact: true })).toBeVisible();
  await (await original(page)).getByRole('button', { name: 'Start Practice', exact: false }).click();
  await expect(page.getByRole('img').first()).toBeVisible();
  const answer = page.locator('.desk-question').getByRole('radio').first();
  await answer.check();
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.reload();
  await expect(answer).toBeChecked();
  await context.setOffline(false);
});
