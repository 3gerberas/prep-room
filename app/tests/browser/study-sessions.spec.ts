import { test, expect, type Page } from '@playwright/test';
import { firstChoice } from './helpers';

/** Study's Previous Sessions (the user, 2026-12-06): every Cards, Write and Quiz session, newest first, with how it went and one button: Continue when it was left half-way, Retry when it is done. */
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const rail = (page: Page) => page.getByRole('navigation', { name: 'Study Contents' });
const openStudy = async (page: Page) => {
  await page.goto('/#ielts');
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Study', level: 1 })).toBeVisible();
};
const unfold = async (page: Page) => {
  const where = page.locator('.rail-where');
  if (await where.isVisible()) await where.click();
};
const openSheet = async (page: Page, name: string) => {
  await unfold(page);
  await rail(page).getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
};
const openSessions = async (page: Page) => {
  await unfold(page);
  await rail(page).getByRole('button', { name: 'Sessions', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sessions', exact: true, level: 2 })).toBeVisible();
};
const exitRun = (page: Page) => page.getByRole('button', { name: 'Back to Study' }).click();
const rows = (page: Page) => page.locator('.study-sessions .session-row');

const giveUp = async (page: Page) => {
  await page.getByRole('button', { name: 'I Don’t Know' }).click();
  await expect(page.getByRole('status')).toHaveText('Here is the answer.');
  const answer = firstChoice(await page.locator('.write-result dd.correct').innerText());
  await page.getByLabel('Write the answer to go on').fill(answer);
  await page.keyboard.press('Enter');
};
const write = async (page: Page) => {
  await openSheet(page, 'Formal Words');
  await radio(page, 'Write').click();
  await page.getByRole('button', { name: 'Start Writing' }).click();
  for (let i = 0; i < 10; i++) await giveUp(page);
  await expect(page.locator('.write-score')).toHaveText(/^0 of 10/);
  await exitRun(page);
};

test('Previous Sessions is the last entry of the contents, under Speaking, and says so when nothing is done yet', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStudy(page);
  const entry = rail(page).getByRole('button', { name: 'Sessions', exact: true }),
    speaking = rail(page).getByRole('button', { name: 'Speaking', exact: true });
  expect((await entry.boundingBox())!.y).toBeGreaterThan((await speaking.boundingBox())!.y);
  await entry.click();
  await expect(entry).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'No Sessions Yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Go to Word List' }).click();
  await expect(page.getByRole('heading', { name: 'Word List', level: 2 })).toBeVisible();
  await expect(entry).not.toHaveAttribute('aria-current', 'page');
});

test('a Cards session is listed as it grows: Left Early with its answer mix, kept after a reload, and Continue goes on with the deck', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStudy(page);
  await openSheet(page, 'Formal Words');
  await radio(page, 'Cards').click();
  await page.getByRole('button', { name: 'Study Now' }).click();
  await page.keyboard.press('Space');
  await page.keyboard.press('3');
  await expect(page.locator('.counts')).toHaveAttribute('aria-label', 'New 19, Learning 1, Due 0');
  await page.keyboard.press('Space');
  await page.keyboard.press('1');
  await expect(page.locator('.counts')).toHaveAttribute('aria-label', 'New 18, Learning 2, Due 0');
  await exitRun(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Study', level: 1 })).toBeVisible(); // the address keeps the page
  await openSessions(page);
  await expect(rows(page)).toHaveCount(1);
  const row = rows(page).first();
  await expect(row.locator('strong')).toHaveText('Formal Words');
  await expect(row).toContainText('Cards · 2 cards · 1 min');
  await expect(row).toContainText('1 Again · 0 Hard · 1 Good · 0 Easy');
  await expect(row.locator('.badge')).toHaveText('Left Early');
  await expect(page.locator('.study-week')).toContainText('1 day studied · 2 cards');
  await expect(row.getByRole('button')).toHaveText('Continue');
  await row.getByRole('button', { name: 'Continue studying Formal Words' }).click();
  await expect(page.locator('.study-focus')).toBeVisible(); // straight into the cards, not the Today panel
  await expect(page.locator('.counts')).toHaveAttribute('aria-label', 'New 18, Learning 2, Due 0');
  await page.keyboard.press('Space');
  await page.keyboard.press('3');
  await exitRun(page);
  await openSessions(page);
  await expect(rows(page)).toHaveCount(1); // the same session, grown: not a second one
  await expect(rows(page).first()).toContainText('Cards · 3 cards');
});

