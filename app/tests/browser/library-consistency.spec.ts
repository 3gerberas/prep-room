import { test, expect, type Page } from '@playwright/test';
import { randomMix, chooseSourceSections, oneSection } from './helpers';

const source = (page: Page, name: string) => chooseSourceSections(page, name);
const area = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'Practice area' })
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();

test('the Official Guide shows its board: two Quantitative sections, two Verbal sections and its two essays, with no area tabs', async ({
  page,
}) => {
  await page.goto('/');
  await source(page, 'ETS Official Guide Test 1');
  const row = (name: string) =>
    page.locator('.route-row', { has: page.getByRole('heading', { name, exact: true }) }).locator('.route-tile strong');
  await expect(row('Quantitative')).toHaveText(['Section 1', 'Section 2']);
  await expect(row('Verbal')).toHaveText(['Section 1', 'Section 2']);
  await expect(row('Writing')).toHaveText(['Issue Essay', 'Argument Essay']);
  await expect(page.getByRole('group', { name: 'Practice area' })).toHaveCount(0);
});

test('Writing is an area tab only where a source has essay prompts, and never a source kind of its own', async ({ page }) => {
  await page.goto('/');
  const areas = page.getByRole('group', { name: 'Practice area' }).getByRole('button', { name: /^Writing/ });
  for (const [name, prompts] of [
    ['ETS Official Guide Test 1', 2],
    ['ETS Official Guide Test 2', 2],
    ['All Sources', 7],
  ] as const) {
    await source(page, name);
    if (name !== 'All Sources') await randomMix(page); // a book's own test shows its essays on the board, so the area tabs are in the random mix
    await expect(areas).toHaveText(`Writing${prompts} prompts`);
  }
  for (const name of ['ETS Quant Book', 'ETS Verbal Book', 'GregMat Quizzes', 'TOEFL Vocab']) {
    await source(page, name);
    await expect(areas).toHaveCount(0);
  }
  await expect(page.getByRole('group', { name: 'Kind of source' }).getByRole('button', { name: 'Writing', exact: true })).toHaveCount(0);
});

test('the area tabs match what is shown: a single-area source has one tab, GregMat has Quantitative, Verbal and Writing in the random mix, and none beside its board', async ({
  page,
}) => {
  await page.goto('/');
  await source(page, 'ETS Quant Book');
  await expect(page.getByRole('group', { name: 'Practice area' }).getByRole('button')).toHaveCount(1);
  await source(page, 'GregMat Practice Tests');
  await expect(page.getByRole('group', { name: 'Practice area' })).toHaveCount(0); // the board shows both areas already
  await source(page, 'GregMat Practice Tests');
  await randomMix(page);
  await expect(page.getByRole('group', { name: 'Practice area' }).getByRole('button')).toHaveText([
    'Quantitative171 questions',
    'Verbal170 questions',
    'Writing3 prompts',
  ]);
});

test('GregMat Quizzes offers only the collections of the chosen area', async ({ page }) => {
  await page.goto('/');
  await source(page, 'GregMat Quizzes');
  const collections = page.getByRole('group', { name: 'Quiz Collection' });
  await area(page, 'Quantitative');
  await expect(collections).toHaveCount(0); // one collection, so nothing to choose
  await expect(page.getByRole('heading', { name: 'Practice Quizzes' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Start GRE Quant Flashcards Group 1 Quiz/ })).toBeVisible();
  await expect(page.getByText('Vocab Progress', { exact: true })).toHaveCount(0);
  await area(page, 'Verbal');
  await expect(collections.getByRole('button')).toHaveText(['Sentence Equivalence', 'Vocab Progress']);
  await expect(collections.getByRole('button', { name: 'Quant Flashcards' })).toHaveCount(0);
});

test('each source opens on "Pick a Set", and All Sources offers only the random mix', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Pick a Set' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.original')).toBeVisible();
  await source(page, 'All Sources');
  const mode = page.getByRole('group', { name: 'Mode' }); // dimmed and unclickable, showing the random mix that is in force
  await expect(mode.getByRole('button', { name: 'Random Mix' })).toHaveAttribute('aria-pressed', 'true');
  await expect(mode.getByRole('button', { name: 'Pick a Set' })).toBeDisabled();
  await expect(mode.getByRole('button', { name: 'Random Mix' })).toBeDisabled();
  await expect(mode).toHaveAttribute('title', 'All Sources is always a random mix');
  await expect(page.locator('.setup-card')).toBeVisible();
});

