import { test, expect } from '@playwright/test';
import { beginFullTest, chooseSource, original } from './helpers';

/** GRE full tests begin on the GRE page's Tests board (Practice: Full Test); the Full Tests page was removed (2026-11-22). Saved tests are in My Sessions. */

test('the board’s Full Test offers the GregMat tests timed or untimed, adaptive or your own choice, with Practice Tools and the timing it follows', async ({
  page,
}) => {
  await page.goto('/');
  await chooseSource(page, 'GregMat Practice Tests');
  const board = page.locator('.original');
  await expect(board.getByRole('group', { name: 'Practice test' }).getByRole('button')).toHaveCount(5); // the three GregMat tests, then the Official Guide's two
  await board.getByRole('group', { name: 'Practice', exact: true }).getByRole('button', { name: 'Full Test' }).click();
  await expect(board.getByRole('group', { name: 'How' }).getByRole('button', { name: 'Timed', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(board.getByRole('group', { name: 'Second Sections' }).getByRole('button', { name: 'Adaptive' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(board.getByRole('group', { name: 'Practice Tools' }).getByRole('button', { name: 'Off' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(board.locator('.start-bar')).toContainText('118 min · Writing and 54 questions · adaptive');
  await expect(board.getByRole('link', { name: /ETS timing preset/ })).toBeVisible();
  await board.getByRole('group', { name: 'Time' }).getByRole('button', { name: '1.5×' }).click();
  await expect(board.locator('.start-bar')).toContainText('177 min');
  await board.getByRole('group', { name: 'How' }).getByRole('button', { name: 'Untimed', exact: true }).click();
  await expect(board.locator('.start-bar')).toContainText('Untimed · Writing and 54 questions');
  await expect(board.getByRole('group', { name: 'Time' })).toHaveCount(0);
  await board.getByRole('group', { name: 'Second Sections' }).getByRole('button', { name: 'I Choose' }).click();
  await expect(board.getByRole('group', { name: 'Second Quantitative Difficulty' })).toBeVisible();
});

test('an untimed full test has no clock; leaving it, the GRE page offers to continue it, and My Sessions lists it', async ({ page }) => {
  await beginFullTest(page, 'Practice Test 1', { how: 'Untimed' });
  await expect(page.getByRole('heading', { name: 'Start the Full Test?' })).toBeVisible();
  await page.getByRole('button', { name: 'Start Test', exact: true }).click();
  await expect(page.getByText('Untimed Full Test · 1 of 5')).toBeVisible();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Your Essay', exact: true }).fill('Take as long as needed.');
  await expect(page.getByText(/Saved automatically/)).toHaveCount(0); // no note under the essay box (removed 2026-11-22)
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm Finish', exact: true }).click();
  await expect(page.getByText('There is no clock for this test.')).toBeVisible();
  await page.getByRole('button', { name: 'Start Next Section', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await expect(page.getByText('Untimed Full Test · 2 of 5')).toBeVisible();
  await page.getByRole('button', { name: '← GRE' }).click();
  await expect(page.getByRole('heading', { name: 'GRE', exact: true })).toBeVisible();
  await expect(page.locator('.continue')).toContainText('Full Test');
  await page.getByRole('button', { name: 'Continue Where You Left Off' }).click();
  await expect(page.getByText('Untimed Full Test · 2 of 5')).toBeVisible();
  await page.getByRole('button', { name: '← GRE' }).click();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.getByText(/Full Test · Stage 2 of 5 · untimed/)).toBeVisible();
});

test('an untimed test never runs out of time', async ({ page }) => {
  await page.clock.install();
  await beginFullTest(page, 'Practice Test 1', { how: 'Untimed' });
  await page.getByRole('button', { name: 'Start Test', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your Essay', exact: true }).fill('Still writing, hours later.');
  await page.clock.fastForward('05:00:00');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Your Essay', exact: true })).toBeEditable();
  await expect(page.getByRole('textbox', { name: 'Your Essay', exact: true })).toHaveValue('Still writing, hours later.');
  await expect(page.getByText(/Time expired/)).toHaveCount(0);
});

test('a timed section is confirmed on the board: Cancel Start stays there, Start Clock runs it', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Timed', exact: true }).click();
  await (await original(page)).getByRole('button', { name: 'Start Timed Section' }).click();
  await expect(page.getByRole('heading', { name: 'Ready to Start the Clock?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel Start' }).click();
  await expect(page.locator('.original')).toBeVisible();
  await (await original(page)).getByRole('button', { name: 'Start Timed Section' }).click();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await expect(page.getByText(/^Timed Section · 1 of 1/)).toBeVisible();
  await expect(page.getByRole('timer')).toBeVisible();
});

test('the old Full Tests address opens the GRE page’s board with Full Test chosen', async ({ page }) => {
  await page.goto('/#exams');
  await expect(page.getByRole('heading', { name: 'GRE', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Begin Full Test' })).toBeVisible();
});
