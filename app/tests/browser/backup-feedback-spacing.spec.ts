import { test, expect, type Locator, type Page } from '@playwright/test';

const open = async (page: Page) => {
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
};

async function separated(note: Locator) {
  const gap = await note.evaluate(
    message => message.getBoundingClientRect().top - message.previousElementSibling!.getBoundingClientRect().bottom,
  );
  expect(gap).toBeCloseTo(16, 0);
}

for (const width of [1280, 820, 390, 360]) {
  test(`Sync success and error feedback stay apart from their buttons at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    // Responses are local test fixtures: the test never pairs with a real sync file.
    await page.route('**/sync/pairing', route => route.fulfill({ json: { code: 'TEST-CODE' } }));
    await page.route('**/sync', route =>
      route.fulfill({ json: { records: { attempts: [], exams: [], drills: [], essays: [] }, markers: [] } }),
    );
    await open(page);
    const card = page.getByRole('region', { name: 'Sync', exact: true });
    await card.getByRole('button', { name: 'Turn On Sync', exact: true }).click();
    const note = card.getByRole('status');
    await expect(note).toContainText('Synced.');
    await separated(note);
    await card.screenshot({ path: info.outputPath('sync-success.png') });

    await page.route('**/sync', route => route.fulfill({ status: 503, json: { error: 'The computer did not answer. Try again.' } }));
    await card.getByRole('button', { name: 'Sync Now', exact: true }).click();
    await expect(note).toHaveClass(/bad/);
    await expect(note).toContainText('The computer did not answer.');
    await separated(note);
    await card.screenshot({ path: info.outputPath('sync-error.png') });
  });

  test(`Export and Restore feedback keep a gap above their messages at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const backUp = page.getByRole('region', { name: 'Back Up', exact: true });
    await backUp.getByRole('button', { name: 'Export Progress Backup', exact: true }).click();
    await expect(backUp.getByRole('status')).toContainText('Backup prepared');
    await separated(backUp.getByRole('status'));

    await page
      .getByLabel('Choose backup file', { exact: true })
      .setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    const restore = page.getByRole('region', { name: 'Restore', exact: true });
    await expect(restore.getByRole('status')).toHaveClass(/bad/);
    await separated(restore.getByRole('status'));
  });
}