test('the interface says Quantitative, not Quant, outside product names', async ({ page }) => {
  await page.goto('/');
  await oneSection(page);
  await expect(page.locator('.original .start-bar')).toContainText('Quantitative · First Section');
  await expect(page.locator('.original .start-bar')).not.toContainText(/\bQuant ·/);
});

test('Mixed Ramp says it skips unrated questions when unrated questions exist', async ({ page }) => {
  await page.goto('/');
  await source(page, 'All Sources');
  await page
    .getByRole('group', { name: 'Difficulty' })
    .getByRole('button', { name: /^Mixed Ramp,/ })
    .click();
  await expect(page.locator('.setup-card .note')).toContainText('skips unrated');
  await source(page, 'ETS Quant Book');
  await randomMix(page);
  await page
    .getByRole('group', { name: 'Difficulty' })
    .getByRole('button', { name: /^Mixed Ramp,/ })
    .click();
  await expect(page.locator('.setup-card .note')).toContainText('Easy, then medium, then hard');
  await expect(page.locator('.setup-card .note')).not.toContainText('skips unrated');
});

test('the random mix and the set list never show together', async ({ page }) => {
  await page.goto('/');
  await source(page, 'ETS Verbal Book');
  await expect(page.locator('.chapter').first()).toBeVisible();
  await expect(page.locator('.setup-card')).toHaveCount(0);
  await randomMix(page);
  await expect(page.locator('.setup-card')).toBeVisible();
  await expect(page.locator('.chapter')).toHaveCount(0);
});

test('sources are grouped by kind across the top: every test on one board under Tests, quizzes and books in a row under Quizzes', async ({
  page,
}) => {
  await page.goto('/');
  const kinds = page.getByRole('group', { name: 'Kind of source' }),
    chips = page.getByRole('group', { name: 'Question Source' }),
    board = page.locator('.original');
  await expect(kinds.getByRole('button')).toHaveText(['Tests', 'Quizzes', 'All Sources']);
  await expect(chips).toHaveCount(0); // Tests in Pick a Set: the board's grouped buttons take the source row's place
  await expect(board.locator('.test-set-name')).toHaveText(['GregMat', 'ETS Official Guide']);
  await expect(board.getByRole('group', { name: 'Practice test' }).locator('.test-cell .score')).toHaveText([
    'Practice Test 1',
    'Practice Test 2',
    'Practice Test 3',
    'Practice Test 1',
    'Practice Test 2',
  ]);
  await board.getByRole('button', { name: 'ETS Official Guide Practice Test 2', exact: true }).click();
  await oneSection(page);
  await expect(board.getByRole('group', { name: 'Section routes' }).getByRole('button').first()).toHaveAccessibleName(
    'Quantitative, Section 1, 25 questions',
  );
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Random Mix', exact: true }).click();
  await expect(chips.getByRole('button')).toHaveText(['GregMat Practice Tests', 'ETS Official Guide Test 1', 'ETS Official Guide Test 2']); // a random mix is drawn from one source, so the row is back
  await expect(chips.getByRole('button', { name: 'ETS Official Guide Test 2' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Pick a Set', exact: true }).click();
  await kinds.getByRole('button', { name: 'Quizzes', exact: true }).click();
  await expect(chips.getByRole('button')).toHaveText(['GregMat Quizzes', 'TOEFL Vocab', 'ETS Quant Book', 'ETS Verbal Book']);
  await expect(chips.getByRole('button', { name: 'GregMat Quizzes' })).toHaveAttribute('aria-pressed', 'true');
  await kinds.getByRole('button', { name: 'All Sources', exact: true }).click();
  await expect(chips).toHaveCount(0);
});

test('on a laptop-sized window the GregMat board keeps readable cells', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/');
  await oneSection(page);
  const cell = (await page.locator('.route-tile').first().boundingBox())!;
  expect(cell.width).toBeGreaterThanOrEqual(90);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
