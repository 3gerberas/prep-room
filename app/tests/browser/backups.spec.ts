import { test, expect, type Page } from '@playwright/test';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';

const open = async (page: Page) => {
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
};

test('the Backups tab separates Sync, Back Up and Restore, with the destructive job last', async ({ page }) => {
  await open(page);
  await expect(page.locator('.backup-card h2')).toHaveText(['Sync', 'Back Up', 'Restore', 'Start Fresh']);
  expect(await page.locator('.backup-card').last().getAttribute('class')).toContain('danger-zone');
});

test('Start Fresh is locked until a backup is exported, then CLEAR unlocks the button', async ({ page }) => {
  await open(page);
  const field = page.getByLabel('Confirm Clearing All Sessions'),
    clear = page.getByRole('button', { name: 'Clear All Sessions', exact: true });
  await expect(field).toBeDisabled();
  await expect(clear).toBeDisabled();
  await expect(page.locator('.steps li').first()).not.toHaveClass(/done/);
  await page.getByRole('button', { name: 'Export Progress Backup', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Back Up', exact: true }).getByRole('status')).toContainText('Backup prepared');
  await expect(page.locator('.steps li').first()).toHaveClass(/done/);
  await expect(field).toBeEnabled();
  await expect(clear).toBeDisabled();
  await field.fill('clear');
  await expect(clear).toBeDisabled();
  await field.fill('CLEAR');
  await expect(clear).toBeEnabled();
});

test('the chosen file is named, and a bad file gives an error under Restore, in the warning colour', async ({ page }) => {
  await open(page);
  await expect(page.locator('.file-name')).toHaveText('No file chosen');
  const bad = join(mkdtempSync(join(tmpdir(), 'gre-')), 'not-a-backup.json');
  writeFileSync(bad, '{"hello": 1}');
  await page.getByLabel('Choose backup file', { exact: true }).setInputFiles(bad);
  await expect(page.locator('.file-name')).toHaveText('not-a-backup.json');
  await expect(page.getByRole('region', { name: 'Restore', exact: true }).locator('.backup-note.bad')).toBeVisible();
});

test('on a phone all four sections stack and nothing runs off the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const boxes = await page.locator('.backup-card').evaluateAll(cards =>
    cards.map(c => {
      const r = c.getBoundingClientRect();
      return [r.left, r.right, r.top];
    }),
  );
  for (const [left, right] of boxes) {
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(390);
  }
  expect(boxes).toHaveLength(4);
  for (let i = 1; i < boxes.length; i++) expect(boxes[i][2]).toBeGreaterThan(boxes[i - 1][2]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

for (const width of [320, 360, 390, 820, 821, 900, 1024, 1100, 1101, 1280]) {
  test(`the selected filename and import preview stay inside Restore at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Progress Backup', exact: true }).click();
    const backup = readFileSync((await (await waiting).path())!);
    const name = `gre-studio-backup-${'other-device-'.repeat(12)}20261116.json`;
    await page.getByLabel('Choose backup file', { exact: true }).setInputFiles({ name, mimeType: 'application/json', buffer: backup });
    const restore = page.getByRole('region', { name: 'Restore', exact: true });
    await expect(restore.getByRole('heading', { name: 'Import Preview', exact: true })).toBeVisible();
    const filename = restore.locator('.file-name');
    await expect(filename).toHaveText(name);
    const layout = await restore.evaluate(card => {
      const bounds = card.getBoundingClientRect();
      const filename = card.querySelector('.file-name')!,
        picker = card.querySelector('.file-pick')!;
      const nameBox = filename.getBoundingClientRect(),
        pickBox = picker.getBoundingClientRect();
      const table = card.querySelector('table')!.getBoundingClientRect();
      const overflow = [...card.querySelectorAll('.file-pick, .file-name, .backup-preview')].map(e => e.scrollWidth - e.clientWidth);
      return {
        filenameWidth: nameBox.width,
        filenameInside: nameBox.left >= pickBox.left && nameBox.right <= pickBox.right,
        tableInside: table.left >= bounds.left && table.right <= bounds.right,
        overflow,
        cardOverflow: card.scrollWidth - card.clientWidth,
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(layout.filenameWidth).toBeGreaterThan(100);
    expect(layout.filenameInside).toBe(true);
    expect(layout.tableInside).toBe(true);
    expect(Math.max(...layout.overflow, layout.cardOverflow, layout.pageOverflow)).toBeLessThanOrEqual(1);
    const backUp = await page.getByRole('region', { name: 'Back Up', exact: true }).boundingBox();
    const restoreBox = await restore.boundingBox();
    expect(restoreBox!.y > backUp!.y + 1).toBe(width <= 1100);
  });
}

/** The Import Preview's three number columns are one width each, and each heading and its numbers share a centre (the user, 2026-11-22: they were unevenly spaced). */
for (const width of [1280, 540, 320])
  test(`the Import Preview columns are even at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Progress Backup', exact: true }).click();
    const backup = readFileSync((await (await waiting).path())!);
    await page
      .getByLabel('Choose backup file', { exact: true })
      .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup });
    const table = page.locator('.backup-preview table');
    await expect(table).toBeVisible();
    const cells = await table.evaluate(t =>
      [...t.querySelectorAll('tr')].map(r =>
        [...r.children].map(c => {
          const b = c.getBoundingClientRect();
          return { x: b.left, w: b.width, centre: b.left + b.width / 2, align: getComputedStyle(c).textAlign };
        }),
      ),
    );
    for (const col of [1, 2, 3]) {
      const column = cells.map(r => r[col]);
      expect(new Set(column.map(c => Math.round(c.centre))).size, `column ${col}: headings and numbers share a centre`).toBe(1);
      expect(
        column.every(c => c.align === 'center'),
        `column ${col} is centred`,
      ).toBe(true);
    }
    const widths = cells[0].slice(1).map(c => Math.round(c.w));
    expect(Math.max(...widths) - Math.min(...widths), 'the three number columns are one width').toBeLessThanOrEqual(1);
  });
