import { test, expect } from '@playwright/test';
import { randomMix } from './helpers';

/** The first answer control in the question area (not the library's own checkboxes). A random set can start with a select-all question. */
const choice = (page: import('@playwright/test').Page) =>
  page.locator('.desk-question').getByRole('radio').or(page.locator('.desk-question').getByRole('checkbox')).first();
const tile = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('group', { name: 'Difficulty' }).getByRole('button', { name: new RegExp(`^${name},`) });

test('the library offers Quantitative and Verbal with the real pool sizes, and the Writing tab counts prompts, not questions', async ({
  page,
}) => {
  await page.goto('/');
  await randomMix(page);
  await expect(page.getByRole('button', { name: /^Quantitative.*171 questions/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^Verbal.*170 questions/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Practice area' }).getByRole('button', { name: /^Writing/ })).toHaveText('Writing3 prompts'); // GregMat has three essay prompts
  for (const [name, n] of [
    ['Easy', 57],
    ['Medium', 62],
    ['Hard', 52],
    ['Mixed Ramp', 171],
  ] as const) {
    await expect(tile(page, name)).toHaveAccessibleName(new RegExp(`${n} questions`));
    await expect(tile(page, name)).toContainText(String(n));
  }
  await expect(tile(page, 'Unrated')).toHaveCount(0); // every question now has a difficulty, so there is no unrated group to offer
  await expect(page.getByRole('button', { name: /^Arithmetic · \d+/ })).toBeVisible();
  await expect(page.getByText(/\d+ of these 62 ratings are estimates\./)).toBeVisible();
  await expect(page.getByText(/not an official rating/)).toHaveCount(0);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByText(/not an official rating/)).toBeVisible();
});

test('a topic narrows the difficulty tiles, and counts never exceed what exists', async ({ page }) => {
  await page.goto('/');
  await randomMix(page);
  await tile(page, 'Hard').click();
  const geometry = page.getByRole('group', { name: 'Topic' }).getByRole('button', { name: /^Geometry/ });
  const n = Number((await geometry.textContent())!.match(/· (\d+)/)![1]);
  await geometry.click();
  await expect(tile(page, 'Hard')).toHaveAccessibleName(new RegExp(`${n} questions`));
  await expect(tile(page, 'Hard')).toContainText(String(n));
  await expect(page.getByRole('button', { name: '30', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: `All ${n}` })).toBeEnabled();
  await page.getByLabel('Custom number of questions').fill('999');
  await expect(page.getByText(`Only ${n} are available here`)).toBeVisible();
  await expect(page.locator('.setup-card .start-bar strong')).toHaveText(`${n} questions`);
});

test('an untimed Verbal set runs from setup to review, and shows up in the library and My sessions', async ({ page }) => {
  await page.goto('/');
  await randomMix(page);
  await page
    .getByRole('button', { name: /^Verbal/ })
    .first()
    .click();
  await tile(page, 'Hard').click();
  await page
    .getByRole('group', { name: 'Topic' })
    .getByRole('button', { name: /^Reading Comprehension/ })
    .click();
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice' }).click();
  await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
  await expect(page.getByText('Verbal · Hard · Reading comprehension')).toBeVisible();
  // A Hard Reading Comprehension draw can start with a stand-alone argument question (it has no separate passage), so look for one that has a passage.
  let withPassage = false;
  for (let n = 0; n < 5 && !withPassage; n++) {
    await page.locator('.strip-nums button').nth(n).click();
    withPassage = (await page.locator('.desk-passage').count()) > 0;
  }
  expect(withPassage, 'the set has a question with a passage').toBe(true);
  await expect(page.getByLabel('Reading passage or chart')).toBeVisible();
  await page.locator('.strip-nums button').first().click();
  await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
  await choice(page).check();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Question 2 of 5', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Set' }).click();
  await expect(page.getByText('Set complete', { exact: true })).toBeVisible();
  await expect(page.getByText(/^Hard( \(estimated\))? · Reading Comprehension\./)).toBeVisible();
  await expect(page.getByText(/From Practice Test \d/)).toBeVisible();
  await page.getByRole('button', { name: '← GRE' }).click();
  await expect(page.getByText('Practice Set · 5 questions')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Verbal.*1 answered/ })).toBeVisible();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.getByText(/Practice Set · 5 questions/)).toBeVisible();
});

test('a timed set shows the test-pace minutes, asks before the clock starts, and then runs it', async ({ page }) => {
  await page.goto('/');
  await randomMix(page);
  await tile(page, 'Medium').click();
  await page.getByRole('button', { name: 'Timed', exact: true }).click();
  await expect(page.getByText('18', { exact: true })).toBeVisible(); // 10 Quant questions at 1:45
  await page.getByRole('button', { name: 'Relaxed 1.5×' }).click();
  await expect(page.getByText('26', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Start Timed Practice' }).click();
  await expect(page.getByRole('heading', { name: 'Ready to Start the Clock?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel Start' }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await page.getByRole('button', { name: 'Start Timed Practice' }).click();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await expect(page.getByRole('timer')).toContainText(/2[56]:\d\d/);
  await expect(page.getByRole('button', { name: 'Calculator' })).toBeVisible();
});

test('a timed set closes itself when the time runs out and keeps what was answered', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await randomMix(page);
  await page
    .getByRole('button', { name: /^Verbal/ })
    .first()
    .click();
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Timed', exact: true }).click();
  await page.getByRole('button', { name: 'Custom Minutes' }).click();
  await page.getByLabel('Minutes for the whole set').fill('1');
  await page.getByRole('button', { name: 'Start Timed Practice' }).click();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await choice(page).check();
  await page.clock.fastForward('01:05');
  await expect(page.getByText('Set complete', { exact: true })).toBeVisible();
  await expect(choice(page)).toBeDisabled();
  await expect(choice(page)).toBeChecked();
});
