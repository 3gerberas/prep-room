import { test, expect, type Page } from '@playwright/test';
import { randomMix, oneSection } from './helpers';
async function start(page: Page) {
  await page.goto('/');
  await page.locator('.original').waitFor();
  await oneSection(page);
  await page.locator('.original').getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Calculator', exact: false }).click();
}

test('Enter activates the focused Close Calculator button', async ({ page }) => {
  await start(page);
  await page.keyboard.type('2+3');
  await page.getByRole('button', { name: 'Close Calculator', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Quantitative calculator', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Calculator', exact: false }).click();
  await expect(page.locator('.calc-value')).toHaveText('3.');
  await page.getByRole('button', { name: 'Calculator', exact: false }).first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Quantitative calculator', exact: true })).toHaveCount(0);
  await page.keyboard.press('1');
  await expect(page.locator('.desk-question').getByRole('radio').first()).toBeChecked();
});

test('calculator error feedback stays inside the viewport after dragging to the bottom', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await start(page);
  const bar = page.getByRole('group', { name: /Move calculator/ });
  const b = (await bar.boundingBox())!;
  await page.mouse.move(b.x + 60, b.y + 12);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, 710, { steps: 8 });
  await page.mouse.up();
  const before = (await page.locator('.calculator').boundingBox())!;
  expect(before.y + before.height).toBeLessThanOrEqual(720);
  const screen = page.locator('.calc-value');
  await page.keyboard.type('1/0');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Cannot divide by zero.');
  await expect(screen).toHaveText('ERROR');
  await expect
    .poll(async () => {
      const b = (await page.locator('.calculator').boundingBox())!;
      return b.y + b.height;
    })
    .toBeLessThanOrEqual(720);
  await expect(page.locator('.calculator:focus-within')).toHaveCount(1);
  const after = (await page.locator('.calculator').boundingBox())!;
  await test
    .info()
    .attach('bounds', { body: JSON.stringify({ before, after, viewport: page.viewportSize() }), contentType: 'application/json' });
  expect(after.y + after.height).toBeLessThanOrEqual(720);
  await page.keyboard.press('Delete');
  await page.keyboard.type('2+3');
  await page.keyboard.press('Enter');
  await expect(screen).toHaveText('5.');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect
    .poll(async () => {
      const b = (await page.locator('.calculator').boundingBox())!;
      return b.y + b.height;
    })
    .toBeLessThanOrEqual(720);
});

test('resume from the library leaves answer shortcuts active until the calculator is focused again', async ({ page }) => {
  await page.goto('/');
  await randomMix(page);
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Calculator', exact: false }).click();
  await page.keyboard.type('2+3');
  await page.getByRole('button', { name: '← GRE', exact: true }).click();
  await page.getByRole('button', { name: 'Continue Where You Left Off', exact: true }).click();
  await expect(page.locator('.calculator:not(.active)')).toBeVisible();
  if (await page.locator('.desk-question .numeric input').count()) {
    const field = page.locator('.desk-question .numeric input').first();
    await field.focus();
    await field.pressSequentially('1');
    await expect(field).toHaveValue('1');
  } else {
    await page.keyboard.press('1');
    await expect(page.locator('.desk-question input:checked')).toHaveCount(1);
  }
  await expect(page.locator('.calc-value')).toHaveText('3.');
});

test('C1: the move handle moves 12 px with an arrow and 48 px with Shift, and leaves Command, Control and Alt arrows to the browser', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await start(page);
  // The recorder listens last (the window, bubbling), so it sees what the app did; then it cancels the key itself, because in WebKit Command and Control+Left are the browser's Back and would leave the screen.
  await page.evaluate(() => {
    const w = window as unknown as { __prevented: boolean[] };
    w.__prevented = [];
    window.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft' && (e.metaKey || e.ctrlKey || e.altKey)) {
        w.__prevented.push(e.defaultPrevented);
        e.preventDefault();
      }
    });
  });
  const left = async () => (await page.locator('.calculator').boundingBox())!.x;
  await page.getByRole('group', { name: /Move calculator/ }).focus();
  const x0 = await left();
  for (const mod of ['Meta', 'Control', 'Alt']) await page.keyboard.press(`${mod}+ArrowLeft`);
  expect(await left(), 'modified arrows').toBe(x0);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __prevented: boolean[] }).__prevented))
    .toEqual([false, false, false]); // wait for the third key to be recorded
  await page.keyboard.press('ArrowLeft');
  expect(await left()).toBe(x0 - 12);
  await page.keyboard.press('Shift+ArrowLeft');
  expect(await left()).toBe(x0 - 60);
});
