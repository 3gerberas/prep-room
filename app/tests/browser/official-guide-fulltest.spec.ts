import { test, expect, type Page } from '@playwright/test';
import { chooseSource, startBookSection, startBookTimed } from './helpers';

/** The book's test on the GRE page's Tests board, as a full test (Practice: Full Test). */
async function openSetup(page: Page) {
  await page.goto('/');
  await chooseSource(page, 'ETS Official Guide Test 1');
  await page.getByRole('group', { name: 'Practice', exact: true }).getByRole('button', { name: 'Full Test' }).click();
}
/** Begin the test (timed unless `untimed`), confirm, and wait for the first essay. */
async function begin(page: Page, options: { untimed?: boolean; preset?: string } = {}) {
  await openSetup(page);
  if (options.untimed) await page.getByRole('group', { name: 'How' }).getByRole('button', { name: 'Untimed', exact: true }).click();
  if (options.preset) await page.getByRole('group', { name: 'Time' }).getByRole('button', { name: options.preset, exact: true }).click();
  await page.getByRole('button', { name: 'Begin Full Test' }).click();
  await page.getByRole('button', { name: options.untimed ? 'Start Test' : 'Start Clock', exact: true }).click();
  await expect(page.getByLabel('Your Essay')).toBeVisible();
}
const finishEssay = async (page: Page) => {
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm Finish' }).click();
};
/** Answer the first question of the open section, whatever kind it is. */
async function answerFirst(page: Page) {
  const desk = page.locator('.desk-question');
  if (await desk.getByRole('radio').count()) await desk.getByRole('radio').first().check();
  else if (await desk.getByRole('checkbox').count()) await desk.getByRole('checkbox').first().check();
  else await desk.getByRole('textbox').first().fill('1');
}
/** Run the four sections, answering the first question of each, and check that the answer was recorded before finishing. */
async function runSections(page: Page) {
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: 'Start Next Section' }).click();
    await expect(page.getByText('Question 1 of 25', { exact: true })).toBeVisible();
    await answerFirst(page);
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.getByText(/^1 of 25 questions have a response/)).toBeVisible();
    await page.getByRole('button', { name: 'Confirm Finish' }).click();
  }
}

