import { test, expect, type Page } from '@playwright/test';
import { beginFullTest, original } from './helpers';
test('full test saves essay, locks sections, and reveals results only at the end', async ({ page }) => {
  await beginFullTest(page);
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your Essay', exact: true }).fill('My reasoned position is preserved after refresh.');
  await expect(page.getByRole('status').filter({ hasText: 'Full tests saved' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Your Essay', exact: true })).toHaveValue(
    'My reasoned position is preserved after refresh.',
  );
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm Finish', exact: true }).click();
  for (let section = 0; section < 4; section++) {
    await expect(page.getByRole('heading', { name: 'Correct Answer', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Start Next Section', exact: true }).click();
    await page.getByRole('radio').first().check();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm Finish', exact: true }).click();
  }
  await expect(page.getByText('Test Complete', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Your Essay', exact: true })).toHaveAttribute('readonly');
  await page.reload();
  await expect(page.getByText('Test Complete', { exact: true })).toBeVisible();
});
/** The fake clock normally keeps running in real time, so a slow reload changes the reading. Freezing it makes only the fast-forwards move time. */
async function freezeClock(page: Page) {
  await page.clock.pauseAt(new Date(Date.now() + 1000));
}

test('a timed section keeps its deadline across a reload and expires on time', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await freezeClock(page);
  await (await original(page)).getByRole('button', { name: 'Timed', exact: true }).click();
  await (await original(page)).getByRole('button', { name: 'Start Timed Section' }).click();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click(); // the first Quantitative section: 21 minutes
  await page.getByRole('radio').first().check();
  await expect(page.getByRole('status').filter({ hasText: 'Full tests saved' })).toBeVisible();
  await page.clock.fastForward('20:30');
  await page.reload();
  await expect(page.getByRole('timer')).toContainText('00:30');
  await page.clock.fastForward('00:31');
  await expect(page.getByText('Timed Section Complete', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio').first()).toBeDisabled();
});
test('a timed full test keeps its deadline across a reload and locks the section when time runs out', async ({ page }) => {
  await page.clock.install();
  await beginFullTest(page);
  await freezeClock(page);
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your Essay', exact: true }).fill('A draft that must survive.');
  await expect(page.getByRole('status').filter({ hasText: 'Full tests saved' })).toBeVisible();
  await page.clock.fastForward('29:30');
  await page.reload();
  await expect(page.getByRole('timer')).toContainText('00:30');
  await page.clock.fastForward('00:31');
  await expect(page.getByText('Time expired. This section is now locked.')).toBeVisible();
});
