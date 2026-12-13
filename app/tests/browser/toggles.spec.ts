import { test, expect } from '@playwright/test';
import { original } from './helpers';

test('filters and settings are in-app toggles, not pop-up menus', async ({ page }) => {
  for (const hash of ['#progress']) {
    await page.goto('/' + hash);
    await expect(page.locator('select')).toHaveCount(0);
  }
  await page.goto('/#progress');
  const subject = page.getByRole('group', { name: 'Subject' });
  await subject.getByRole('button', { name: 'Verbal' }).click();
  await expect(subject.getByRole('button', { name: 'Verbal' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Period' }).getByRole('button', { name: 'Last 7 Days' })).toBeVisible();
});

test('the sidebar has one page per exam (GRE, IELTS), then the shared My Sessions, Progress (both exams) and Settings', async ({
  page,
}) => {
  await page.goto('/');
  const names = await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('button')
    .evaluateAll(b => b.map(x => x.getAttribute('aria-label')));
  expect(names).toEqual(['GRE', 'IELTS', 'My Sessions', 'Progress', 'Settings']);
});

test('untimed Quant practice has a calculator and Verbal practice does not', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: 'Calculator' }).click();
  await page.keyboard.type('6*7');
  await page.keyboard.press('Enter');
  await expect(page.locator('.calc-value')).toHaveText('42.');
  await page.getByRole('button', { name: 'Back to GRE' }).click();
  await (await original(page)).getByRole('button', { name: /^Verbal, First Section/ }).click();
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await expect(page.getByRole('button', { name: 'Calculator' })).toHaveCount(0);
});

test('the Practice library can start a route timed, after confirming the clock', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Timed', exact: true }).click();
  await (await original(page)).getByRole('button', { name: '1.5×', exact: true }).click();
  await expect(page.getByText(/31\.5 minutes/)).toBeVisible();
  await (await original(page)).getByRole('button', { name: 'Start Timed Section' }).click();
  await expect(page.getByRole('heading', { name: 'Ready to Start the Clock?' })).toBeVisible();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await expect(page.getByRole('timer')).toContainText('31:30');
  await expect(page.getByText('Quantitative · First Section', { exact: true }).first()).toBeVisible();
});

test('canceling the clock confirmation starts nothing', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Timed', exact: true }).click();
  await (await original(page)).getByRole('button', { name: 'Start Timed Section' }).click();
  await page.getByRole('button', { name: 'Cancel Start' }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await expect((await original(page)).getByRole('button', { name: 'Start Timed Section' })).toBeVisible(); // still on the board
});
