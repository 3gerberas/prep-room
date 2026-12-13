import { test, expect, type Page, type Locator } from '@playwright/test';
import { chooseCollection, chooseSource, oneSection } from './helpers';

const WIDTHS = [1280, 390];

async function goToQuestion(page: Page, question: number) {
  await page.getByRole('button', { name: new RegExp(`^Question ${question},`) }).click();
  await expect(page.getByText(`Question ${question} of`)).toBeVisible();
  await expect(page.locator('.desk-question .figure-frame[data-placed]').first()).toBeVisible();
}
const quiz = async (page: Page, title: string, question: number) => {
  await page.goto('/');
  await chooseSource(page, 'GregMat Quizzes');
  await chooseCollection(page, 'Quantitative', 'Quant Flashcards');
  await page.getByRole('button', { name: `Start ${title}`, exact: true }).click();
  await goToQuestion(page, question);
};
const practiceTest = async (page: Page, question: number) => {
  await page.goto('/');
  await oneSection(page);
  await page.locator('.original').getByRole('button', { name: 'Start Practice' }).click();
  await goToQuestion(page, question);
};
const book = async (page: Page, title: string, question: number) => {
  await page.goto('/');
  await chooseSource(page, 'ETS Quant Book');
  await page.getByRole('button', { name: `Start ${title}`, exact: true }).click();
  await goToQuestion(page, question);
};

/** The white space around the marks, in pixels, read from a picture of the frame itself (not from the app's own measurements). */
async function whiteSpace(page: Page, frame: Locator) {
  await page.addStyleTag({ content: '.figure-frame::after { display: none !important; }' });
  const shot = (await frame.screenshot()).toString('base64');
  return page.evaluate(async data => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const inset = 5,
      corner = 10,
      { width, height } = bitmap,
      pixels = context.getImageData(0, 0, width, height).data;
    let left = width,
      right = -1,
      top = height,
      bottom = -1;
    for (let y = inset; y < height - inset; y++)
      for (let x = inset; x < width - inset; x++) {
        const inCorner = (x < corner || x >= width - corner) && (y < corner || y >= height - corner);
        const at = (y * width + x) * 4;
        if (inCorner || 0.299 * pixels[at] + 0.587 * pixels[at + 1] + 0.114 * pixels[at + 2] >= 235) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    return { left, right: width - 1 - right, top, bottom: height - 1 - bottom };
  }, shot);
}

const CASES: [string, (page: Page) => Promise<void>][] = [
  ['Quant Flashcards Group 14, question 13 (marks were far to the right)', page => quiz(page, 'GRE Quant Flashcards Group 14 Quiz', 13)],
  ['Quant Flashcards Group 9, question 15 (marks were far to the left)', page => quiz(page, 'GRE Quant Flashcards Group 9 Quiz', 15)],
  ['Practice Test 1 First Section, question 3', page => practiceTest(page, 3)],
  ['ETS Quant Book Geometry, question 5 (a picture)', page => book(page, 'Geometry', 5)],
];

for (const width of WIDTHS)
  for (const [name, open] of CASES) {
    test(`the drawing sits in the middle of its frame: ${name}, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      const gap = await whiteSpace(page, page.locator('.desk-question .figure-frame').first());
      expect(Math.abs(gap.left - gap.right), `left ${gap.left}, right ${gap.right}`).toBeLessThanOrEqual(3);
      expect(Math.abs(gap.top - gap.bottom), `top ${gap.top}, bottom ${gap.bottom}`).toBeLessThanOrEqual(3);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        'no sideways scrolling',
      ).toBeLessThanOrEqual(0);
    });
  }

test('the figure is hidden only until it is centered, then shown', async ({ page }) => {
  await quiz(page, 'GRE Quant Flashcards Group 14 Quiz', 13);
  const svg = page.locator('.desk-question .figure-frame svg').first();
  await expect(svg).toHaveCSS('opacity', '1');
  expect(await svg.evaluate(s => (s as SVGElement).style.translate)).not.toBe('');
});

for (const width of WIDTHS) {
  test(`a figure opens enlarged, zooms in and out, fits again, and closes with Escape at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await quiz(page, 'GRE Quant Flashcards Group 14 Quiz', 13);
    const frame = page.locator('.desk-question .figure-frame').first();
    await frame.click();
    const view = page.getByRole('dialog', { name: 'Enlarged Figure' });
    await expect(view).toBeVisible();
    const art = view.locator('.zoom-art svg'),
      widthOf = async () => (await art.boundingBox())!.width;
    await expect(view.locator('.zoom-art')).toHaveAttribute('data-placed', 'true');
    if (width <= 640) {
      await expect(view.locator('.zoom-level')).toHaveText('200%');
      await page.getByRole('button', { name: 'Fit to Screen' }).click();
    } // a drawing opens large on a phone
    const fit = await widthOf();
    await expect(page.getByRole('button', { name: 'Zoom Out' })).toBeDisabled();
    await page.getByRole('button', { name: 'Zoom In' }).click();
    expect(await widthOf()).toBeCloseTo(fit * 1.5, 0);
    await page.keyboard.press('+');
    expect(await widthOf()).toBeCloseTo(fit * 2, 0);
    await expect(view.locator('.zoom-level')).toHaveText('200%');
    await page.getByRole('button', { name: 'Zoom Out' }).click();
    await page.getByRole('button', { name: 'Fit to Screen' }).click();
    expect(await widthOf()).toBeCloseTo(fit, 0);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(frame).toBeFocused();
  });
}

