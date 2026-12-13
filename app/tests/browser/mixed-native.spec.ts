import { test, expect } from '@playwright/test';
import { chooseSource } from './helpers';

for (const n of [1, 2, 3]) {
  test(`Mixed Practice Set ${n} is selectable text and math, with only its two original figures left as images`, async ({ page }) => {
    await page.goto('/');
    await chooseSource(page, 'ETS Quant Book');
    await page.getByRole('button', { name: `Start Mixed Practice Set ${n}`, exact: true }).click();
    await expect(page.getByText('Question 1 of 25', { exact: true })).toBeVisible();
    const figures = new Set<string>();
    let formulas = 0;
    for (let q = 1; q <= 25; q++) {
      await expect(page.getByText(`Question ${q} of 25`, { exact: true })).toBeVisible();
      expect(await page.locator('img.book-capture').count(), `question ${q} is still a book capture`).toBe(0);
      for (const src of await page.locator('.desk img').evaluateAll(list => list.map(i => (i as HTMLImageElement).getAttribute('src')!)))
        figures.add(src);
      formulas += await page.locator('.desk math').count();
      expect((await page.locator('.desk-question').innerText()).length, `question ${q} has no readable text`).toBeGreaterThan(40);
      if (q < 25) await page.keyboard.press('ArrowRight');
    }
    expect(figures.size).toBe(2);
    expect(formulas).toBeGreaterThan(10);
  });
}
