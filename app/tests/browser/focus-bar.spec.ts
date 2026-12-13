import { test, expect, type Page } from '@playwright/test';
import { oneSection } from './helpers';

/** The bar over a question holds the exit button, the test name and the buttons. With the window at half a screen the buttons stay in the same row, at its right end. */
const geometry = (page: Page) =>
  page.evaluate(() => {
    const box = (s: string) => {
      const r = document.querySelector(s)!.getBoundingClientRect();
      return { x: r.x, y: r.y, right: r.right, height: r.height };
    };
    const clipped = [...document.querySelector('.focus-title')!.children].some(
      c => (c as HTMLElement).scrollWidth > (c as HTMLElement).clientWidth + 1,
    );
    return {
      bar: box('.focus-bar'),
      exit: box('.focus-bar > .text-button'),
      primary: box('.focus-actions .primary'),
      width: document.documentElement.clientWidth,
      clipped,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
const startPractice = async (page: Page) => {
  await page.goto('/');
  await oneSection(page);
  await page.locator('.original').getByRole('button', { name: 'Start Practice' }).click();
  await expect(page.getByText('Question 1 of 12')).toBeVisible();
};

for (const width of [1280, 960, 820, 720, 680]) {
  test(`at ${width} px wide the Submit button is in the same row as Exit, at the right end, and nothing is cut short`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await startPractice(page);
    const g = await geometry(page);
    expect(g.bar.height, 'the bar is one row').toBeLessThan(75);
    expect(Math.abs(g.primary.y + 21 - (g.exit.y + g.exit.height / 2)), 'the button is level with Exit').toBeLessThan(14);
    expect(Math.abs(Math.round(g.width - 20 - g.primary.right)), 'the button ends at the right padding').toBe(0);
    expect(g.clipped, 'the test name is not cut short').toBe(false);
    expect(g.sideways).toBe(0);
  });
}

test('at half a screen the buttons end at the right edge, on the title’s row or (if they cannot fit beside it) a second row, and nothing is cut short', async ({
  page,
}) => {
  await page.setViewportSize({ width: 660, height: 900 });
  await startPractice(page);
  const g = await geometry(page);
  expect(Math.abs(Math.round(g.width - 20 - g.primary.right))).toBe(0);
  expect(g.clipped).toBe(false);
});

test('a timed section at half of a 1920 screen keeps the clock, the calculator and Submit in the one row', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 900 });
  await page.goto('/');
  const library = page.locator('.original');
  await oneSection(page);
  await library.getByRole('button', { name: /^Quantitative, First Section/ }).click();
  await library.getByRole('button', { name: 'Timed', exact: true }).click();
  await library.getByRole('button', { name: 'Start Timed Section', exact: true }).click();
  await page.locator('dialog[open] button.primary').click();
  await expect(page.getByRole('timer')).toBeVisible();
  const g = await geometry(page);
  expect(g.bar.height).toBeLessThan(75);
  expect(Math.abs(Math.round(g.width - 20 - g.primary.right))).toBe(0);
  expect(g.clipped).toBe(false);
});
