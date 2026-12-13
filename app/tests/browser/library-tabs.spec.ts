import { test, expect, type Page } from '@playwright/test';
import { oneSection } from './helpers';

/** Leave one attempt unfinished on a test's first Quantitative section, so its bar shows Start a New Attempt and Resume Practice. */
async function unfinished(page: Page, test: string) {
  const board = page.locator('.original');
  await board.getByRole('button', { name: test, exact: true }).click();
  await oneSection(page);
  await board
    .locator('.start-bar')
    .getByRole('button', { name: /^Start/ })
    .click();
  await page.getByRole('radio').first().check();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to GRE' }).click();
}

test('on a computer the Resume bar looks the same for every test: buttons on the right, beside the text, whatever the title length', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await unfinished(page, 'Practice Test 1');
  await unfinished(page, 'ETS Official Guide Practice Test 1');
  for (const width of [920, 960, 980, 1100, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of ['Practice Test 1', 'ETS Official Guide Practice Test 1']) {
      await page.locator('.original').getByRole('button', { name, exact: true }).click();
      const bar = page.locator('.original .start-bar');
      await expect(bar.getByRole('button', { name: 'Resume Practice' })).toBeVisible();
      const [text, actions, outer] = await Promise.all([
        bar.locator('> div').first().boundingBox(),
        bar.locator('.start-actions').boundingBox(),
        bar.boundingBox(),
      ]);
      expect(actions!.y, `${name} at ${width}px: buttons beside the text`).toBeLessThan(text!.y + text!.height);
      expect(outer!.x + outer!.width - (actions!.x + actions!.width), `${name} at ${width}px: buttons at the right`).toBeLessThan(24);
    }
  }
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const entries = (page: Page) => page.getByRole('group', { name: 'Question Source' }).getByRole('button');

  test('the source list names Tests once while picking a set (its tests are on the board), and every source in Random Mix', async ({
    page,
  }) => {
    await page.goto('/');
    const sheet = page.locator('.source-pick');
    await expect(sheet.locator('summary strong')).toHaveText('Tests');
    await sheet.locator('summary').click();
    await expect(entries(page)).toHaveText(['Tests', 'GregMat Quizzes', 'TOEFL Vocab', 'ETS Quant Book', 'ETS Verbal Book', 'All Sources']);
    await entries(page).filter({ hasText: 'TOEFL Vocab' }).click();
    await sheet.locator('summary').click();
    await expect(entries(page)).toHaveText(['Tests', 'GregMat Quizzes', 'TOEFL Vocab', 'ETS Quant Book', 'ETS Verbal Book', 'All Sources']); // the same from a quiz
    await entries(page)
      .filter({ hasText: /^Tests$/ })
      .click();
    await expect(page.locator('.original').getByRole('group', { name: 'Practice test' }).getByRole('button')).toHaveCount(5);
    await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Random Mix', exact: true }).click();
    await sheet.locator('summary').click();
    await expect(entries(page)).toHaveText([
      'GregMat Practice Tests',
      'ETS Official Guide Test 1',
      'ETS Official Guide Test 2',
      'GregMat Quizzes',
      'TOEFL Vocab',
      'ETS Quant Book',
      'ETS Verbal Book',
      'All Sources',
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
});

test('Pick a Set / Random Mix stays in one place, at the end of the Tests and Quizzes row, whatever the source shows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const kinds = page.getByRole('group', { name: 'Kind of source' }),
    mode = page.getByRole('group', { name: 'Mode' });
  await expect(page.locator('.kind-row').getByRole('group', { name: 'Mode' })).toBeVisible();
  const at = async () => {
    const b = (await mode.boundingBox())!;
    return [Math.round(b.x), Math.round(b.y)];
  };
  const first = await at();
  await kinds.getByRole('button', { name: 'Quizzes' }).click();
  expect(await at()).toEqual(first);
  await mode.getByRole('button', { name: 'Random Mix' }).click();
  expect(await at()).toEqual(first);
  await kinds.getByRole('button', { name: 'Tests' }).click();
  expect(await at()).toEqual(first);
});

test('the area tabs are one height at every width: names alone when narrow, the counts when wider, the answered count only at full size; All Sources keeps the page still', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const kinds = page.getByRole('group', { name: 'Kind of source' });
  await kinds.getByRole('button', { name: 'Quizzes' }).click();
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Random Mix' }).click();
  const below = () =>
    page.evaluate(
      () =>
        document.querySelector('.lib-main')!.getBoundingClientRect().top - document.querySelector('.lib-body')!.getBoundingClientRect().top,
    );
  const mode = page.getByRole('group', { name: 'Mode' }),
    at = async () => {
      const b = (await mode.boundingBox())!;
      return [Math.round(b.x), Math.round(b.y), Math.round(b.width)];
    };
  const before = await below(),
    switchAt = await at();
  await kinds.getByRole('button', { name: 'All Sources' }).click();
  await expect(page.locator('.source-note')).toBeVisible();
  expect(await below()).toBe(before); // the note holds the source row's place, and the dimmed switch keeps its own
  expect(await at()).toEqual(switchAt);
  await expect(mode.getByRole('button', { name: 'Pick a Set' })).toBeDisabled();
  await page
    .getByRole('group', { name: 'Practice area' })
    .getByRole('button', { name: /^Writing/ })
    .click();
  for (const half of ['Pick a Set', 'Random Mix'])
    await expect(mode.getByRole('button', { name: half })).toHaveAttribute('aria-pressed', 'false'); // Writing: neither half chosen
  await expect(mode).toHaveAttribute('title', 'Writing has its own prompts');
  await page
    .getByRole('group', { name: 'Practice area' })
    .getByRole('button', { name: /^Quantitative/ })
    .click();
  await page.evaluate(() =>
    document.querySelectorAll('.area-tabs span').forEach(s => s.insertAdjacentHTML('beforeend', '<em> · 66 answered</em>')),
  ); // as after a submitted set
  const tabs = page.locator('.area-tabs button'),
    shown = (sel: string) => page.locator(`.area-tabs ${sel}`).first().isVisible();
  for (const [w, counts, answered] of [
    [1280, true, true],
    [1000, true, false],
    [540, false, false],
  ] as const) {
    await page.setViewportSize({ width: w, height: 900 });
    expect([w, await shown('span'), await shown('em')]).toEqual([w, counts, answered]);
    expect(new Set(await tabs.evaluateAll(bs => bs.map(b => Math.round(b.getBoundingClientRect().height))))).toEqual(new Set([48]));
  }
});

test('on a phone Pick a Set / Random Mix is as wide as the Source button above it, in two equal halves', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const [source, mode, a, b] = await Promise.all([
    page.locator('.source-pick').boundingBox(),
    page.getByRole('group', { name: 'Mode' }).boundingBox(),
    page.getByRole('button', { name: 'Pick a Set' }).boundingBox(),
    page.getByRole('button', { name: 'Random Mix' }).boundingBox(),
  ]);
  expect(Math.abs(mode!.x - source!.x)).toBeLessThan(1);
  expect(Math.abs(mode!.width - source!.width)).toBeLessThan(1); // the same width as the Source button
  expect(Math.abs(a!.width - b!.width)).toBeLessThan(1); // symmetrical
  expect(Math.abs(a!.x - mode!.x - (mode!.x + mode!.width - (b!.x + b!.width)))).toBeLessThan(1); // the same margin either side
});
