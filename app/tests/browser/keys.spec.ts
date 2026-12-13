import { test, expect } from '@playwright/test';
import { original } from './helpers';

test('arrow keys move between questions and never change a selected answer', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('radio').first().check(); // focus now sits on an answer choice
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Question 2 of 12', { exact: true })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Question 1 of 12', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio').first()).toBeChecked();
  await expect(page.getByRole('radio').nth(1)).not.toBeChecked();
  await page.keyboard.press('ArrowLeft'); // already on the first question
  await expect(page.getByText('Question 1 of 12', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio').first()).toBeChecked();
});

test('arrow keys also work in timed tests', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Timed', exact: true }).click();
  await (await original(page)).getByRole('button', { name: 'Start Timed Section' }).click();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await expect(page.getByText('Question 1 of 12', { exact: true })).toBeVisible(); // the key goes to a question that is on screen, not to the page before it mounts
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Question 2 of 12', { exact: true })).toBeVisible();
});

test('the calculator can be dragged, nudged with arrow keys, and stays where you put it', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: 'Calculator' }).click();
  const bar = page.getByRole('group', { name: /Move calculator/ });
  const start = (await bar.boundingBox())!;
  await page.mouse.move(start.x + 60, start.y + 10);
  await page.mouse.down();
  await page.mouse.move(start.x - 250, start.y + 160, { steps: 8 });
  await page.mouse.up();
  const dragged = (await bar.boundingBox())!;
  expect(dragged.x).toBeLessThan(start.x - 200);
  expect(dragged.y).toBeGreaterThan(start.y + 80);
  const panel = (await page.locator('.calculator').boundingBox())!;
  expect(panel.y + panel.height).toBeLessThanOrEqual(page.viewportSize()!.height); // never dragged out of view
  await bar.focus();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByText('Question 1 of 12', { exact: true })).toBeVisible(); // the arrow moved the panel, not the question
  expect((await bar.boundingBox())!.y).toBeCloseTo(dragged.y - 12, 0);
  await page.getByRole('button', { name: 'Close Calculator' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Calculator' }).click();
  expect((await bar.boundingBox())!.x).toBeCloseTo(dragged.x, 0);
});

test('diagrams sit in a white framed box that stands apart from the page', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  const figure = page.locator('.desk-question .figure-frame').first();
  await expect(figure).toHaveCSS('border-top-width', '2px');
  await expect(figure).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(figure).toHaveCSS('border-top-left-radius', '10px');
});
