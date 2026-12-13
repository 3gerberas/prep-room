import { test, expect, type Page } from '@playwright/test';
import { chooseSource } from './helpers';

/**
 * The GRE page's Tests board can begin a whole test (Practice: Full Test): timed or untimed, the time preset
 * and, for GregMat's tests, adaptive second sections or your own. Begin Full Test asks to confirm, then the test starts.
 */
const practice = (page: Page) => page.getByRole('group', { name: 'Practice', exact: true });
const board = (page: Page) => page.locator('.original');

test('Full Test on the board starts a GregMat test with the choices made there: untimed, second sections you choose', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await chooseSource(page, 'GregMat Practice Tests');
  await expect(practice(page).getByRole('button', { name: 'Full Test' })).toHaveAttribute('aria-pressed', 'true'); // Full Test is the default (the user, 2026-11-24)
  await board(page).getByRole('button', { name: 'Practice Test 2', exact: true }).click();
  await expect(board(page).locator('.route-tile')).toHaveCount(0); // no section grid and no single section chosen
  await expect(board(page).getByRole('group', { name: 'Second Sections' }).getByRole('button', { name: 'Adaptive' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(board(page).locator('.start-bar')).toContainText('118 min · Writing and 54 questions · adaptive');
  await board(page).getByRole('group', { name: 'Time' }).getByRole('button', { name: '1.5×' }).click();
  await expect(board(page).locator('.start-bar')).toContainText('177 min');
  await board(page).getByRole('group', { name: 'How' }).getByRole('button', { name: 'Untimed', exact: true }).click();
  await expect(board(page).getByRole('group', { name: 'Time' })).toHaveCount(0);
  await board(page).getByRole('group', { name: 'Second Sections' }).getByRole('button', { name: 'I Choose' }).click();
  await board(page).getByRole('group', { name: 'Second Quantitative Difficulty' }).getByRole('button', { name: 'Hard' }).click();
  await board(page).getByRole('button', { name: 'Begin Full Test' }).click();
  await expect(page.getByRole('heading', { name: 'Start the Full Test?' })).toBeVisible(); // confirmed on the board, then it starts at once
  await page.getByRole('button', { name: 'Start Test', exact: true }).click();
  await expect(page.getByText('Untimed Full Test · 1 of 5')).toBeVisible();
  await expect(page.locator('.focus-bar')).toContainText('Practice Test 2');
});

test('a book’s test on the board: Full Test has no Second Sections, and begins on the clock with the book’s order', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await chooseSource(page, 'ETS Official Guide Test 1');
  await practice(page).getByRole('button', { name: 'Full Test' }).click();
  await board(page).getByRole('group', { name: 'How' }).getByRole('button', { name: 'Timed', exact: true }).click();
  await expect(board(page).getByRole('group', { name: 'Second Sections' })).toHaveCount(0);
  await expect(board(page).locator('.start-bar')).toContainText('the book’s order');
  await board(page).getByRole('button', { name: 'Begin Full Test' }).click();
  await expect(page.getByRole('heading', { name: 'Ready to Start the Clock?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel Start', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveCount(0); // nothing started
  await expect(board(page).getByRole('button', { name: 'ETS Official Guide Practice Test 1', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  ); // the book's own test, not GregMat's first
});

test('Full Test is the default and hides the section grid; One Section shows the whole grid, and the choice is remembered', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await chooseSource(page, 'GregMat Practice Tests');
  await expect(practice(page).getByRole('button', { name: 'Full Test' })).toHaveAttribute('aria-pressed', 'true');
  await expect(practice(page).getByRole('button')).toHaveText(['Full Test', 'One Section']); // Full Test first, and no sentence beside the choice (the user, 2026-11-24)
  await expect(board(page).getByText('Saved full tests are in My Sessions.')).toHaveCount(0);
  await expect(board(page).locator('.route-tile')).toHaveCount(0); // Quantitative, Verbal and Writing wait behind One Section
  await expect(board(page).getByRole('button', { name: 'Begin Full Test' })).toBeVisible();
  await practice(page).getByRole('button', { name: 'One Section' }).click();
  await expect(practice(page).getByRole('button', { name: 'One Section' })).toHaveAttribute('aria-pressed', 'true');
  await expect(board(page).locator('.route-tile').first()).toBeVisible();
  await expect(board(page).getByRole('button', { name: 'Start Practice' })).toBeVisible();
  await expect(board(page).getByRole('button', { name: 'Begin Full Test' })).toHaveCount(0);
  await page.reload();
  await chooseSource(page, 'GregMat Practice Tests');
  await expect(practice(page).getByRole('button', { name: 'One Section' })).toHaveAttribute('aria-pressed', 'true'); // remembered
  await board(page).locator('.route-tile').nth(1).click();
  await expect(board(page).locator('.route-tile[aria-pressed="true"]')).toHaveCount(1);
  await practice(page).getByRole('button', { name: 'Full Test' }).click();
  await expect(board(page).locator('.route-tile')).toHaveCount(0);
});

test('a section tile is a cell like the IELTS grid: Not Started, In Progress with the answers given, then the last score (2026-12-06)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await chooseSource(page, 'GregMat Practice Tests');
  await practice(page).getByRole('button', { name: 'One Section' }).click();
  const tiles = board(page).locator('.route-tile');
  await expect(tiles.nth(2)).toHaveClass(/\bcell\b.*\bnew\b/); // the first tile starts chosen, which draws its edge solid
  await expect(tiles.nth(2).locator('.state')).toHaveText('Not Started');
  await expect(tiles.nth(2)).toHaveCSS('border-top-style', 'dashed');
  await tiles.first().click();
  await board(page).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: 'Back to GRE' }).click();
  await expect(tiles.first()).toHaveClass(/\bgoing\b/);
  await expect(tiles.first().locator('.state')).toHaveText('In Progress');
  await expect(tiles.first().locator('.detail')).toHaveText('0 of 12 answered');
  await tiles.nth(1).click();
  await board(page).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
  await page.getByRole('button', { name: 'Back to GRE' }).click();
  await expect(tiles.nth(1)).toHaveClass(/\bdone\b/);
  await expect(tiles.nth(1).locator('.state')).toHaveText('Last: 0 / 15');
  const heights = await tiles.evaluateAll(bs => bs.slice(0, 4).map(b => Math.round(b.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1); // "Second · Medium" stays on one line, so a row is one height
});

test('The Full Test choices are one ledger: a row each for Practice, Timing, Second Sections and Practice Tools, its name at the left of its buttons (above them on a narrow window), one line under each, the long notes in "How Scoring Works" (2026-12-07)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await chooseSource(page, 'GregMat Practice Tests');
  const rows = board(page).locator('.practice-row, .full-setup .setup-row');
  await expect(rows.locator('.setup-name')).toHaveText(['Practice', 'Timing', 'Second Sections', 'Practice Tools']);
  await expect(board(page).locator('.setup-hint')).toHaveText([
    /^Writing 30 min · Quantitative 21 \/ 26 min · Verbal 18 \/ 23 min/,
    'Your first-section scores choose each second section.',
    'On adds a keyword underline and a highlighter.',
  ]);
  await expect(board(page).getByRole('link', { name: /ETS timing preset/ })).toBeVisible(); // the timing's source stays in sight
  await expect(board(page).locator('.setup-more')).not.toHaveAttribute('open', '');
  const names = await rows.locator('.setup-name').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().left)));
  expect(new Set(names).size, 'one column of names').toBe(1);
  for (const row of await rows.all()) {
    // at the left of its buttons on a computer
    const name = (await row.locator('.setup-name').boundingBox())!,
      first = (await row.getByRole('button').first().boundingBox())!;
    expect(name.x + name.width).toBeLessThan(first.x);
  }
  await board(page).getByRole('group', { name: 'Second Sections' }).getByRole('button', { name: 'I Choose' }).click();
  await expect(board(page).locator('.setup-choices.sub').getByRole('group')).toHaveCount(2);
  await board(page).locator('.setup-more summary').click();
  await expect(board(page).locator('.setup-more')).toContainText('Scaled scores are not estimated');
  for (const width of [820, 540]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px`).toBe(0);
  }
  const narrow = (await rows.nth(1).locator('.setup-name').boundingBox())!,
    btn = (await rows.nth(1).getByRole('button').first().boundingBox())!;
  expect(narrow.y + narrow.height, 'on a narrow window the name is above its buttons').toBeLessThanOrEqual(btn.y);
});
