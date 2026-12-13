import { test, expect, type Page } from '@playwright/test';
import { original, oneSection } from './helpers';
test.skip(
  ({ browserName }) => browserName === 'firefox',
  'Firefox cannot be granted the microphone (Playwright) or emulate a phone, so this file runs in Chromium only (audit T6, 2026-12-12).',
);

/**
 * The four phone-width layout defects of the audit of 2026-11-24 (`docs/audits/gre-ielts-audit-20261124.md`, V1 to V4). The page's own sideways scroll was zero for V1
 * and V2 (a clipped bar, a clipped stage), so these measure the elements' edges. Phone work is frozen: these four were approved one by one, nothing else.
 */
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});
const grid = (page: Page) => page.getByRole('group', { name: 'Tests by skill' });
const WIDTHS = [320, 375];

const startSpeaking = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/#ielts');
  await grid(page).getByRole('button', { name: 'Test 1 Speaking' }).click();
  await page.locator('.ielts-board').getByRole('button', { name: 'Start Speaking' }).click();
  await expect(page.locator('.speak-foot')).toBeVisible();
};

for (const width of WIDTHS) {
  test(`V1: Previous and Next both sit inside the window at ${width} px, and still read as Previous Question and Next Question`, async ({
    page,
  }) => {
    await startSpeaking(page, width);
    const next = page.getByRole('button', { name: 'Next Question' }),
      previous = page.getByRole('button', { name: 'Previous Question' });
    for (const button of [previous, next]) {
      const box = (await button.boundingBox())!;
      expect(box.x, 'left edge').toBeGreaterThanOrEqual(8);
      expect(box.x + box.width, 'right edge').toBeLessThanOrEqual(width - 8);
      expect(box.height).toBeGreaterThanOrEqual(42);
    }
    await next.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Question 2 of 4', { exact: true })).toBeVisible();
  });

  test(`V2: a saved recording keeps the card, the replay bar and its delete button inside the window at ${width} px`, async ({ page }) => {
    await startSpeaking(page, width);
    await page.getByRole('button', { name: 'Next Question' }).click();
    await page.getByRole('button', { name: 'Record Answer' }).click();
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: /Stop Recording/ }).click();
    const remove = page.getByRole('button', { name: 'Delete Recording' });
    await expect(remove).toBeVisible();
    const stage = await page.locator('.speak-stage').evaluate(e => ({ client: e.clientWidth, scroll: e.scrollWidth }));
    expect(stage.scroll, 'the stage scrolls sideways').toBe(stage.client);
    const box = (await remove.boundingBox())!;
    expect(box.x + box.width, 'delete button right edge').toBeLessThanOrEqual(width - 8);
    expect((await page.locator('.speak-player').boundingBox())!.x, 'replay bar left edge').toBeGreaterThanOrEqual(8);
  });

  test(`V3: the next-section suggestion keeps a readable line length at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
    const text = page.locator('.suggest p');
    await expect(text).toBeVisible();
    const t = (await text.boundingBox())!;
    expect(t.width, 'the sentence is not squeezed beside the button').toBeGreaterThanOrEqual(220);
    expect(t.height, 'and not a tall column').toBeLessThanOrEqual(100);
    expect(
      (await page.getByRole('button', { name: 'Start This Section' }).boundingBox())!.x +
        (await page.getByRole('button', { name: 'Start This Section' }).boundingBox())!.width,
    ).toBeLessThanOrEqual(width);
  });
}

test('V3: at a computer width the suggestion is still one line with its button beside it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
  const t = (await page.locator('.suggest p').boundingBox())!,
    b = (await page.getByRole('button', { name: 'Start This Section' }).boundingBox())!;
  expect(t.height).toBeLessThan(30);
  expect(b.y).toBeLessThan(t.y + t.height);
});

/** Whole GregMat sections answered right, written through the app's own modules (only the development server serves them). Plain text, because it runs in the page. */
const SEED = `(async () => {
  const { library } = await import('/src/content/library.ts'), { createAttempt } = await import('/src/engine/attempts.ts'), { writeAttempt } = await import('/src/storage/attempts.ts');
  const sections = Object.values(library.sections).filter(s => s.sourceId === 'gregmat').slice(0, 3);
  for (const [n, s] of sections.entries()) {
    const a = createAttempt(s.id, library.sources[s.sourceId].version, crypto.randomUUID()), responses = {}, when = new Date(Date.now() - n * 3 * 86400000).toISOString();
    s.positions.forEach(pos => { const q = library.questions[pos.questionId], key = library.answers[q.id]; if (key && key.choiceIds && q.choices) responses[pos.id] = { kind: 'choices', selected: key.choiceIds }; });
    await writeAttempt({ ...a, responses, status: 'submitted', submittedAt: when, updatedAt: when, createdAt: when, revision: 1 });
  }
})()`;

test('V4: opening every Show Numbers table at 320 px never widens the page, and a table too wide for its card scrolls inside it', async ({
  page,
  request,
}) => {
  const source = await request.get('/src/content/library.ts');
  test.skip(
    !(source.headers()['content-type'] ?? '').includes('javascript'),
    'The seed uses source modules, so this runs against the development server only.',
  );
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/#progress');
  await expect(page.getByRole('heading', { name: 'Progress', exact: true })).toBeVisible();
  await page.evaluate(SEED);
  await page.reload();
  await page.getByRole('button', { name: 'Performance', exact: true }).click();
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const summary of await page.locator('.chart-numbers > summary').all()) await summary.click();
  expect(await overflow(), 'sideways scroll of the page').toBe(0);
  const difficulty = page.getByRole('region', { name: 'Figures by level' });
  await expect(difficulty).toBeVisible();
  const box = await difficulty.evaluate(e => ({ client: e.clientWidth, scroll: e.scrollWidth }));
  expect(box.scroll, 'the wide table scrolls inside its box').toBeGreaterThan(box.client);
  await difficulty.focus();
  await expect(difficulty).toBeFocused();
  const tab = await page.evaluate(() => {
    const bar = document.querySelector('.tab-bar, nav[aria-label="Main"]') as HTMLElement | null;
    return bar ? Math.round(bar.getBoundingClientRect().width) : null;
  });
  if (tab !== null) expect(tab).toBeLessThanOrEqual(320);
});