test('the enlarged view is full screen on a phone and keeps the figure whole at the fit size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await quiz(page, 'GRE Quant Flashcards Group 14 Quiz', 13);
  await page.locator('.desk-question .figure-frame').first().click();
  const box = (await page.locator('dialog.figure-zoom').boundingBox())!;
  expect(box.width).toBe(390);
  expect(box.height).toBe(844);
  await page.getByRole('button', { name: 'Fit to Screen' }).click();
  const art = (await page.locator('.zoom-art').boundingBox())!,
    stage = (await page.locator('.zoom-stage').boundingBox())!;
  expect(art.x).toBeGreaterThanOrEqual(stage.x);
  expect(art.x + art.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
});

test('the keyboard opens a figure, the arrow keys and number keys leave the question alone while it is open', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await quiz(page, 'GRE Quant Flashcards Group 14 Quiz', 13);
  await page.locator('.desk-question .figure-frame').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Enlarged Figure' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('2');
  await expect(page.getByText('Question 13 of 15')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.desk-question input:checked')).toHaveCount(0);
});

test('clicking outside the enlarged view closes it and leaves the answers alone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await practiceTest(page, 1);
  await page.locator('.desk-question .figure-frame').first().click();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await page.mouse.click(4, 450);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('.desk-question input:checked')).toHaveCount(0);
});

test('on a phone a drawing opens at 200%, centered, so its labels can be read; Fit to Screen is one tap away', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await quiz(page, 'GRE Quant Flashcards Group 14 Quiz', 13);
  await page.locator('.desk-question .figure-frame').first().click();
  const view = page.getByRole('dialog', { name: 'Enlarged Figure' }),
    stage = view.locator('.zoom-stage');
  await expect(view.locator('.zoom-level')).toHaveText('200%');
  const opened = (await view.locator('.zoom-art').boundingBox())!.width;
  const { left, spare } = await stage.evaluate(s => ({ left: s.scrollLeft, spare: s.scrollWidth - s.clientWidth }));
  expect(spare, 'wider than the screen at 200%').toBeGreaterThan(0);
  expect(Math.abs(left - spare / 2), 'centered').toBeLessThanOrEqual(2);
  await page.getByRole('button', { name: 'Fit to Screen' }).click();
  expect(opened).toBeGreaterThan((await view.locator('.zoom-art').boundingBox())!.width * 1.9);
});

test('on a phone a small picture opens at the size that fits, not enlarged', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await chooseSource(page, 'ETS Quant Book');
  await page.getByRole('button', { name: 'Start Geometry', exact: true }).click();
  await goToQuestion(page, 5);
  await page.locator('.desk-question .figure-frame').first().click();
  await expect(page.locator('.zoom-level')).toHaveText('100%');
});

test('zooming in keeps the middle of the picture in view', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await quiz(page, 'GRE Quant Flashcards Group 14 Quiz', 13);
  await page.locator('.desk-question .figure-frame').first().click();
  const stage = page.locator('.zoom-stage');
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  const { left, spare } = await stage.evaluate(s => ({ left: s.scrollLeft, spare: s.scrollWidth - s.clientWidth }));
  expect(spare).toBeGreaterThan(0);
  expect(Math.abs(left - spare / 2)).toBeLessThanOrEqual(2);
});
