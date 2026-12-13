import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { variants } from '../../src/engine/ielts';
import { saved } from './ielts-answers';

/**
 * Progress covers both exams (a remembered GRE / IELTS switch). IELTS, for Listening or Reading over both books: where you stand (the latest whole test,
 * the first, the best, the change), the whole tests over time (a dot each, opening its review), where the marks go (by part, by kind of question) and
 * the tests done (each opens in Tests by Skill). The recordings are a generated tone.
 */
const tone = readFileSync(new URL('./fixtures/tone-2s.mp3', import.meta.url));
const key = (n: number) =>
  (
    JSON.parse(readFileSync(new URL(`../../../content/ielts-cambridge-21/listening/test-${n}.json`, import.meta.url), 'utf8')) as {
      answers: Record<string, string[]>;
    }
  ).answers;
test.beforeEach(async ({ page }) => {
  await page.route('**/ielts-audio/**', route =>
    route.fulfill({ status: 200, body: tone, contentType: 'audio/mpeg', headers: { 'accept-ranges': 'bytes' } }),
  );
  await page.setViewportSize({ width: 1280, height: 900 });
});
const exam = (page: Page) => page.getByRole('radiogroup', { name: 'Exam' });

/** Finishes one Listening session of Cambridge 21 (a whole recording or a part), answering the given Part 1 questions from the key. */
async function listen(page: Page, test: number, choice: string, answer: number[] = []) {
  await page.goto('/#ielts');
  await page
    .getByRole('group', { name: 'Tests by skill' })
    .getByRole('button', { name: `Test ${test} Listening` })
    .click();
  const board = page.locator('.ielts-board');
  await board
    .getByRole('group', { name: `Test ${test} Listening` })
    .getByRole('button', { name: choice, exact: true })
    .click();
  await board.getByRole('button', { name: /^Start/ }).click();
  for (const n of answer) await page.getByRole('textbox', { name: `Question ${n}`, exact: true }).fill(variants(key(test)[n][0])[0]);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page
    .getByRole('button', { name: /^Submit/ })
    .last()
    .click();
  await expect(page.getByRole('button', { name: /^Back to IELTS/ })).toBeVisible();
  await saved(page);
}

