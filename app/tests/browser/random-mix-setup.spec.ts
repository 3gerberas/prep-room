import { test, expect } from '@playwright/test';
import { chooseSource, randomMix } from './helpers';

test('difficulty is one thin row of buttons, with no progress bars and no repeated "Not started"', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await randomMix(page);
  const row = page.getByRole('group', { name: 'Difficulty' });
  await expect(row.getByRole('button')).toHaveCount(4);
  await expect(page.locator('.setup-card .meter, .setup-card .tile')).toHaveCount(0);
  await expect(page.locator('.setup-card').getByText('Not started')).toHaveCount(0);
  const box = (await row.boundingBox())!;
  expect(box.height, 'one row').toBeLessThanOrEqual(46);
  for (const name of ['Easy', 'Medium', 'Hard', 'Mixed Ramp'])
    await expect(row.getByRole('button', { name: new RegExp(`^${name},`) })).toContainText(/\d+/);
});

test('the notes are one short line, and More opens the rest', async ({ page }) => {
  await page.goto('/');
  await randomMix(page);
  const note = page.locator('.setup-card .note').first();
  await expect(note).toContainText('ratings are estimates');
  expect((await note.boundingBox())!.height).toBeLessThan(32);
  const more = note.getByRole('button', { name: 'More', exact: true });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(note.getByRole('button', { name: 'Less', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(note).toContainText('not an official rating');
});

test('a picker with only one choice is not shown (TOEFL Vocab has one difficulty and no topics)', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'TOEFL Vocab');
  await randomMix(page);
  await expect(page.getByRole('group', { name: 'Difficulty' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Topic' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Number of questions' })).toBeVisible();
  await expect(page.locator('.setup-card .start-bar')).toContainText('Verbal · Unrated');
});

test('a source with several choices still shows its pickers (ETS Quant Book)', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'ETS Quant Book');
  await randomMix(page);
  await expect(page.getByRole('group', { name: 'Difficulty' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Topic' })).toBeVisible();
});

test('on a computer each label sits beside its row, and on a phone above it', async ({ page }) => {
  const sideBySide = async () => {
    const label = (await page.locator('.setup-card .field-label').first().boundingBox())!,
      row = (await page.getByRole('group', { name: 'Difficulty' }).boundingBox())!;
    return row.x > label.x + label.width - 1;
  };
  const above = async () => {
    const label = (await page.locator('.setup-card .field-label').first().boundingBox())!,
      row = (await page.getByRole('group', { name: 'Difficulty' }).boundingBox())!;
    return row.y > label.y + label.height - 1;
  };
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await randomMix(page);
  await expect.poll(sideBySide, { message: 'row to the right of its label' }).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(above, { message: 'row under its label' }).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('a timed set keeps the pace note short, with More for the rest', async ({ page }) => {
  await page.goto('/');
  await randomMix(page);
  await page.getByRole('button', { name: 'Timed', exact: true }).click();
  const note = page.locator('.pace-card .note');
  await expect(note).toContainText('The clock cannot be paused');
  await expect(note).not.toContainText('real section lengths');
  await note.getByRole('button', { name: 'More', exact: true }).click();
  await expect(note).toContainText('real section lengths');
});

test('every button on the phone Random Mix is still at least 42 px, including More', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await randomMix(page);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('button')]
      .filter(b => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (r.height < 41.5 || r.width < 41.5);
      })
      .map(b => `${b.textContent!.trim()}: ${Math.round(b.getBoundingClientRect().height)}`),
  );
  expect(small).toEqual([]);
});
