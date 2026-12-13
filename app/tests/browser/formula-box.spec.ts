import { test, expect } from '@playwright/test';
import { chooseCollection, chooseSource } from './helpers';

for (const width of [390, 360, 320]) {
  test(`a long formula scrolls inside its own box and never widens the question, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await page.goto('/');
    await chooseSource(page, 'GregMat Quizzes');
    await chooseCollection(page, 'Quantitative', 'GRE Quant Flashcards').catch(() => undefined);
    await page
      .locator('.chapter', { hasText: /Group 3/ })
      .first()
      .getByRole('button', { name: /^Start/ })
      .click();
    await page.getByRole('button', { name: /^Question 8,/ }).click();
    const pane = page.locator('.desk-question');
    await expect(page.locator('.math-scroll').first()).toBeVisible();
    expect(await pane.evaluate(el => el.scrollWidth - el.clientWidth), 'the question pane scrolls sideways').toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    // WebKit scrolls the box, Chromium the formula inside it.
    const wide = await page
      .locator('.math-scroll')
      .evaluateAll(boxes => boxes.filter(b => [b, ...b.querySelectorAll('math')].some(e => e.scrollWidth > e.clientWidth + 1)).length);
    const reachable = await page
      .locator('.math-scroll')
      .evaluateAll(boxes => boxes.every(b => b.hasAttribute('tabindex') === b.scrollWidth > b.clientWidth + 1));
    expect(reachable, 'a box that scrolls is a Tab stop, one that does not is not').toBe(true);
    expect(wide, 'at least one formula is wider than the column and scrolls in its box').toBeGreaterThanOrEqual(width < 390 ? 1 : 0);
  });
}