test('the board offers the Official Guide test beside the three GregMat tests and the book’s second test, with the book times and no second-section routing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openSetup(page);
  await expect(page.locator('.original').getByRole('group', { name: 'Practice test' }).getByRole('button')).toHaveCount(5);
  await expect(page.getByRole('group', { name: 'Second Sections' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Second Quantitative Difficulty' })).toHaveCount(0);
  const summary = page.locator('.original .start-bar');
  await expect(summary).toContainText('210 min · Two essays and 100 questions · the book’s order');
  await expect(page.getByRole('note')).toContainText('Each essay 30 min, Verbal sections 35 min, Quantitative sections 40 min');
  await page.getByRole('group', { name: 'Time' }).getByRole('button', { name: '1.5×', exact: true }).click();
  await expect(summary).toContainText('315 min');
  await page.getByRole('group', { name: 'How' }).getByRole('button', { name: 'Untimed', exact: true }).click();
  await expect(summary).toContainText('Untimed ·');
  await page.locator('.original').getByRole('button', { name: 'Practice Test 1', exact: true }).click(); // GregMat's own test is unchanged
  await expect(page.getByRole('group', { name: 'Second Sections' })).toBeVisible();
  await expect(summary).toContainText('Writing and 54 questions');
});

test('a timed run: the essays then the four sections, each with its own clock, and results with the book scores and sample essays', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await begin(page);
  await expect(page.getByRole('timer')).toHaveText(/^(30:00|29:5\d)$/);
  await expect(page.getByRole('heading', { name: 'Analyze an Issue' })).toBeVisible();
  await expect(page.getByText('Issue Essay')).toBeVisible();
  await expect(page.getByText('Full Test · 1 of 6')).toBeVisible();
  await page.getByLabel('Your Essay').fill('The issue essay written on the clock. '.repeat(8));
  await expect(page.getByText('56 words').first()).toBeVisible();
  await expect(page.locator('.samples')).toHaveCount(0); // no samples while the test is running
  await page.reload();
  await expect(page.getByLabel('Your Essay')).toHaveValue(/issue essay written/); // saved, and the clock was not restarted
  await expect(page.getByRole('timer')).toHaveText(/^29:\d\d$|^30:00$/);
  await finishEssay(page);
  await expect(page.getByRole('heading', { name: /Essay finished\. It is now locked\./ })).toBeVisible();
  await expect(page.getByText('Next: Argument Essay')).toBeVisible();
  await expect(page.getByText('30 minutes. The next clock has not started.')).toBeVisible();
  await page.getByRole('button', { name: 'Start Next Essay' }).click();
  await expect(page.getByRole('heading', { name: 'Analyze an Argument' })).toBeVisible();
  await expect(page.getByText('Full Test · 2 of 6')).toBeVisible();
  await page.getByLabel('Your Essay').fill('The argument essay, with evidence that would weaken it. '.repeat(5));
  await finishEssay(page);
  await expect(page.getByText('Next: Verbal 1')).toBeVisible();
  await expect(page.getByText('35 minutes. The next clock has not started.')).toBeVisible();
  await runSections(page);
  await expect(page.getByText('Test Complete')).toBeVisible();
  await expect(page.locator('.result-figure b')).toContainText('/ 100');
  await expect(page.locator('.score-cards .scaled')).toHaveCount(2);
  await expect(page.locator('.score-cards .scaled').first()).toContainText('scaled, from the book’s table');
  await expect(page.getByText('You took the test on the clock at standard time')).toBeVisible();
  await expect(page.getByText('They are not an official GRE score')).toBeVisible();
  await expect(page.getByLabel('Test stages').getByRole('button')).toHaveText([
    /Issue Essay/,
    /Argument Essay/,
    /Verbal 1/,
    /Verbal 2/,
    /Quantitative 1/,
    /Quantitative 2/,
  ]);
  // the first essay opens with its own text read-only, and the sample essays appear
  await expect(page.getByLabel('Your Essay')).toHaveValue(/issue essay written/);
  await expect(page.getByLabel('Your Essay')).toHaveJSProperty('readOnly', true);
  const samples = page.locator('.samples');
  await expect(samples).toContainText('Compare With the Book’s Sample Essays');
  await expect(samples.getByRole('button')).toHaveText(['Score 6', 'Score 5', 'Score 4', 'Score 3', 'Score 2', 'Score 1']);
  const six = await samples.innerText();
  await samples.getByRole('button', { name: 'Score 2' }).click();
  await expect(samples.getByRole('heading', { name: 'Sample Essay, Score 2' })).toBeVisible();
  expect(await samples.innerText()).not.toBe(six);
  await page
    .getByLabel('Test stages')
    .getByRole('button', { name: /Argument Essay/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Analyze an Argument' })).toBeVisible();
  await expect(page.getByLabel('Your Essay')).toHaveValue(/argument essay/);
});

test('an essay that runs out of time is locked and the next stage waits', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-08T09:00:00Z') });
  await begin(page);
  await page.clock.fastForward('30:01');
  await expect(page.getByRole('heading', { name: /Time expired\. This essay is now locked\./ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start Next Essay' })).toBeVisible();
});

test('extended time and untimed runs follow the book times', async ({ page }) => {
  await begin(page, { preset: '2×' });
  await expect(page.getByRole('timer')).toHaveText(/^(60:00|59:5\d)$/);
  await page.goto('/#sessions');
  const rows = page.locator('.session-row');
  await expect(rows.first()).toContainText('ETS Official Guide Practice Test 1');
  await begin(page, { untimed: true });
  await expect(page.getByRole('timer')).toHaveCount(0);
  await expect(page.getByText('Untimed Full Test · 1 of 6')).toBeVisible();
});

test('the finished test shows in My Sessions, and a run in progress says which stage it is on', async ({ page }) => {
  test.setTimeout(150_000);
  await begin(page, { untimed: true });
  await page.getByRole('button', { name: '← GRE' }).click();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.getByText('Full Test · Stage 1 of 6 · untimed')).toBeVisible();
  await page.getByRole('button', { name: /^Resume ETS Official Guide Practice Test 1/ }).click();
  await finishEssay(page);
  await page.getByRole('button', { name: 'Start Next Essay' }).click();
  await finishEssay(page);
  await runSections(page);
  await expect(page.getByText('Test Complete')).toBeVisible();
  await page
    .getByLabel('Test stages')
    .getByRole('button', { name: /Issue Essay/ })
    .click();
  await page.locator('.samples').getByRole('button', { name: 'Score 2' }).click();
  await page
    .getByLabel('Test stages')
    .getByRole('button', { name: /Argument Essay/ })
    .click();
  await expect(page.locator('.samples').getByRole('button', { name: 'Score 6' })).toHaveAttribute('aria-pressed', 'true'); // each essay starts at the best sample
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.getByText('Full Test · Two essays and four sections')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Review ETS Official Guide Practice Test 1/ })).toBeVisible();
});

test('one section of the book runs on the clock from the Practice Library, at the book time', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'ETS Official Guide Test 1');
  await expect(page.getByText('Saved full tests are in My Sessions.')).toHaveCount(0); // the sentence was removed (the user, 2026-11-24)
  await startBookTimed(page, 'Verbal', 1);
  await expect(page.locator('.original .start-bar')).toContainText('25 questions · 35 minutes');
  await expect(page.getByRole('heading', { name: 'Ready to Start the Clock?' })).toBeVisible(); // confirmed on the board
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await expect(page.getByText('Question 1 of 25', { exact: true })).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText(/^(35:00|34:5\d)$/);
  await expect(page.getByText('Verbal 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '← GRE' }).click();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.getByText('Timed Section · Verbal 1').locator('visible=true')).toHaveCount(1); // told apart from Verbal 2
});

test('one board lists all five tests, and a book’s Full Test begins that book’s own test', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'GregMat Practice Tests');
  await expect(page.locator('.original').getByRole('group', { name: 'Practice test' }).getByRole('button')).toHaveCount(5);
  await begin(page, { untimed: true });
  await expect(page.getByText('Untimed Full Test · 1 of 6')).toBeVisible(); // the book's two essays and four sections
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName === 'firefox', 'Firefox cannot emulate a phone (isMobile): audit T7, 2026-12-12.');
  test('a book section with a finished and an unfinished attempt shows Review, New Attempt and Resume in the bar, inside the screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/');
    await chooseSource(page, 'ETS Official Guide Test 1');
    await startBookSection(page, 'Verbal', 1); // finish one attempt
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
    await page.getByRole('button', { name: 'Back to GRE' }).click();
    await startBookSection(page, 'Verbal', 1); // and leave another in progress
    await page.getByRole('button', { name: 'Back to GRE' }).click();
    await page.getByRole('button', { name: /^Verbal, Section 1,/ }).click();
    const bar = page.locator('.start-bar');
    await expect(bar.getByRole('button')).toHaveText(['Review Last Attempt', 'Start a New Attempt', 'Resume Practice']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    for (const button of await bar.getByRole('button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(41.5);
  });

  test('setup, an essay and the results fit the screen, with 42 px buttons', async ({ page }) => {
    test.setTimeout(150_000);
    await openSetup(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Untimed', exact: true }).click();
    await page.getByRole('button', { name: 'Begin Full Test' }).click();
    await page.getByRole('button', { name: 'Start Test', exact: true }).click();
    await expect(page.getByLabel('Your Essay')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await finishEssay(page);
    await page.getByRole('button', { name: 'Start Next Essay' }).click();
    await finishEssay(page);
    await runSections(page);
    await expect(page.getByText('Test Complete')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button')]
        .filter(b => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.height < 41.5;
        })
        .map(b => `${b.textContent!.trim().slice(0, 20)}: ${Math.round(b.getBoundingClientRect().height)}`),
    );
    expect(small).toEqual([]);
  });
});
