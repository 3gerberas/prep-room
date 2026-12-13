import { test, expect, type Page } from '@playwright/test';
import { original, randomMix } from './helpers';

/** One started practice section and one practice set, so My sessions has two kinds of row. */
async function twoSessions(page: Page) {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('radio').first().check();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to GRE' }).click();
  await randomMix(page);
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
  await page.locator('.focus-bar > .text-button').click();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.locator('.session-row')).toHaveCount(2);
}
const bar = (page: Page) => page.getByRole('group', { name: 'Delete sessions' });
const confirm = (page: Page) => page.getByRole('dialog', { name: 'Delete sessions' });

test('Select Sessions shows a checkbox on every row, and Cancel puts everything back', async ({ page }) => {
  await twoSessions(page);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Select Sessions' }).click();
  await expect(page.getByRole('checkbox', { name: /^Select Practice Test 1/ })).toBeVisible();
  await expect(bar(page)).toContainText('Nothing selected');
  await expect(bar(page).getByRole('button', { name: /^Delete/ })).toBeDisabled(); // nothing chosen, nothing to delete
  await expect(page.getByRole('button', { name: /^Resume/ })).toHaveCount(0); // rows are for choosing now
  await page.getByRole('checkbox', { name: /^Select Practice Test 1/ }).check();
  await expect(bar(page)).toContainText('1 session selected');
  await bar(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.locator('.session-row')).toHaveCount(2);
});

test('several sessions are deleted together, after one confirmation that lists them, and stay deleted after a reload', async ({ page }) => {
  await twoSessions(page);
  await page.getByRole('button', { name: 'Select Sessions' }).click();
  await bar(page).getByLabel('Select all 2').check();
  await expect(bar(page)).toContainText('2 sessions selected');
  await bar(page).getByRole('button', { name: 'Delete 2' }).click();
  await expect(confirm(page).getByRole('heading', { name: 'Delete these 2 sessions?' })).toBeVisible();
  await expect(confirm(page)).toContainText('Practice Test 1');
  await expect(confirm(page).locator('.delete-list li')).toHaveCount(2);
  await confirm(page).getByRole('button', { name: 'Keep sessions' }).click();
  await expect(confirm(page)).toBeHidden();
  await expect(page.locator('.session-row')).toHaveCount(2);
  await expect(page.locator('.undo-note')).toHaveCount(0);

  await bar(page).getByRole('button', { name: 'Delete 2' }).click();
  await confirm(page).getByRole('button', { name: 'Delete 2 sessions' }).click();
  await expect(page.locator('.session-row')).toHaveCount(0);
  await expect(page.locator('.undo-note')).toContainText('Deleted 2 sessions');
  await expect(bar(page)).toHaveCount(0); // select mode ends by itself
  await page.reload();
  await expect(page.locator('.session-row')).toHaveCount(0);
});

test('only the chosen sessions go, the rest stay, and the library no longer lists the deleted one', async ({ page }) => {
  await twoSessions(page);
  await page.getByRole('button', { name: 'Select Sessions' }).click();
  await page.getByRole('checkbox', { name: /^Select Practice Test 1/ }).check();
  await bar(page).getByRole('button', { name: 'Delete 1' }).click();
  await expect(confirm(page).getByRole('heading', { name: 'Delete This Session?' })).toBeVisible();
  await confirm(page).getByRole('button', { name: 'Delete 1 session' }).click();
  await expect(page.locator('.session-row')).toHaveCount(1);
  await expect(page.locator('.session-row', { hasText: 'Practice Test 1' })).toHaveCount(0);
  await expect(page.locator('.undo-note')).toContainText('Deleted Practice Test 1');
  await page.reload();
  await expect(page.locator('.session-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'GRE', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recent Practice' })).toBeVisible();
  await expect(page.locator('.session-row', { hasText: 'Practice Test 1' })).toHaveCount(0);
});

test('Undo brings every deleted session back as it was, with its answer', async ({ page }) => {
  await twoSessions(page);
  await page.getByRole('button', { name: 'Select Sessions' }).click();
  await bar(page).getByLabel('Select all 2').check();
  await bar(page).getByRole('button', { name: 'Delete 2' }).click();
  await confirm(page).getByRole('button', { name: 'Delete 2 sessions' }).click();
  await expect(page.locator('.session-row')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.session-row')).toHaveCount(2);
  await expect(page.locator('.undo-note')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.session-row')).toHaveCount(2);
  await page.getByRole('button', { name: /^Resume Practice Test 1/ }).click();
  await expect(page.getByRole('radio').first()).toBeChecked();
});

test('changing the filter clears the selection, so nothing hidden can be deleted by mistake', async ({ page }) => {
  await twoSessions(page);
  await page.getByRole('button', { name: 'Select Sessions' }).click();
  await bar(page).getByLabel('Select all 2').check();
  await expect(bar(page)).toContainText('2 sessions selected');
  await page.getByRole('group', { name: 'Show sessions' }).getByRole('button', { name: 'Completed' }).click();
  await page.getByRole('group', { name: 'Show sessions' }).getByRole('button', { name: 'All', exact: true }).click();
  await expect(bar(page)).toContainText('Nothing selected');
  await expect(page.locator('.session-row')).toHaveCount(2);
});

test('selecting works from the keyboard and fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await twoSessions(page);
  await page.getByRole('button', { name: 'Select Sessions' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('checkbox', { name: /^Select Practice Test 1/ }).focus();
  await page.keyboard.press('Space');
  await expect(bar(page)).toContainText('1 session selected');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await bar(page).getByRole('button', { name: 'Delete 1' }).click();
  const box = (await confirm(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(confirm(page)).toBeHidden();
  await expect(page.locator('.session-row')).toHaveCount(2);
});

test('Undo has a fixed place: at the right end of the note, level with it, however long the message (540 px)', async ({ page }) => {
  await page.setViewportSize({ width: 540, height: 900 });
  await twoSessions(page);
  await page.getByRole('button', { name: 'Select Sessions' }).click();
  await page.getByRole('checkbox', { name: /^Select Practice Test 1/ }).check();
  await bar(page).getByRole('button', { name: 'Delete 1' }).click();
  await confirm(page).getByRole('button', { name: 'Delete 1 session' }).click();
  const place = () =>
    page.locator('.undo-note').evaluate(note => {
      const n = note.getBoundingClientRect(),
        u = note.querySelector('button')!.getBoundingClientRect(),
        text = note.querySelector('span')!.getBoundingClientRect();
      return {
        rightGap: Math.round(n.right - u.right),
        middle: Math.round((u.top + u.bottom) / 2 - (n.top + n.bottom) / 2),
        beside: u.left >= text.right,
      };
    });
  const long = await place(); // a title and its kind: the message wraps
  expect(long.beside).toBe(true);
  expect(Math.abs(long.middle)).toBeLessThanOrEqual(2);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Select Sessions' }).click();
  await bar(page).getByLabel('Select all 2').check();
  await bar(page).getByRole('button', { name: 'Delete 2' }).click();
  await confirm(page).getByRole('button', { name: 'Delete 2 sessions' }).click();
  const short = await place(); // "Deleted 2 sessions."
  expect(short.rightGap).toBe(long.rightGap);
  expect(Math.abs(short.middle)).toBeLessThanOrEqual(2);
});