test('IELTS progress: where you stand, the whole tests over time, where the marks go, and the tests done', async ({ page }) => {
  await listen(page, 1, 'Whole Recording', [1, 2, 3, 4, 5, 6]);
  await listen(page, 2, 'Whole Recording', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  await listen(page, 4, 'Part 3');
  await page.goto('/#progress');
  await exam(page).getByRole('radio', { name: 'IELTS' }).click();
  const stand = page.getByRole('region', { name: 'Where you stand in Listening' });
  await expect(stand.locator('.big')).toHaveText('10/ 40');
  await expect(stand.locator('.stand-facts b')).toHaveText(['6', '10', '+4']); // the first, the best, the change
  await expect(stand.locator('.range-note')).toContainText('lowest range for that test (0–19)');
  const dots = page.getByRole('button', { name: /^C21 Test \d, \d+ of 40/ });
  await expect(dots).toHaveCount(2);
  await expect(page.locator('.score-line .score')).toHaveText(['6', '10']);
  const parts = page.getByRole('list', { name: 'Average marks by part' });
  await expect(parts.locator('.name')).toHaveText(['Part 1', 'Part 2', 'Part 3', 'Part 4']);
  await expect(parts.locator('li').first().locator('.val')).toHaveText('8of 10'); // (6 + 10) / 2
  await expect(parts.locator('li').nth(2).locator('.val')).toHaveText('0of 10'); // three attempts at Part 3, none right
  await expect(page.getByRole('button', { name: 'Cambridge 21 Test 4 Listening: Part 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Cambridge 20 Test 2 Listening: Not yet' }).click(); // opens that test in Tests by Skill
  await expect(page.getByRole('heading', { name: 'IELTS', exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Book' }).getByRole('button', { name: 'IELTS 20' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 2 Listening' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.goto('/#progress');
  await page.getByRole('button', { name: /^C21 Test 1, 6 of 40/ }).click(); // a dot opens that test's review
  await expect(page).toHaveURL(/#ielts=/);
  await expect(page.getByRole('button', { name: 'Results' })).toBeVisible();
});

test('IELTS progress with nothing finished says what to do, and the Listening or Reading choice is remembered', async ({ page }) => {
  await page.goto('/#progress');
  await expect(exam(page).getByRole('radio', { name: 'GRE' })).toHaveAttribute('aria-checked', 'true'); // the GRE first
  await exam(page).getByRole('radio', { name: 'IELTS' }).click();
  await expect(page.getByText('Finish a Listening test or part to see your progress.')).toBeVisible();
  await page.getByRole('navigation', { name: 'Skill' }).getByRole('button', { name: 'Reading' }).click();
  await expect(page.getByText('Finish a Reading test or passage to see your progress.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cambridge 21 Test 1 Reading: Not yet' })).toBeVisible();
  await page.reload();
  await expect(exam(page).getByRole('radio', { name: 'IELTS' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('navigation', { name: 'Skill' }).getByRole('button', { name: 'Reading' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('Parts to Retry lists a part whose latest attempt missed questions; Start Retry begins it again, untimed, and a fully right retry clears it', async ({
  page,
}) => {
  await listen(page, 1, 'Part 1', [1, 2, 3, 4, 5, 6]); // 6 of 10
  await page.goto('/#progress');
  await exam(page).getByRole('radio', { name: 'IELTS' }).click();
  const card = page.getByRole('region', { name: 'Parts to Retry' }),
    row = card.locator('.session-row');
  await expect(row).toHaveCount(1);
  await expect(row.first()).toContainText('Test 1 · Part 1');
  await expect(row.first()).toContainText('Cambridge IELTS 21 · practised alone');
  await expect(row.first()).toContainText('4 missed');
  await expect(row.first().locator('.badge')).toHaveText('6 / 10 correct');
  await card.getByRole('button', { name: /^Start Retry/ }).click();
  await expect(page).toHaveURL(/#ielts=/);
  await expect(page.getByRole('timer')).toHaveCount(0); // untimed
  await expect(page.getByRole('textbox', { name: 'Question 1', exact: true })).toHaveValue(''); // a fresh attempt
  for (let n = 1; n <= 10; n++) await page.getByRole('textbox', { name: `Question ${n}`, exact: true }).fill(variants(key(1)[n][0])[0]);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page
    .getByRole('button', { name: /^Submit/ })
    .last()
    .click();
  await expect(page.getByRole('button', { name: /^Back to IELTS/ })).toBeVisible();
  await saved(page);
  await page.goto('/#progress');
  await expect(page.getByRole('region', { name: 'Parts to Retry' })).toContainText('Nothing to retry.'); // its latest attempt missed nothing
});

test('Parts to Retry shows five rows and the rest on Show All', async ({ page }) => {
  for (const [test, part] of [
    [1, 'Part 1'],
    [1, 'Part 2'],
    [1, 'Part 3'],
    [1, 'Part 4'],
    [2, 'Part 1'],
    [2, 'Part 2'],
  ] as const)
    await listen(page, test, part); // six parts, none answered
  await page.goto('/#progress');
  await exam(page).getByRole('radio', { name: 'IELTS' }).click();
  const card = page.getByRole('region', { name: 'Parts to Retry' });
  await expect(card.locator('.session-row')).toHaveCount(5);
  await card.getByRole('button', { name: 'Show All 6 Parts' }).click();
  await expect(card.locator('.session-row')).toHaveCount(6);
});

test('Start Retry continues a retry that was left unfinished instead of starting another', async ({ page }) => {
  await listen(page, 1, 'Part 1', [1, 2, 3]);
  await page.goto('/#progress');
  await exam(page).getByRole('radio', { name: 'IELTS' }).click();
  await page
    .getByRole('region', { name: 'Parts to Retry' })
    .getByRole('button', { name: /^Start Retry/ })
    .click();
  await expect(page).toHaveURL(/#ielts=/);
  const id = page.url().split('#ielts=')[1];
  await page.getByRole('textbox', { name: 'Question 1', exact: true }).fill('typed');
  await saved(page);
  await page.goto('/#progress');
  await page
    .getByRole('region', { name: 'Parts to Retry' })
    .getByRole('button', { name: /^Start Retry/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`#ielts=${id}$`));
  await expect(page.getByRole('textbox', { name: 'Question 1', exact: true })).toHaveValue('typed');
});
