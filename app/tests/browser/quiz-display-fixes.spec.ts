import { test, expect } from '@playwright/test';
import { readFileSync, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { chooseCollection, chooseSource } from './helpers';
const out = process.env.GRE_EVIDENCE_DIR ?? 'test-results/quiz-display-fixes/'; // screenshots go here, never into docs/
const affected = [
  { quiz: '1A', questions: [1, 2, 3], total: 10 },
  { quiz: '7A', questions: [1, 2], total: 15 },
  { quiz: '7B', questions: [8, 10], total: 15 },
];
for (const width of [1280, 390])
  for (const item of affected)
    test(`quiz ${item.quiz} prompt backgrounds inherit the app surface at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
      await page.goto('/');
      await chooseSource(page, 'GregMat Quizzes');
      await chooseCollection(page, 'Verbal', 'Vocab Progress');
      await page.getByRole('button', { name: `Start (I'm Overwhelmed) Vocab Progress Quiz #${item.quiz}`, exact: true }).click();
      for (const n of item.questions) {
        await page.getByRole('button', { name: new RegExp(`^Question ${n},`) }).click();
        await expect(page.getByText(`Question ${n} of ${item.total}`, { exact: true })).toBeVisible();
        const result = await page.locator('.desk-question .painted').evaluate(el => ({
          backgrounds: [...el.querySelectorAll('span')].map(s => getComputedStyle(s).backgroundColor).filter(c => c !== 'rgba(0, 0, 0, 0)'),
          colors: [...el.querySelectorAll<HTMLSpanElement>('span[style]')].map(s => getComputedStyle(s).color),
          expectedColor: getComputedStyle(el).color,
          background: getComputedStyle(el.closest('.focus')!).backgroundColor,
        }));
        expect(result.backgrounds).toEqual([]);
        expect(result.colors.every(c => c === result.expectedColor)).toBe(true);
        expect(result.background).toBe('rgb(242, 244, 246)');
        await expect(page.locator('.desk-question u')).not.toHaveCount(0);
        await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width);
        if (item.quiz === '1A' && n === 1) await page.screenshot({ path: out + `fixed-1a-${width}.png`, fullPage: true });
      }
    });

test('fixed prompt survives reload and review; quiz progress says Practice sets', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'GregMat Quizzes');
  await chooseCollection(page, 'Verbal', 'Vocab Progress');
  await page.getByRole('button', { name: "Start (I'm Overwhelmed) Vocab Progress Quiz #1A", exact: true }).click();
  await page.getByRole('radio', { name: 'simple', exact: true }).check();
  await page.getByRole('button', { name: 'Mark for Review', exact: true }).click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'simple', exact: true })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Marked for Review', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
  await expect(page.locator('.score b')).toHaveText('1 / 10');
  await expect(page.locator('.desk-question .painted span[style*="background-color"]')).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'simple Correct, your answer', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Back to GRE', exact: true }).click();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  const routes = page.getByRole('region', { name: 'Section Routes' }); // the set counts under Practice Sets: 1 of 10 right
  await expect(routes.locator('.bar-name', { hasText: 'Practice Sets' })).toBeVisible();
  await routes.getByText('Show Numbers').click();
  await expect(routes.getByRole('row', { name: /^Practice Sets/ })).toContainText('1 / 10');
  await expect(page.getByText('Unrated book practice', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: out + 'fixed-progress-label.png', fullPage: true });
});

test('original math and diagram colors remain available', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'GregMat Quizzes');
  await page.getByRole('button', { name: 'Start GRE Quant Flashcards Group 17 Quiz', exact: true }).click();
  await page.getByRole('button', { name: /^Question 3,/ }).click();
  await expect(page.locator('.desk-question image')).toHaveCount(1);
  await expect(page.getByText('Quantity A', { exact: true })).toBeVisible();
  await expect(page.getByText('Quantity B', { exact: true })).toBeVisible();
  await expect(page.locator('.desk-question math').first()).toBeVisible();
});

test('all four question banks remain byte-for-byte unchanged', async () => {
  const hashes = JSON.parse(readFileSync('tests/fixtures/quiz-display-source-hashes.json', 'utf8')) as Record<string, string>;
  for (const [path, hash] of Object.entries(hashes))
    expect(
      createHash('sha256')
        .update(readFileSync('../' + path))
        .digest('hex'),
    ).toBe(hash);
});
