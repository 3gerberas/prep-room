import { test, expect } from '@playwright/test';
import { chooseSourceSections } from './helpers';

const box = async (locator: import('@playwright/test').Locator) => (await locator.boundingBox())!;

for (const width of [1280, 820, 390]) {
  test(`the GRE page's Tests board groups the tests by set, every test cell one height (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await chooseSourceSections(page, 'GregMat Practice Tests');
    const sets = page.locator('.original .test-set');
    await expect(sets.locator('.test-set-name')).toHaveText(['GregMat', 'ETS Official Guide']);
    await expect(sets.nth(0).getByRole('button')).toHaveCount(3);
    await expect(sets.nth(1).locator('.test-cell .score')).toHaveText(['Practice Test 1', 'Practice Test 2']); // the short name; the cell's second line says where the test stands
    // The full name stays the button's name, so screen readers and the tests still say "ETS Official Guide Practice Test 1".
    await expect(page.getByRole('button', { name: 'ETS Official Guide Practice Test 1', exact: true })).toBeVisible();
    const heights = await sets.getByRole('button').evaluateAll(bs => bs.map(b => Math.round(b.getBoundingClientRect().height)));
    expect(new Set(heights).size, 'every test cell the same height').toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}

test('on a computer, Back Up and Restore line up: their action areas end at the same height', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  const [save, restore] = await page.locator('.backup-card.pair').all();
  const a = await box(save.locator('.backup-actions')),
    b = await box(restore.locator('.file-pick'));
  expect(Math.abs(a.y + a.height - (b.y + b.height))).toBeLessThan(2);
  const cards = await page.locator('.backup-card.pair').evaluateAll(c => c.map(e => Math.round(e.getBoundingClientRect().height)));
  expect(cards[0]).toBe(cards[1]);
});

test('the Sync card says whether sync is on, and a phone sees the pairing field and its button on one row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/sync/pairing', route => route.fulfill({ status: 403, contentType: 'application/json', body: '{}' }));
  await page.goto('/#settings');
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  const card = page.locator('.sync-card');
  await expect(card.locator('.sync-state')).toHaveText('Off');
  const field = await box(card.getByLabel('Pairing Code')),
    button = await box(card.getByRole('button', { name: 'Pair This Device' }));
  expect(Math.abs(field.y + field.height - (button.y + button.height))).toBeLessThan(2);
  expect(button.x).toBeGreaterThan(field.x + field.width - 1);
  expect(button.height).toBeGreaterThanOrEqual(42);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

for (const width of [920, 1000, 1100, 1280]) {
  test(`the Official Guide board keeps every section tile readable, never squeezed (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await chooseSourceSections(page, 'ETS Official Guide Test 2');
    const tiles = page.locator('.route-tile');
    await expect(tiles).toHaveCount(6);
    for (const tile of await tiles.all()) {
      const b = (await tile.boundingBox())!;
      expect(b.width).toBeGreaterThanOrEqual(150); // wide enough for "Section 1" and "25 questions" on one line each
      expect(b.height).toBeLessThan(72);
      expect(await tile.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}

for (const width of [390, 360]) {
  test(`on a phone the resume card is compact and lined up, and the pinned bar's two buttons fill its row (${width} px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await chooseSourceSections(page, 'ETS Official Guide Test 1');
    await page
      .locator('.original')
      .getByRole('button', { name: /^Start/ })
      .first()
      .click();
    await page.getByRole('radio').first().check();
    await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Back to GRE' }).click();
    const card = await box(page.locator('.continue')),
      text = await box(page.locator('.continue h2')),
      button = await box(page.locator('.continue button'));
    expect(card.height).toBeLessThan(150); // it was 181
    expect(Math.abs(text.x - (await box(page.locator('.original'))).x - 17)).toBeLessThan(2); // its text starts where the board card's text starts
    expect(Math.abs(button.x - text.x)).toBeLessThan(1);
    expect(Math.abs(button.x + button.width - (text.x + text.width))).toBeLessThan(1);
    const bar = await box(page.locator('.original .start-bar')),
      [a, b] = await page.locator('.original .start-bar .start-actions button').all();
    const first = await box(a),
      second = await box(b);
    expect(bar.height).toBeLessThan(95); // one line of text over one row of buttons (it was 106, and 154 at 360 px)
    const title = await box(page.locator('.original .start-bar strong')),
      detail = await box(page.locator('.original .start-bar p'));
    expect(Math.abs(title.y + title.height - (detail.y + detail.height))).toBeLessThan(6); // "Test 1 · Quantitative 1" and "25 questions · untimed" share a line
    expect(detail.x).toBeGreaterThan(title.x + title.width - 1);
    expect(Math.abs(first.y - second.y)).toBeLessThan(1);
    expect(Math.abs(first.x - 16)).toBeLessThan(1);
    expect(Math.abs(second.x + second.width - (width - 16))).toBeLessThan(1);
  });
}
