import { test, expect, type Page } from '@playwright/test';
import { chooseCollection, chooseSource, oneSection } from './helpers';

const WIDTHS = [1280, 390];

async function goToQuestion(page: Page, question: number) {
  await page.getByRole('button', { name: new RegExp(`^Question ${question},`) }).click();
  await expect(page.getByText(`Question ${question} of`)).toBeVisible();
}

/** A picture has no width until its file arrives, and a frame is not final until the figure is centered, so wait for both before measuring. */
async function whenPictureIsReady(page: Page) {
  const img = page.locator('.desk-question .figure-frame.is-picture img').first();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  await expect(page.locator('.desk-question .figure-frame').first()).toHaveAttribute('data-placed', 'true');
}

/** The frame is as wide as the question, has its border, and nothing runs past the screen. */
async function expectFramedFullWidth(page: Page) {
  const column = (await page.locator('.desk-question .rich').first().boundingBox())!;
  const frame = page.locator('.desk-question .figure-frame').first();
  const box = (await frame.boundingBox())!;
  expect(Math.abs(box.width - column.width), 'frame as wide as the question').toBeLessThanOrEqual(1);
  expect(Math.abs(box.x - column.x)).toBeLessThanOrEqual(1);
  expect(await frame.evaluate(f => getComputedStyle(f).borderTopWidth)).toBe('2px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  return {
    column,
    box,
    inner:
      box.width -
      2 * (await frame.evaluate(f => parseFloat(getComputedStyle(f).paddingLeft) + parseFloat(getComputedStyle(f).borderLeftWidth))),
  };
}

for (const width of WIDTHS) {
  test(`a quiz drawing is framed and zoomed to the question width at ${width}px (Group 14, question 13)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await chooseSource(page, 'GregMat Quizzes');
    await chooseCollection(page, 'Quantitative', 'Quant Flashcards');
    await page.getByRole('button', { name: 'Start GRE Quant Flashcards Group 14 Quiz', exact: true }).click();
    await goToQuestion(page, 13);
    const { inner } = await expectFramedFullWidth(page);
    const svg = (await page.locator('.desk-question .figure-frame svg').first().boundingBox())!;
    expect(svg.height).toBeLessThanOrEqual(24 * 16 + 1);
    expect(svg.width, 'the drawing zooms to fill the frame').toBeGreaterThanOrEqual(Math.min(inner, 24 * 16 * (360 / 108)) - 2);
    expect(svg.width, 'larger than the old 360 px').toBeGreaterThan(width === 1280 ? 600 : 300);
  });

  test(`the Practice Test 1 Quantitative First Section figure is framed full width at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await oneSection(page);
    await page.locator('.original').getByRole('button', { name: 'Start Practice' }).click();
    await goToQuestion(page, 1);
    const { inner } = await expectFramedFullWidth(page);
    const img = (await page.locator('.desk-question .figure-frame img').first().boundingBox())!;
    expect(img.width).toBeLessThanOrEqual(inner + 1);
    expect(img.width).toBeGreaterThan(inner * 0.5);
  });

  test(`an ETS book picture is framed full width and grows to it, but never past its own pixels, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await chooseSource(page, 'ETS Quant Book');
    await page.getByRole('button', { name: 'Start Geometry', exact: true }).click();
    await goToQuestion(page, 4);
    await whenPictureIsReady(page);
    const { inner } = await expectFramedFullWidth(page);
    const img = page.locator('.desk-question .figure-frame.is-picture img').first();
    const shown = (await img.boundingBox())!,
      natural = await img.evaluate(i => (i as HTMLImageElement).naturalWidth);
    expect(shown.width).toBeLessThanOrEqual(natural + 1); // never enlarged past its own pixels
    expect(shown.width).toBeGreaterThanOrEqual(Math.min(natural, inner, (24 * 16 * shown.width) / shown.height) - 2); // otherwise as large as the frame allows
  });
}