test('a Write round left half-way is listed with Continue, which asks only the questions left and adds to the same session', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStudy(page);
  await openSheet(page, 'Formal Words');
  await radio(page, 'Write').click();
  await page.getByRole('button', { name: 'Start Writing' }).click();
  for (let i = 0; i < 3; i++) await giveUp(page);
  await exitRun(page);
  await openSessions(page);
  await expect(rows(page)).toHaveCount(1);
  const row = rows(page).first();
  await expect(row.locator('.badge')).toHaveText('Left Early');
  await expect(row).toContainText('0 right of 3 answers');
  await row.getByRole('button', { name: 'Continue writing Formal Words' }).click();
  await expect(page.getByText('Question 1 of 7')).toBeVisible();
  for (let i = 0; i < 7; i++) await giveUp(page);
  await expect(page.locator('.write-score')).toHaveText(/^0 of 7/);
  await exitRun(page);
  await openSessions(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first().locator('.badge')).toHaveText('0 / 10 correct');
  await expect(rows(page).first().getByRole('button')).toHaveText('Retry');
});

test('a Quiz left half-way is listed with Continue, which asks the markers left', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStudy(page);
  await openSheet(page, 'Linking Words');
  await radio(page, 'Quiz').click();
  await page.getByRole('button', { name: 'Start Quiz' }).click();
  for (let i = 0; i < 4; i++) {
    await page.getByRole('group', { name: 'Answers' }).getByRole('button').first().click();
    await page.getByRole('button', { name: /^(Next Question|See Your Result)$/ }).click();
  }
  await exitRun(page);
  await openSessions(page);
  const row = rows(page).first();
  await expect(row.locator('.badge')).toHaveText('Left Early');
  await expect(row).toContainText('right of 4 answers');
  await row.getByRole('button', { name: 'Continue the Linking Words quiz' }).click();
  await expect(page.getByText('Question 1 of 6')).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.getByRole('group', { name: 'Answers' }).getByRole('button').first().click();
    await page.getByRole('button', { name: /^(Next Question|See Your Result)$/ }).click();
  }
  await expect(page.getByRole('heading', { name: 'Quiz Done' })).toBeVisible();
  await exitRun(page);
  await openSessions(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first().getByRole('button')).toHaveText('Retry');
});

test('an undone answer leaves the session too, and a session with no answer is never listed', async ({ page }) => {
  await openStudy(page);
  await openSheet(page, 'Formal Words');
  await radio(page, 'Cards').click();
  await page.getByRole('button', { name: 'Study Now' }).click();
  await page.keyboard.press('Space');
  await page.keyboard.press('3');
  await page.keyboard.press('z');
  await exitRun(page);
  await openSessions(page);
  await expect(page.getByRole('heading', { name: 'No Sessions Yet' })).toBeVisible();
});

test('a Write round is listed with its score and what was missed, and Retry writes the missed ones again', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStudy(page);
  await write(page);
  await openSessions(page);
  const row = rows(page).first();
  await expect(row.locator('strong')).toHaveText('Formal Words');
  await expect(row.locator('.badge')).toHaveText('0 / 10 correct');
  await expect(row.locator('.badge')).toHaveClass(/low/);
  await expect(row.locator('.study-missed')).toContainText('Missed:');
  await expect(row.locator('.study-missed')).toContainText('7 more');
  await row.getByRole('button', { name: 'Write the 10 missed again' }).click();
  await expect(page.locator('.focus-bar .focus-sub')).toHaveText('Write');
  await expect(page.getByText('Question 1 of 10')).toBeVisible();
  for (let i = 0; i < 10; i++) await giveUp(page);
  await exitRun(page);
  await openSessions(page);
  await expect(rows(page)).toHaveCount(2); // the second round is its own session
});

