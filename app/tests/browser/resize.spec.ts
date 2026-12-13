import { test, expect, type Page } from '@playwright/test';
import { original, randomMix } from './helpers';

const WIDTHS = [1400, 900, 600, 390, 320];
const resize = async (page: Page, width: number, height = 800) => {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(100);
};
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;
const inside = (b: { x: number; y: number; width: number; height: number }, size: { width: number; height: number }) =>
  b.x >= -1 && b.y >= -1 && b.x + b.width <= size.width + 1 && b.y + b.height <= size.height + 1;

test('the top bar never lets the title run into the clock, score or buttons while the window is resized', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto('/');
  await randomMix(page);
  await page.getByRole('button', { name: 'Timed', exact: true }).click();
  await page.getByRole('button', { name: 'Start Timed Practice' }).click();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await page.getByRole('timer').waitFor();
  for (const width of [...WIDTHS, ...[...WIDTHS].reverse()]) {
    await resize(page, width);
    const title = await box(page, '.focus-title'),
      actions = await box(page, '.focus-actions');
    const apart =
      title.y + title.height <= actions.y + 1 ||
      actions.y + actions.height <= title.y + 1 ||
      title.x + title.width <= actions.x + 1 ||
      actions.x + actions.width <= title.x + 1;
    expect(apart, `title and buttons overlap at ${width}px`).toBe(true);
    expect(inside(actions, { width, height: 800 }), `buttons leave the window at ${width}px`).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      `page scrolls sideways at ${width}px`,
    ).toBeLessThanOrEqual(0);
  }
});

test('the submit button stays reachable on the narrowest and shortest windows', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  for (const [width, height] of [
    [320, 568],
    [667, 375],
    [390, 844],
    [1400, 900],
  ]) {
    await resize(page, width, height);
    expect(
      inside((await page.getByRole('button', { name: 'Submit', exact: true }).boundingBox())!, { width, height }),
      `submit button off screen at ${width}x${height}`,
    ).toBe(true);
  }
});

test('resizing keeps your place and your answers', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: /^Question 3,/ }).click();
  await page.getByRole('radio').first().check();
  for (const [width, height] of [
    [360, 640],
    [1100, 700],
    [700, 500],
    [1500, 950],
  ])
    await resize(page, width, height);
  await expect(page.getByText('Question 3 of 12', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio').first()).toBeChecked();
  await page.getByRole('button', { name: /^Question 1,/ }).click();
  await expect(page.getByRole('radio').first()).toBeChecked();
});

test('the open calculator is pulled back inside a window that shrinks', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: 'Calculator' }).click();
  for (const [width, height] of [
    [900, 700],
    [390, 800],
    [320, 568],
    [1500, 900],
  ]) {
    await resize(page, width, height);
    expect(inside(await box(page, '.calculator'), { width, height }), `calculator off screen at ${width}x${height}`).toBe(true);
  }
});

test('the backup file chooser stays inside its card on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  const card = await box(page, '.backup-card:has(.file-pick)'),
    chooser = await box(page, '.file-pick');
  expect(chooser.x + chooser.width).toBeLessThanOrEqual(card.x + card.width + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('a passage and its question stack below 1000px and sit side by side above it', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/');
  await randomMix(page);
  await page
    .getByRole('button', { name: /^Verbal/ })
    .first()
    .click();
  await page
    .getByRole('group', { name: 'Topic' })
    .getByRole('button', { name: /^Reading Comprehension/ })
    .click();
  await page.getByRole('button', { name: 'Start Practice' }).click();
  await expect(page.getByText(/Question 1 of/)).toBeVisible();
  const layout = () => page.evaluate(() => getComputedStyle(document.querySelector('.desk-main.split')!).display);
  expect(await layout()).toBe('grid');
  await resize(page, 980);
  expect(await layout()).toBe('block');
  expect((await box(page, '.desk-passage')).height).toBeLessThanOrEqual(800 * 0.41);
  await resize(page, 1200);
  expect(await layout()).toBe('grid');
});
