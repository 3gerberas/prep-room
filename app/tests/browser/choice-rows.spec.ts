import { test, expect } from '@playwright/test';
import { chooseSource } from './helpers';

for (const width of [390, 360]) {
  test.describe(`choice buttons and set rows at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });

    test('every pair of choices of the board’s Full Test shares one row, and the three timing presets do too', async ({ page }) => {
      await page.goto('/');
      await chooseSource(page, 'GregMat Practice Tests');
      await page.getByRole('group', { name: 'Practice', exact: true }).getByRole('button', { name: 'Full Test' }).click();
      for (const label of ['How', 'Second Sections', 'Practice Tools', 'Time']) {
        const buttons = page.getByRole('group', { name: label, exact: true }).getByRole('button');
        const tops = await buttons.evaluateAll(bs => bs.map(b => Math.round(b.getBoundingClientRect().top)));
        expect(tops.length, label).toBeGreaterThanOrEqual(2);
        expect(new Set(tops).size, `${label} buttons on one row`).toBe(1);
      }
      await expect(page.getByText('Your first-section scores choose each second section.')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });

    test('in a book, every set with one button keeps Start on the same row as its title, at the right edge', async ({ page }) => {
      await page.goto('/');
      await chooseSource(page, 'ETS Verbal Book');
      await expect(page.locator('.chapter').first()).toBeVisible();
      const rows = await page.locator('.chapter').evaluateAll(cs =>
        cs
          .filter(c => c.querySelectorAll('.chapter-actions button').length === 1)
          .map(c => {
            const card = c.getBoundingClientRect(),
              title = c.querySelector('strong')!.getBoundingClientRect(),
              button = c.querySelector('.chapter-actions button')!.getBoundingClientRect();
            return {
              title: c.querySelector('strong')!.textContent,
              below: button.top > title.bottom,
              gap: Math.round(card.right - button.right),
            };
          }),
      );
      expect(rows.length).toBeGreaterThan(5);
      expect(
        rows.filter(r => r.below).map(r => r.title),
        'Start dropped under the title',
      ).toEqual([]);
      expect(new Set(rows.map(r => r.gap)).size, 'Start sits at the same distance from the right edge in every row').toBe(1);
    });
  });
}
