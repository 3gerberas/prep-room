import { test, expect } from '@playwright/test';
import { chooseSource, randomMix } from './helpers';

/** Text cut short by "…" has a scroll width wider than its box. */
const cut = (page: import('@playwright/test').Page, selector: string) =>
  page.locator(selector).evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth).map(e => e.textContent));

for (const width of [360, 390]) {
  test.describe(`phone, ${width} px wide`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });

    test('the board’s Full Test bar keeps the duration first, so it is never the part that is cut', async ({ page }) => {
      await page.goto('/');
      await chooseSource(page, 'GregMat Practice Tests');
      await page.getByRole('group', { name: 'Practice', exact: true }).getByRole('button', { name: 'Full Test' }).click();
      await expect(page.locator('.original .start-bar p')).toHaveText(/^118 min · /);
      await expect(page.getByRole('button', { name: 'Begin Full Test', exact: true })).toBeVisible();
    });

    test('the pinned practice bar keeps the duration first, so it is never the part that is cut', async ({ page }) => {
      await page.goto('/');
      await randomMix(page);
      const summary = page.locator('.setup-card .start-bar p');
      await expect(summary).toContainText(/^Untimed · /);
      await page.locator('.setup-card').getByRole('button', { name: 'Timed', exact: true }).click();
      await expect(summary).toContainText(/^\d+ min · /);
      const box = await summary.evaluate(e => {
        const range = document.createRange();
        range.selectNodeContents(e.firstChild!);
        const text = e.firstChild!.textContent!,
          match = text.match(/^\d+ min/)![0];
        range.setEnd(e.firstChild!, match.length);
        range.setStart(e.firstChild!, 0);
        return { right: range.getBoundingClientRect().right, edge: e.getBoundingClientRect().right };
      });
      expect(box.right).toBeLessThanOrEqual(box.edge + 0.5); // "18 min" lies inside the visible box
    });
  });
}
