import { test, expect } from '@playwright/test';
import { original } from './helpers';

/** Two tabs of one browser open the same unfinished practice section. Returns both, showing question 1. */
async function twoTabs(context: import('@playwright/test').BrowserContext) {
  const one = await context.newPage();
  await one.goto('/');
  await (await original(one)).getByRole('button', { name: 'Start Practice' }).click();
  await expect(one.getByText('Question 1 of 12')).toBeVisible();
  const two = await context.newPage();
  await two.goto(one.url());
  await expect(two.getByText('Question 1 of 12')).toBeVisible();
  return { one, two };
}

test('a practice tab that is out of date cannot erase an answer saved in another tab', async ({ context }) => {
  const { one, two } = await twoTabs(context);
  await one.getByRole('radio').first().check();
  await expect(one.getByText('Saved on this device', { exact: true })).toBeVisible();
  await two.getByRole('button', { name: /^Next/ }).click();
  await expect(two.getByRole('alert')).toContainText('changed in another tab');
  await expect(two.getByRole('alert')).not.toContainText('Keep this tab open');
  await one.reload();
  await expect(one.getByRole('radio').first()).toBeChecked();
});

test('a practice tab that is out of date cannot bring back a session deleted in another tab', async ({ context }) => {
  const { one, two } = await twoTabs(context);
  await one.getByRole('radio').first().check();
  await expect(one.getByText('Saved on this device', { exact: true })).toBeVisible();
  await two.reload();
  await expect(two.getByRole('radio').first()).toBeChecked();
  await one.getByRole('button', { name: 'Back to GRE' }).click();
  await one.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await one.getByRole('button', { name: 'Select Sessions' }).click();
  await one.getByRole('checkbox', { name: /^Select Practice Test 1/ }).check();
  await one
    .getByRole('group', { name: 'Delete sessions' })
    .getByRole('button', { name: /^Delete/ })
    .click();
  await one.getByRole('dialog', { name: 'Delete sessions' }).getByRole('button', { name: 'Delete 1 session' }).click();
  await expect(one.locator('.session-row')).toHaveCount(0);
  await two.getByRole('button', { name: /^Next/ }).click();
  await expect(two.getByRole('alert')).toContainText('changed in another tab');
  await one.reload();
  await one.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(one.locator('.session-row')).toHaveCount(0);
});

test('Undo brings back the answer as it was when deleted, even if another tab saved a newer one meanwhile', async ({ context }) => {
  const { one, two } = await twoTabs(context);
  await one.getByRole('radio').first().check();
  await expect(one.getByText('Saved on this device', { exact: true })).toBeVisible();
  await one.getByRole('button', { name: 'Back to GRE' }).click();
  await one.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await one.getByRole('button', { name: 'Select Sessions' }).click();
  await one.getByRole('checkbox', { name: /^Select Practice Test 1/ }).check();
  await one
    .getByRole('group', { name: 'Delete sessions' })
    .getByRole('button', { name: /^Delete/ })
    .click();
  await expect(one.getByRole('dialog', { name: 'Delete sessions' })).toBeVisible();
  await two.reload();
  await two.getByRole('radio').nth(1).check();
  await expect(two.getByText('Saved on this device', { exact: true })).toBeVisible();
  await one.getByRole('dialog', { name: 'Delete sessions' }).getByRole('button', { name: 'Delete 1 session' }).click();
  await expect(one.locator('.session-row')).toHaveCount(0);
  await one.getByRole('button', { name: 'Undo' }).click();
  await expect(one.locator('.session-row')).toHaveCount(1); // the session is back before the page is reloaded
  await one.reload();
  await one.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await one.locator('.session-row').getByRole('button').first().click();
  await expect(one.getByRole('radio').nth(1)).toBeChecked();
  await expect(one.getByRole('radio').first()).not.toBeChecked();
});
