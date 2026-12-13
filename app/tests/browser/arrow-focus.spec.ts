import { test, expect, type Page } from '@playwright/test';
import { oneSection } from './helpers';

async function start(page: Page, area: 'Quantitative' | 'Verbal' = 'Quantitative') {
  await page.goto('/');
  await oneSection(page);
  await page
    .locator('.original')
    .getByRole('button', { name: new RegExp(`^${area}, First Section,`) })
    .first()
    .click();
  await oneSection(page);
  await page.locator('.original').getByRole('button', { name: 'Start Practice' }).click();
  await expect(page.getByText('Question 1 of')).toBeVisible();
}
/** Moves keyboard focus with the browser's own key (Safari and WebKit move between buttons with Option+Tab) until `target` has it. */
async function tabTo(page: Page, browserName: string, target: import('@playwright/test').Locator) {
  const forward = browserName === 'webkit' ? 'Alt+Tab' : 'Tab',
    back = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';
  // Firefox goes on from the control last clicked and does not wrap round to the top, so a control before it is reached by going back (audit T4, 2026-12-12).
  for (const key of [forward, back])
    for (let i = 0; i < 80 && !(await target.evaluate(e => e === document.activeElement)); i++) await page.keyboard.press(key);
  await expect(target).toBeFocused();
}
const goTo = (page: Page, n: number) => page.getByRole('button', { name: new RegExp(`^Question ${n},`) }).click();

/** The element holding focus, and whether it shows a ring. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement;
    return { cls: a.className, tag: a.tagName, ring: getComputedStyle(a).outlineStyle !== 'none' && a.matches(':focus-visible') };
  });

test('after clicking a question number, an arrow key moves on without leaving a ring on the old number', async ({ page }) => {
  await start(page);
  await goTo(page, 3);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Question 4 of')).toBeVisible();
  expect((await focused(page)).ring).toBe(false);
  await expect(page.locator('.strip-nums button:focus-visible')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Question 5 of')).toBeVisible();
  expect((await focused(page)).ring).toBe(false);
});

test('after clicking in the question area, an arrow key does not draw a frame around the whole page area', async ({ page }) => {
  await start(page);
  await page.locator('.desk-count').click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Question 2 of')).toBeVisible();
  const state = await focused(page);
  expect(state.ring, `${state.tag}.${state.cls}`).toBe(false);
  expect(await page.locator('.desk').evaluate(d => getComputedStyle(d).outlineStyle)).toBe('none');
});

test('after clicking Next, the arrow keys keep working and no ring is left on Next or Back', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Question 3 of')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Question 2 of')).toBeVisible();
  expect((await focused(page)).ring).toBe(false);
});

test('a button reached with the keyboard still shows its focus ring', async ({ page, browserName }) => {
  await start(page);
  await tabTo(page, browserName, page.getByRole('button', { name: /^Question 5,/ }));
  expect((await focused(page)).ring).toBe(true);
});

test('a reading passage clicked with the mouse draws no box when the arrows scroll it', async ({ page }) => {
  await start(page, 'Verbal');
  for (let n = 1; n <= 12 && !(await page.locator('.desk-passage').count()); n++) await goTo(page, n);
  await page.locator('.desk-passage p').first().click();
  await page.keyboard.press('ArrowDown');
  expect(await page.locator('.desk-passage').evaluate(p => getComputedStyle(p).outlineStyle)).toBe('none');
  await expect(page.getByText(/Question \d+ of 12/)).toBeVisible();
});

test('a reading passage reached with the keyboard shows its ring inside the panel, not cut off at its edge', async ({
  page,
  browserName,
}) => {
  await start(page, 'Verbal');
  for (let n = 1; n <= 12 && !(await page.locator('.desk-passage').count()); n++) await goTo(page, n);
  await tabTo(page, browserName, page.locator('.desk-passage'));
  const ring = await page.locator('.desk-passage').evaluate(p => {
    const c = getComputedStyle(p);
    return { style: c.outlineStyle, offset: parseFloat(c.outlineOffset) };
  });
  expect(ring.style).toBe('solid');
  expect(ring.offset, 'drawn inside the panel').toBeLessThan(0);
});
