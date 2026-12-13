import { test, expect, type Page } from '@playwright/test';

/**
 * Three equal columns (the user, 2026-11-23): the three IELTS books, and the tests of a GRE source (GregMat's three; the ETS Official Guide's two in the same columns).
 * And the IELTS Writing answer box, as long as the GRE's. From 481 px the Book choice is a grid; a phone keeps its own wrapping (frozen).
 */
const boxes = async (page: Page, selector: string) =>
  await page.locator(selector).evaluateAll(els =>
    els.map(e => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );

/** No label runs past its button (the user's screenshot, 2026-11-23: "Cambridge IELTS 21" was cut off at the edge of its column). */
const clipped = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth).map(e => e.textContent));

for (const width of [1280, 820, 600, 540, 500, 481, 390, 360]) {
  test(`the three IELTS books ("IELTS 21", "IELTS 20", "IELTS 19") are three equal columns on one row at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.getByRole('button', { name: 'IELTS', exact: true }).click();
    await expect(page.locator('.ielts-board .book-pick .toggle button')).toHaveCount(3);
    const b = await boxes(page, '.ielts-board .book-pick .toggle button');
    expect(b).toHaveLength(3);
    expect(new Set(b.map(x => Math.round(x.y))).size, 'one row').toBe(1);
    for (const x of b) expect(Math.abs(x.w - b[0].w), 'one width').toBeLessThanOrEqual(1);
    expect(b[1].x - (b[0].x + b[0].w), 'the same gap').toBeCloseTo(b[2].x - (b[1].x + b[1].w), 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(await clipped(page, '.ielts-board .book-pick .toggle button'), 'cut-off names').toEqual([]);
    expect(
      await page.evaluate(() =>
        Math.max(...[...document.querySelectorAll('.ielts-board .book-pick .toggle button')].map(e => e.getBoundingClientRect().height)),
      ),
      'one line each',
    ).toBeLessThanOrEqual(46);
  });

  test(`the tests of each GRE source sit in the same three columns at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const sets = page.locator('.test-set');
    await expect(sets).toHaveCount(2);
    const [gregmat, ets] = [
      await boxes(page, '.test-set:nth-child(1) .test-cells button'),
      await boxes(page, '.test-set:nth-child(2) .test-cells button'),
    ];
    expect(gregmat).toHaveLength(3);
    expect(ets).toHaveLength(2);
    expect(new Set(gregmat.map(x => Math.round(x.y))).size, 'GregMat on one row').toBe(1);
    for (const x of [...gregmat, ...ets]) expect(Math.abs(x.w - gregmat[0].w), 'one width everywhere').toBeLessThanOrEqual(1);
    expect(Math.abs(ets[0].x - gregmat[0].x)).toBeLessThanOrEqual(1); // the ETS buttons stand under GregMat's first two
    expect(Math.abs(ets[1].x - gregmat[1].x)).toBeLessThanOrEqual(1);
    expect(await clipped(page, '.test-set .test-cells button'), 'cut-off names').toEqual([]);
  });
}

test('the IELTS Writing answer box is as long as the GRE essay box: it takes the rest of its pane, and the task pane beside it is as tall', async ({
  page,
}) => {
  for (const width of [1280, 820]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#ielts');
    await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Writing' }).click();
    await page
      .locator('.ielts-board')
      .getByRole('group', { name: 'Test 1 Writing' })
      .getByRole('button', { name: 'Task 1', exact: true })
      .click();
    await page
      .locator('.ielts-board')
      .getByRole('button', { name: /^Start/ })
      .click();
    const box = (await page.getByRole('textbox', { name: 'Your Answer' }).boundingBox())!;
    expect(box.height, `box at ${width}`).toBeGreaterThan(900 * 0.7);
    const pane = (await page.locator('.desk-passage').boundingBox())!,
      answer = (await page.locator('.desk-question').boundingBox())!;
    expect(Math.abs(pane.height - answer.height), `the two panes at ${width}`).toBeLessThanOrEqual(2);
  }
});
