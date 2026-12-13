import { test, expect } from '@playwright/test';
import { chooseSourceSections } from './helpers';

const tile = (page: import('@playwright/test').Page, name: RegExp) => page.getByRole('button', { name });

test('a book test is run like a GregMat test: choose a section, choose how, then Start in the bar', async ({ page }) => {
  await page.goto('/');
  await chooseSourceSections(page, 'ETS Official Guide Test 1');
  const bar = page.locator('.original .start-bar');
  await expect(bar).toContainText('Test 1 · Quantitative 1');
  await expect(bar).toContainText('25 questions · untimed');
  await tile(page, /^Verbal, Section 2,/).click();
  await expect(bar).toContainText('Test 1 · Verbal 2');
  await page.getByRole('button', { name: 'Timed', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Time' }).getByRole('button')).toHaveText(['Standard', '1.5×', '2×']);
  await expect(bar).toContainText('25 questions · 35 minutes'); // the book's own time for a Verbal section
  await page.getByRole('button', { name: '1.5×', exact: true }).click();
  await expect(bar).toContainText('52.5 minutes');
  await page.getByRole('button', { name: 'Start Timed Section', exact: true }).click();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveText(/^(52:30|52:2\d)$/);
});

test('the essays of a book test are tiles on the board, and each shows its own prompt with the Write buttons', async ({ page }) => {
  await page.goto('/');
  await chooseSourceSections(page, 'ETS Official Guide Test 2');
  await tile(page, /^Writing, Argument Essay/).click();
  await expect(page.getByRole('button', { name: 'Write ETS Official Guide Test 2 · Argument Essay untimed', exact: true })).toBeVisible();
  await tile(page, /^Writing, Issue Essay/).click();
  await expect(page.getByRole('button', { name: 'Write ETS Official Guide Test 2 · Issue Essay untimed', exact: true })).toBeVisible();
  await expect(page.locator('.original .start-bar button', { hasText: 'Start Practice' })).toHaveCount(0); // an essay has its own Write buttons, not the section bar
});

test('the book test offers the whole thing on the same board: Practice, Full Test', async ({ page }) => {
  await page.goto('/');
  await chooseSourceSections(page, 'ETS Official Guide Test 1');
  await page.getByRole('group', { name: 'Practice', exact: true }).getByRole('button', { name: 'Full Test' }).click();
  await expect(page.locator('.original .start-bar')).toContainText('the book’s order');
  await expect(page.getByRole('button', { name: 'Begin Full Test' })).toBeVisible();
});

test('books without a test of their own, and quizzes, stay lists with a Start on every row', async ({ page }) => {
  await page.goto('/');
  await chooseSourceSections(page, 'ETS Quant Book');
  await expect(page.locator('.route-board')).toHaveCount(0);
  await expect(
    page
      .locator('.chapter')
      .first()
      .getByRole('button', { name: /^Start/ }),
  ).toBeVisible();
});

for (const width of [390, 360]) {
  test.describe(`the book board at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
    test('fits the screen, with 42 px tiles and a Start button that is not cut off', async ({ page }) => {
      await page.goto('/');
      await chooseSourceSections(page, 'ETS Official Guide Test 1');
      await expect(page.locator('.route-tile').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      const heights = await page
        .locator('.original .route-tile, .original .start-bar button, .original .full-test-link button')
        .evaluateAll(bs => bs.map(b => b.getBoundingClientRect().height));
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(41.5);
      const start = (await page.getByRole('button', { name: 'Start Practice', exact: true }).boundingBox())!;
      expect(start.x + start.width).toBeLessThanOrEqual(width);
    });
  });
}

test('a book’s Full Test is its own test, not GregMat’s first', async ({ page }) => {
  await page.goto('/');
  await chooseSourceSections(page, 'ETS Official Guide Test 2');
  await page.getByRole('group', { name: 'Practice', exact: true }).getByRole('button', { name: 'Full Test' }).click();
  await expect(page.getByRole('button', { name: 'ETS Official Guide Practice Test 2', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.original .start-bar')).toContainText('Two essays and 100 questions');
});
