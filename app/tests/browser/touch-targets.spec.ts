import { test, expect, type Page } from '@playwright/test';
import { randomMix, oneSection } from './helpers';

const MIN = 42;

/** Every visible button that is smaller than a thumb needs, as "label: width x height". */
async function smallButtons(page: Page) {
  return page.evaluate(
    min =>
      [...document.querySelectorAll('button')]
        .map(b => ({ b, r: b.getBoundingClientRect() }))
        .filter(
          ({ b, r }) =>
            r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden' && (r.height < min - 0.5 || r.width < min - 0.5),
        )
        .map(
          ({ b, r }) =>
            `${(b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 24)}: ${r.width.toFixed(1)} x ${r.height.toFixed(1)}`,
        ),
    MIN,
  );
}

for (const width of [360, 390]) {
  test.describe(`touch targets at ${width}px`, () => {
    test.use({ viewport: { width, height: 780 }, hasTouch: true, isMobile: true });

    test('every button on the Random Mix screen, including Start Practice, is at least 42 px', async ({ page }) => {
      await page.goto('/');
      await randomMix(page);
      await expect(page.getByRole('button', { name: 'Start Practice', exact: true })).toBeVisible();
      expect(await smallButtons(page)).toEqual([]);
    });

    test('every button on a question screen is at least 42 px and the bottom row clears a 34 px safe area', async ({ page }) => {
      await page.goto('/');
      await oneSection(page);
      await page.locator('.original').getByRole('button', { name: 'Start Practice' }).click();
      await expect(page.getByText('Question 1 of 12')).toBeVisible();
      await page.evaluate(() => document.documentElement.style.setProperty('--safe-bottom', '34px'));
      expect(await smallButtons(page)).toEqual([]);
      const gap = await page.evaluate(
        () => innerHeight - Math.max(...[...document.querySelectorAll('.desk-strip > button')].map(b => b.getBoundingClientRect().bottom)),
      );
      expect(gap, 'space under Back and Next').toBeGreaterThanOrEqual(34);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        'no sideways scrolling',
      ).toBeLessThanOrEqual(0);
    });
  });
}

for (const [width, height] of [
  [360, 640],
  [667, 375],
]) {
  test.describe(`touch targets on a short ${width} x ${height} screen`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test('the top bar buttons, number buttons, Back and Next and the calculator keys all keep 42 px', async ({ page }) => {
      await page.goto('/');
      await oneSection(page);
      await page.locator('.original').getByRole('button', { name: 'Start Practice' }).click();
      await expect(page.getByText('Question 1 of 12')).toBeVisible();
      await page.getByRole('button', { name: /^Calculator/ }).click();
      await expect(page.locator('.calculator-keys button').first()).toBeVisible();
      const heights = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.strip-nums button, .desk-strip > button, .focus-actions button, .calc-bar button, .calculator-keys button',
          ),
        ].map(b => Math.round(b.getBoundingClientRect().height * 10) / 10),
      );
      expect(heights.length).toBeGreaterThan(20);
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(41.5);
    });
  });
}
