import { test, expect, type Page } from '@playwright/test';
import { original, chooseSource } from './helpers';

async function scrollToBottom(page: Page) {
  const main = page.locator('.desk-main');
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.explanation img')].every(
      image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0,
    ),
  );
  await main.evaluate(el => {
    el.scrollTop = el.scrollHeight;
  });
  await expect.poll(() => main.evaluate(el => el.scrollTop)).toBeGreaterThan(100);
}

async function expectQuestionAtTop(page: Page, number: number) {
  await expect(page.locator('.desk-count')).toHaveText(`Question ${number} of 19`);
  await expect.poll(() => page.locator('.desk-main').evaluate(el => el.scrollTop)).toBe(0);
  await expect(page.locator('.desk-count')).toBeInViewport();
  await expect(page.locator('.quantities')).toBeInViewport();
}

for (const width of [390, 1280])
  test(`long explanation navigation starts at the question at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await chooseSource(page, 'ETS Quant Book');
    await page.getByRole('button', { name: 'Start Arithmetic', exact: true }).click();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
    await scrollToBottom(page);
    await page.getByRole('button', { name: 'Next →', exact: true }).click();
    await expectQuestionAtTop(page, 2);
    await scrollToBottom(page);
    await page.getByRole('button', { name: '← Back', exact: true }).click();
    await expectQuestionAtTop(page, 1);
    await scrollToBottom(page);
    await page.getByRole('button', { name: /^Question 3,/ }).click();
    await expectQuestionAtTop(page, 3);
  });

test('question navigation preserves scrolling in an unchanged shared passage', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto('/');
  const sections = await original(page);
  await sections.getByRole('button', { name: /^Verbal, Second · Hard,/ }).click();
  await sections.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: /^Question 14,/ }).click();
  const passage = page.getByLabel('Reading passage or chart');
  const top = await passage.evaluate(el => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  });
  expect(top).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Next →', exact: true }).click();
  await expect(page.locator('.desk-count')).toHaveText('Question 15 of 15');
  await expect.poll(() => passage.evaluate(el => el.scrollTop)).toBe(top);
  await expect(page.locator('.desk-count')).toBeInViewport();
});
