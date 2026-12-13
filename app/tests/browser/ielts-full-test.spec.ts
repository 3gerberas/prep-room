import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { variants } from '../../src/engine/ielts';

/**
 * The IELTS Full Test: Listening, Reading and Writing of one test back to back (Speaking is taken on its own). Each row of the grid starts with its
 * Full Test; between two sections the next one waits for Start (or, with Go Straight On, begins at once); scores wait for the end, where Full Test
 * Results gives the raw scores and Writing's word counts. The recordings are a generated tone.
 */
const tone = readFileSync(new URL('./fixtures/tone-2s.mp3', import.meta.url));
const key = (
  JSON.parse(readFileSync(new URL('../../../content/ielts-cambridge-21/listening/test-1.json', import.meta.url), 'utf8')) as {
    answers: Record<string, string[]>;
  }
).answers;
test.beforeEach(async ({ page }) => {
  await page.route('**/ielts-audio/**', route =>
    route.fulfill({ status: 200, body: tone, contentType: 'audio/mpeg', headers: { 'accept-ranges': 'bytes' } }),
  );
  await page.setViewportSize({ width: 1280, height: 900 });
});
const grid = (page: Page) => page.getByRole('group', { name: 'Tests by skill' });
/** The status of every saved IELTS session, read straight from the database the app writes to. */
const storedStatuses = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>(resolve => {
        const open = indexedDB.open('gre-studio-recovery');
        open.onsuccess = () => {
          const all = open.result.transaction('ielts').objectStore('ielts').getAll();
          all.onsuccess = () => {
            resolve(all.result.map((r: { status: string }) => r.status));
            open.result.close();
          };
        };
        open.onerror = () => resolve([]);
      }),
  );
const submit = async (page: Page) => {
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page
    .getByRole('button', { name: /^Submit/ })
    .last()
    .click();
};