test('a Quiz is listed, the filter shows one kind, and every Retry is one size', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStudy(page);
  await write(page);
  await openSheet(page, 'Linking Words');
  await radio(page, 'Quiz').click();
  await page.getByRole('button', { name: 'Start Quiz' }).click();
  for (let i = 0; i < 10; i++) {
    await page.getByRole('group', { name: 'Answers' }).getByRole('button').first().click();
    await page.getByRole('button', { name: /^(Next Question|See Your Result)$/ }).click();
  }
  await expect(page.getByRole('heading', { name: 'Quiz Done' })).toBeVisible();
  await exitRun(page);
  await openSessions(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first().locator('strong')).toHaveText('Linking Words');
  await expect(rows(page).first()).toContainText('Quiz ·');
  await expect(rows(page).first().getByRole('button')).toHaveAccessibleName('Quiz Linking Words again');
  await radio(page, 'Write').click();
  await expect(rows(page)).toHaveCount(1);
  await radio(page, 'Cards').click();
  await expect(page.getByText('No cards sessions yet.')).toBeVisible();
  await radio(page, 'All').click();
  const sizes = await page
    .locator('.study-sessions .session-row > button')
    .evaluateAll(bs => [
      ...new Set(bs.map(b => `${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`)),
    ]);
  expect(sizes).toHaveLength(1);
  await rows(page)
    .first()
    .getByRole('button', { name: /^Quiz Linking Words again/ })
    .click();
  await expect(page.locator('.focus-bar .focus-sub')).toHaveText('Quiz');
  await expect(page.getByText('Question 1 of 10')).toBeVisible();
});

for (const width of [1280, 820, 540])
  test(`the list fits ${width} px: the pill by the text on a narrow window, Retry at the right, no sideways scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openStudy(page);
    await write(page);
    await openSessions(page);
    const row = rows(page).first(),
      pill = (await row.locator('.badge').boundingBox())!,
      button = (await row.getByRole('button').boundingBox())!,
      text = (await row.locator('.study-session-text').boundingBox())!;
    expect(Math.round(button.width)).toBe(112);
    expect(button.x + button.width).toBeLessThanOrEqual(width);
    if (width > 640)
      expect(Math.abs(pill.y + pill.height / 2 - (button.y + button.height / 2))).toBeLessThan(3); // pill and button centred on the row, as in My Sessions
    else expect(pill.y).toBeGreaterThan(text.y);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

test('studying many packs at once keeps the saved progress readable, and Continue brings the packs back', async ({ page }) => {
  const heads = ['abandon', 'academy', 'access', 'adapt', 'adjust', 'alter'];
  await openStudy(page);
  await openSheet(page, 'Word List');
  await radio(page, 'Cards').click();
  for (const h of heads) {
    await page.getByRole('searchbox', { name: 'Find Packs' }).fill(h);
    await page.getByRole('checkbox', { name: `Select ${h}`, exact: true }).check();
  }
  await page.getByRole('button', { name: 'Study 6 Packs' }).click();
  await page.getByRole('button', { name: 'Show Answer' }).click();
  await page.getByRole('button', { name: /^Good/ }).click();
  await exitRun(page);
  await openSessions(page);
  await expect(page.getByText('could not be read')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await rows(page)
    .getByRole('button', { name: /^Continue studying/ })
    .click();
  await expect(page.getByRole('button', { name: 'Back to Study' })).toBeVisible();
  await exitRun(page);
  await expect(page.getByRole('button', { name: 'Study 6 Packs' })).toBeVisible();
});

test('Continue waits while the study sheets are still loading, then opens the cards (audit D1, 2026-12-12)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStudy(page);
  await openSheet(page, 'Formal Words');
  await radio(page, 'Cards').click();
  await page.getByRole('button', { name: 'Study Now' }).click();
  await page.keyboard.press('Space');
  await page.keyboard.press('3');
  await exitRun(page);
  let release!: () => void;
  const held = new Promise<void>(done => {
    release = done;
  });
  await page.route(/virtual[:_]ielts-study/, async route => {
    await held;
    await route.continue();
  }); // the sheets arrive when the test says
  await page.reload({ waitUntil: 'commit' }); // the held sheets would keep the load event waiting in Firefox's dev server
  await openSessions(page);
  const go = rows(page).first().getByRole('button', { name: 'Continue studying Formal Words' });
  await expect(go).toBeDisabled(); // not a button that looks ready and does nothing
  release();
  await expect(go).toBeEnabled();
  await go.click();
  await expect(page.locator('.study-focus')).toBeVisible();
});
