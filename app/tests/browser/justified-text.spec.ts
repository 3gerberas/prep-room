import { test, expect, type Page } from '@playwright/test';
import { chooseSource, oneSection } from './helpers';

/** GRE Verbal, Quantitative and Writing: passages, question text and essay prompts are justified (the user, 2026-11-22). Quantity boxes stay centred. */
const align = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate(e => ({ align: getComputedStyle(e).textAlign, hyphens: getComputedStyle(e).hyphens }));

test('a Verbal passage and its question text are justified', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await chooseSource(page, 'GregMat Practice Tests');
  await oneSection(page);
  await page.getByRole('button', { name: /^Verbal, First Section/ }).click();
  await page
    .locator('.original .start-bar')
    .getByRole('button', { name: /^Start/ })
    .click();
  await expect(page.locator('.desk-passage, .desk-question').first()).toBeVisible();
  // the first Verbal questions may have no passage: step on until one has
  for (let i = 0; i < 12 && !(await page.locator('.desk-passage p').count()); i++)
    await page.getByRole('button', { name: 'Next →' }).click();
  expect((await align(page, '.desk-passage p')).align).toBe('justify');
  expect((await align(page, '.desk-question .rich p')).align).toBe('justify');
});

test('a Quantitative question’s text is justified and its quantity boxes keep their centring', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await oneSection(page);
  await page
    .locator('.original .start-bar')
    .getByRole('button', { name: /^Start/ })
    .click(); // the Quantitative comparison section
  await expect(page.locator('.quantities')).toBeVisible();
  expect((await align(page, '.quantities .rich p')).align).toBe('center');
  expect((await align(page, '.quantities')).align).toBe('start');
  expect(
    await page
      .locator('.quantities > div')
      .first()
      .evaluate(e => getComputedStyle(e).textAlign),
  ).toBe('center');
});

test('a GRE essay prompt is justified', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await chooseSource(page, 'All Sources');
  await page
    .getByRole('group', { name: 'Practice area' })
    .getByRole('button', { name: /^Writing/ })
    .click();
  await page
    .getByRole('button', { name: /^Write .+ untimed$/ })
    .first()
    .click();
  await expect(page.locator('.desk-passage')).toBeVisible();
  expect((await align(page, '.desk-passage p')).align).toBe('justify');
});

test('GRE answer choices are justified, and so are the IELTS instructions, statements and answer choices (the user, 2026-11-22)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await chooseSource(page, 'GregMat Practice Tests');
  await oneSection(page);
  await page.getByRole('button', { name: /^Verbal, First Section/ }).click();
  await page
    .locator('.original .start-bar')
    .getByRole('button', { name: /^Start/ })
    .click();
  await expect(page.locator('.desk-question .choice .rich p').first()).toBeVisible();
  expect((await align(page, '.desk-question .choice .rich p')).align).toBe('justify');
  for (const [passage, selectors] of [
    ['Passage 3', ['.instruction', '.mcq legend', '.choice .rich p', '.stmt-text p']],
    ['Passage 1', ['.instruction', '.stmt-text p']],
  ] as const) {
    await page.goto('/#ielts');
    await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Reading' }).click();
    await page
      .locator('.ielts-board')
      .getByRole('group', { name: 'Test 1 Reading' })
      .getByRole('button', { name: passage, exact: true })
      .click();
    await page
      .locator('.ielts-board')
      .getByRole('button', { name: /^Start/ })
      .click();
    for (const s of selectors) {
      await page.locator(`.ielts-reading .desk-question ${s}`).first().waitFor({ state: 'attached' });
      expect((await align(page, `.ielts-reading .desk-question ${s}`)).align, `${passage}: ${s}`).toBe('justify');
    }
  }
});
