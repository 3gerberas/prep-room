import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { answerPart, answerWhole, type TestData } from './ielts-answers';

/**
 * A sweep of every test of Cambridge IELTS 19 through the real screens: all Reading and Listening questions answered from the book's key (40 out of 40 for every test),
 * every Writing task opened and finished, every Speaking card visited, and no console warning or error anywhere. The recordings are replaced by a generated tone.
 */
test.describe.configure({ timeout: 300_000 });
const tone = readFileSync(new URL('./fixtures/tone-2s.mp3', import.meta.url));
const file = (skill: string, n: number) =>
  JSON.parse(readFileSync(new URL(`../../../content/ielts-cambridge-19/${skill}/test-${n}.json`, import.meta.url), 'utf8')) as Data;
type Data = TestData & { guidance: [number, number][] };

let problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('console', m => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text().slice(0, 200)}`);
  });
  page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
  await page.route('**/ielts-audio/**', route =>
    route.fulfill({ status: 200, body: tone, contentType: 'audio/mpeg', headers: { 'accept-ranges': 'bytes' } }),
  );
});
test.afterEach(() => {
  expect(problems, 'console problems').toEqual([]);
});

const grid = (page: Page) => page.getByRole('group', { name: 'Tests by skill' });
const board = (page: Page) => page.locator('.ielts-board');
async function chooseBook(page: Page) {
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Book' }).getByRole('button', { name: 'IELTS 19' }).click();
}
async function openCell(page: Page, testNo: number, skill: string, choice: string) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await chooseBook(page);
  await grid(page)
    .getByRole('button', { name: `Test ${testNo} ${skill}` })
    .click();
  await board(page)
    .getByRole('group', { name: `Test ${testNo} ${skill}` })
    .getByRole('button', { name: choice, exact: true })
    .click();
}

async function submitWholeAndCheck(page: Page, d: Data) {
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Test' }).click();
  const results = page.getByRole('dialog', { name: 'Results' });
  await expect(results.locator('.results-score strong')).toHaveText('40');
  const [low, high] = d.guidance[2];
  await expect(results.locator('.results-ranges li.reached')).toContainText(`${low}–${high}`); // 40 reaches the book's top range for this test
  await expect(results.locator('.results-parts li')).toHaveCount(d.passages.length);
}

for (const n of [1, 2, 3, 4]) {
  test(`Test ${n} Reading: all 40 questions answered from the book's key give 40 out of 40 and the book's top range`, async ({ page }) => {
    const d = file('reading', n);
    await openCell(page, n, 'Reading', 'Whole Test');
    await page.getByRole('group', { name: 'Time' }).getByRole('button', { name: 'Untimed' }).click();
    await board(page).getByRole('button', { name: 'Start Test' }).click();
    await expect(page.locator('.strip-nums button')).toHaveCount(40);
    await answerWhole(page, d, 'Passage');
    await expect(page.locator('.strip-note')).toContainText('40 of 40 answered');
    await submitWholeAndCheck(page, d);
  });

  test(`Test ${n} Listening: all 40 questions answered from the book's key give 40 out of 40 and the book's top range`, async ({
    page,
  }) => {
    const d = file('listening', n);
    await openCell(page, n, 'Listening', 'Whole Recording');
    await board(page).getByRole('button', { name: 'Start Test' }).click();
    await expect(page.locator('.strip-nums button')).toHaveCount(40);
    await answerWhole(page, d, 'Part');
    await expect(page.locator('.strip-note')).toContainText('40 of 40 answered');
    await submitWholeAndCheck(page, d);
    await page.getByRole('button', { name: 'Review My Answers' }).click();
    await expect(page.getByRole('region', { name: 'Audioscript' })).toBeVisible();
    expect(await page.locator('.tx-mark').count()).toBeGreaterThanOrEqual(10); // the first part's answers are marked in its audioscript
  });

  test(`Test ${n} Listening, Part ${n}: practised on its own, scored out of 10 with the audioscript`, async ({ page }) => {
    const d = file('listening', n);
    await openCell(page, n, 'Listening', `Part ${n}`);
    await board(page).getByRole('button', { name: 'Start Practice' }).click();
    await expect(page.locator('.strip-nums button')).toHaveCount(10);
    await answerPart(page, d, n);
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Submit Part' }).click();
    await expect(page.locator('.score')).toContainText('10 / 10 correct');
    await expect(page.getByRole('region', { name: 'Audioscript' })).toBeVisible();
  });

  test(`Test ${n} Writing: both tasks open with their prompts, the chart is a drawing, and finishing shows the book's sample`, async ({
    page,
  }) => {
    const w = JSON.parse(readFileSync(new URL(`../../../content/ielts-cambridge-19/writing/test-${n}.json`, import.meta.url), 'utf8')) as {
      tasks: { number: number; minWords: number; figure?: string; sample: { band: string } }[];
    };
    for (const task of w.tasks) {
      await openCell(page, n, 'Writing', `Task ${task.number}`);
      await board(page)
        .getByRole('button', { name: /^Start/ })
        .click();
      await expect(page.getByRole('status', { name: 'Word count' })).toHaveText(`0 / ${task.minWords} words`);
      const img = page.locator('.writing-prompt img');
      if (task.figure) {
        await expect(img).toBeVisible();
        expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 400)).toBe(true);
      } else await expect(img).toHaveCount(0);
      await page.getByRole('textbox', { name: 'Your Answer' }).fill('A short test answer.');
      await page.getByRole('button', { name: 'Submit', exact: true }).click();
      await page.getByRole('dialog', { name: 'Finish Writing' }).getByRole('button', { name: 'Confirm Finish' }).click();
      const sample = page.getByRole('region', { name: 'The book’s sample answer' });
      await expect(sample).toContainText(`Band ${task.sample.band.replace(/^Band /, '')}`);
      await expect(sample).toContainText('Examiner’s Comment');
      await page
        .getByRole('button', { name: /^Back to IELTS|Exit/ })
        .first()
        .click();
    }
  });

  test(`Test ${n} Speaking: every card can be visited and revealed, Part 2 is the cue card`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await chooseBook(page);
    await grid(page)
      .getByRole('button', { name: `Test ${n} Speaking` })
      .click();
    const summary = await board(page).locator('.start-bar p').innerText(),
      cards = Number(/(\d+) cards?/.exec(summary)![1]);
    await board(page).getByRole('button', { name: 'Start Speaking' }).click();
    const seen: string[] = [];
    for (let i = 0; i < cards; i++) {
      await page.getByRole('button', { name: 'Reveal Question' }).dblclick();
      const text = (await page.locator('.speak-window .speak-question').first().innerText()).trim();
      expect(text.length, `card ${i + 1}`).toBeGreaterThan(10);
      seen.push(`${(await page.locator('.speak-where').innerText()).trim()}: ${text}`);
      if (i < cards - 1) await page.getByRole('button', { name: 'Next Question →' }).click();
    }
    await expect(page.getByRole('button', { name: 'Next Question →' })).toBeDisabled(); // the last card
    expect(seen.filter(s => s.startsWith('Part 2'))).toHaveLength(1); // one cue card
    expect(new Set(seen).size).toBe(cards); // no card repeated
  });
}