test('a Full Test runs Listening, Reading and Writing in order, waits between them, and gives the raw scores at the end', async ({
  page,
}) => {
  await page.goto('/#ielts');
  await expect(page.locator('.skills-grid .col-head')).toHaveText(['Full Test', 'Listening', 'Reading', 'Writing', 'Speaking']);
  const cell = grid(page).getByRole('button', { name: 'Test 1 Full Test' });
  await expect(cell).toContainText('Not Started');
  await cell.click();
  const setup = page.getByRole('group', { name: 'Test 1 Full Test' });
  await expect(setup.locator('.full-steps b')).toHaveText(['Listening', 'Reading', 'Writing']);
  await expect(
    setup.getByRole('group', { name: 'Between Sections' }).getByRole('button', { name: 'Start Each When Ready' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(setup.locator('.start-bar')).toContainText('About 2 h 42 min · 80 questions and 2 essays');
  await setup.getByRole('button', { name: 'Start Full Test' }).click();
  await expect(page).toHaveURL(/#ielts=full:/);
  await page.getByRole('textbox', { name: 'Question 1', exact: true }).fill(variants(key[1][0])[0]);
  await submit(page);
  await expect(page.getByRole('heading', { name: 'Listening is done' })).toBeVisible(); // no score yet
  await expect(page.locator('.focus-bar')).toContainText('Section 1 of 3 done');
  await expect(page.getByText(/of 40/)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Listening is done' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to IELTS' }).click();
  await expect(page.locator('.continue')).toContainText('Cambridge IELTS 21 Test 1 Full Test');
  await expect(page.locator('.continue')).toContainText('Next: Reading');
  await expect(grid(page).getByRole('button', { name: 'Test 1 Full Test' })).toContainText('In Progress: Reading');
  await page.getByRole('button', { name: 'Continue Where You Left Off' }).click();
  await page.getByRole('button', { name: 'Start Reading' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await submit(page);
  await expect(page.getByRole('heading', { name: 'Reading is done' })).toBeVisible();
  await page.getByRole('button', { name: 'Start Writing' }).click();
  await page.getByRole('textbox').first().fill('The chart shows three things.');
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('dialog', { name: 'Finish Writing' }).getByRole('button', { name: 'Confirm Finish' }).click();
  const results = page.getByRole('region', { name: 'Full Test Results' });
  await expect(results.locator('th')).toHaveText(['Listening', 'Reading', 'Writing']);
  await expect(results.locator('.num').first()).toHaveText('1 / 40');
  await expect(results).toContainText('The book’s lowest range for this test');
  await expect(results).toContainText('Task 1 · 5 words');
  await expect(results).toContainText('Task 2 · 0 words');
  await results.getByRole('button', { name: 'Review' }).first().click(); // a section's own review
  await expect(page.getByRole('dialog', { name: 'Results' })).toContainText('1out of 40'); // it opens on its Results
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Back to IELTS' }).click();
  await expect(grid(page).getByRole('button', { name: 'Test 1 Full Test' })).toContainText('Last: L 1 · R 0');
  await expect(page.getByRole('group', { name: 'Test 1 Full Test' }).getByRole('button', { name: 'See Last Results' })).toBeVisible();
});

test('Go Straight On begins the next section at once, and the choice is remembered', async ({ page }) => {
  await page.goto('/#ielts');
  await grid(page).getByRole('button', { name: 'Test 2 Full Test' }).click();
  const setup = page.getByRole('group', { name: 'Test 2 Full Test' });
  await setup.getByRole('group', { name: 'Between Sections' }).getByRole('button', { name: 'Go Straight On' }).click();
  await setup.getByRole('button', { name: 'Start Full Test' }).click();
  await submit(page);
  await expect(page.getByRole('timer')).toBeVisible(); // Reading, on its clock
  await expect(page.getByRole('heading', { name: 'Listening is done' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Back to IELTS/ }).click();
  await expect(page.locator('.continue')).toContainText('Whole test');
  await page.getByRole('button', { name: 'Continue Where You Left Off' }).click(); // the section opens inside its Full Test
  await expect(page).toHaveURL(/#ielts=full:/);
  await page.goto('/#ielts');
  await grid(page).getByRole('button', { name: 'Test 3 Full Test' }).click();
  await expect(
    page
      .getByRole('group', { name: 'Test 3 Full Test' })
      .getByRole('group', { name: 'Between Sections' })
      .getByRole('button', { name: 'Go Straight On' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

/** The Codex audit's F1 (2026-11-22): a failed Writing save was hidden by the results screen, and a reload lost the unsaved words. */
const breakStorage = (page: Page) =>
  page.evaluate(() => {
    (window as any).__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      throw new Error('Disk is full');
    };
  });
const fixStorage = (page: Page) =>
  page.evaluate(() => {
    IDBObjectStore.prototype.put = (window as any).__put;
  });
async function toWriting(page: Page) {
  await page.goto('/#ielts');
  await grid(page).getByRole('button', { name: 'Test 1 Full Test' }).click();
  await page.getByRole('group', { name: 'Test 1 Full Test' }).getByRole('button', { name: 'Start Full Test' }).click();
  await submit(page);
  await page.getByRole('button', { name: 'Start Reading' }).click();
  await submit(page);
  await page.getByRole('button', { name: 'Start Writing' }).click();
  const essay = page.getByRole('textbox').first();
  await essay.fill('Saved essay prefix.');
  await expect(page.locator('.ielts-writing .save')).toHaveText('Saved on this device');
  return essay;
}
const finishWriting = async (page: Page) => {
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('dialog', { name: 'Finish Writing' }).getByRole('button', { name: 'Confirm Finish' }).click();
};

test('a failed essay save is still shown at the results, Retry Save works, leaving asks first, and nothing is lost on reload', async ({
  page,
}) => {
  const essay = await toWriting(page);
  await breakStorage(page);
  await essay.fill('Saved essay prefix. Additional unsaved words.');
  await expect(page.getByRole('alert')).toContainText('Your latest changes have not been saved'); // Writing's own warning
  await finishWriting(page);
  const alert = page.getByRole('alert').filter({ hasText: 'Your latest IELTS answers have not been saved.' });
  await expect(page.getByRole('heading', { name: 'Full Test Results' })).toBeVisible();
  await expect(alert).toBeVisible();
  await expect(page.locator('.focus-title .badge')).toHaveText('Not Saved Yet');
  await expect(page.getByRole('region', { name: 'Full Test Results' })).toContainText('Task 1 · 6 words'); // the newest text, kept in memory
  await page.getByRole('button', { name: 'Back to IELTS' }).click(); // Exit asks first
  const leave = page.getByRole('dialog', { name: 'Leave This Full Test' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Keep Waiting' }).click();
  await page.goBack(); // so does the browser's Back button
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Keep Waiting' }).click();
  await fixStorage(page);
  await alert.getByRole('button', { name: 'Retry Save' }).click();
  await expect(alert).toHaveCount(0);
  await expect(page.locator('.focus-title .badge')).toHaveText('Finished');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Full Test Results' })).toContainText('Task 1 · 6 words'); // nothing lost
  await page.getByRole('button', { name: 'Back to IELTS' }).click(); // saved: no question
  await expect(grid(page)).toBeVisible();
});

test('a failed final save (the text was saved, finishing was not) shows the same warning and recovers', async ({ page }) => {
  await toWriting(page);
  await breakStorage(page);
  await finishWriting(page);
  const alert = page.getByRole('alert').filter({ hasText: 'Your latest IELTS answers have not been saved.' });
  await expect(alert).toBeVisible();
  await expect(page.locator('.focus-title .badge')).toHaveText('Not Saved Yet');
  await fixStorage(page);
  await alert.getByRole('button', { name: 'Retry Save' }).click();
  await expect(alert).toHaveCount(0); // the box goes as soon as the retry starts saving, not when the write is done,
  await expect(page.locator('.focus-title .badge')).toHaveText('Finished'); // so wait for the page to say it is saved before reloading
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Full Test Results' })).toBeVisible(); // the finished Writing was saved
});

test('when the clock ends Writing while saving fails, the results warn and offer Retry Save', async ({ page }) => {
  await page.clock.install();
  const essay = await toWriting(page);
  await breakStorage(page);
  await essay.fill('Saved essay prefix. Words typed when the disk failed.');
  await page.clock.fastForward('01:01:00');
  await expect(page.getByRole('heading', { name: 'Full Test Results' })).toBeVisible();
  const alert = page.getByRole('alert').filter({ hasText: 'Your latest IELTS answers have not been saved.' });
  await expect(alert).toBeVisible();
  await fixStorage(page);
  await alert.getByRole('button', { name: 'Retry Save' }).click();
  await expect(alert).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Full Test Results' })).toContainText('Task 1 · 9 words');
});

test('a failed save when Listening ends is shown between sections, and Retry Save recovers', async ({ page }) => {
  await page.goto('/#ielts');
  await grid(page).getByRole('button', { name: 'Test 1 Full Test' }).click();
  await page.getByRole('group', { name: 'Test 1 Full Test' }).getByRole('button', { name: 'Start Full Test' }).click();
  await page.getByRole('textbox', { name: 'Question 1', exact: true }).fill(variants(key[1][0])[0]);
  await expect(page.locator('.ielts-listening .save, .ielts-reading .save').first()).toHaveText('Saved on this device');
  await breakStorage(page);
  await submit(page);
  await expect(page.getByRole('heading', { name: 'Listening is done' })).toBeVisible();
  const alert = page.getByRole('alert').filter({ hasText: 'Your latest IELTS answers have not been saved.' });
  await expect(alert).toBeVisible();
  await page.getByRole('button', { name: 'Back to IELTS' }).click();
  await expect(page.getByRole('dialog', { name: 'Leave This Full Test' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Leave This Full Test' }).getByRole('button', { name: 'Keep Waiting' }).click();
  await fixStorage(page);
  await alert.getByRole('button', { name: 'Retry Save' }).click();
  await expect(alert).toHaveCount(0); // the box goes as soon as the retry starts saving, not when the write is done,
  await expect.poll(() => storedStatuses(page), { message: 'the finished Listening reaches the database' }).toContain('submitted'); // this screen shows no saved note, so wait for the write itself: a reload before it lands loses it (T4 of the audit of 2026-11-24)
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Listening is done' })).toBeVisible(); // the finished Listening was saved
});
