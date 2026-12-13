import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
test.skip(
  ({ browserName }) => browserName === 'firefox',
  'Firefox cannot be granted the microphone (Playwright) or emulate a phone, so this file runs in Chromium only (audit T6, 2026-12-12).',
);

/**
 * Save Recordings to This Mac (2026-11-24, the user): the Cards window sends each saved recording of the test, and a note with its question, to the launcher, which writes them to
 * the `speaking-recordings` folder. Here the launcher's answer is a stand-in so a test never writes into the real folder; the last test runs against a development server started
 * with `GRE_SPEAKING_DIR=<a scratch folder>` and the same variable in the test's environment (`GRE_SPEAKING_E2E=1`).
 */
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

const grid = (page: Page) => page.getByRole('group', { name: 'Tests by skill' });
async function recordOneAnswer(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  await grid(page).getByRole('button', { name: 'Test 1 Speaking' }).click();
  await page
    .locator('.ielts-board')
    .getByRole('group', { name: 'Test 1 Speaking' })
    .getByRole('button', { name: 'Part 1', exact: true })
    .click();
  await page.locator('.ielts-board').getByRole('button', { name: 'Start Speaking' }).click();
  await page.getByRole('button', { name: 'Record Answer' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Stop Recording' }).click();
  await expect(page.getByRole('button', { name: 'Record Again' })).toBeVisible();
}
const openCards = async (page: Page) => {
  await page.getByRole('button', { name: 'Cards', exact: true }).click();
  return page.getByRole('dialog', { name: 'Cards' });
};

test('with no recording the button says there is nothing to save; with one it sends the audio and a note with the question', async ({
  page,
}) => {
  const sent: { name: string; type: string; size: number; text: string }[] = [];
  await page.route('**/speaking-save/**', async route => {
    const request = route.request(),
      body = request.postDataBuffer() ?? Buffer.alloc(0);
    sent.push({
      name: decodeURIComponent(new URL(request.url()).pathname.split('/').pop()!),
      type: request.headers()['content-type'] ?? '',
      size: body.length,
      text: request.headers()['content-type'] === 'application/json' ? body.toString('utf8') : '',
    });
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"saved":"x"}' });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  await grid(page).getByRole('button', { name: 'Test 1 Speaking' }).click();
  await page.locator('.ielts-board').getByRole('button', { name: 'Start Speaking' }).click();
  let cards = await openCards(page);
  await cards.getByRole('button', { name: 'Save Recordings to This Mac' }).click();
  await expect(cards.getByRole('status')).toHaveText('There are no recordings of this test to save yet.');
  expect(sent).toHaveLength(0);
  await cards.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Record Answer' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Stop Recording' }).click();
  await expect(page.getByRole('button', { name: 'Record Again' })).toBeVisible();
  cards = await openCards(page);
  await cards.getByRole('button', { name: 'Save Recordings to This Mac' }).click();
  await expect(cards.getByRole('status')).toHaveText('Saved 1 recording to the speaking-recordings folder next to the app.');
  expect(sent).toHaveLength(2);
  const [audio, note] = sent;
  expect(audio.name).toMatch(/^IELTS-21-Test-1-Part-1-Question-1-Practice-\d{8}-\d{6}\.(webm|m4a)$/); // the browser's own format: WebKit records m4a
  expect(audio.size).toBeGreaterThan(500);
  expect(note.name).toBe(audio.name.replace(/\.(webm|m4a)$/, '.json'));
  const info = JSON.parse(note.text);
  expect(info).toMatchObject({
    book: 'Cambridge IELTS 21',
    test: 1,
    mode: 'Practice',
    part: 1,
    card: 'p1-1',
    label: 'Part 1, Question 1',
    audio: audio.name,
  });
  expect(info.question.length).toBeGreaterThan(10);
  expect(info.seconds).toBeGreaterThan(0.5);
});

test('when the launcher is not there, the button says what to do and keeps the recording', async ({ page }) => {
  await page.route('**/speaking-save/**', route => route.abort());
  await recordOneAnswer(page);
  const cards = await openCards(page);
  await cards.getByRole('button', { name: 'Save Recordings to This Mac' }).click();
  await expect(cards.getByRole('status')).toContainText('Saving needs the Mac’s launcher');
  await cards.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Record Again' })).toBeVisible(); // the recording is still there
});

test('the Save button fits the Cards window at 1280, 540 and 390 px', async ({ page }) => {
  await page.route('**/speaking-save/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await recordOneAnswer(page);
  for (const width of [1280, 540, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const cards = await openCards(page);
    const button = cards.getByRole('button', { name: 'Save Recordings to This Mac' });
    await expect(button).toBeVisible();
    const inside = await button.evaluate(b => {
      const r = b.getBoundingClientRect(),
        d = b.closest('dialog')!.getBoundingClientRect();
      return r.left >= d.left && r.right <= d.right && r.bottom <= d.bottom;
    });
    expect(inside).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await cards.getByRole('button', { name: 'Close' }).click();
  }
});

test('against a real launcher the recording and its note land in the folder', async ({ page }) => {
  test.skip(
    process.env.GRE_SPEAKING_E2E !== '1' || !process.env.GRE_SPEAKING_DIR,
    'needs a development server started with GRE_SPEAKING_DIR, and GRE_SPEAKING_E2E=1',
  );
  const folder = process.env.GRE_SPEAKING_DIR!; // the test's own scratch folder: start it empty
  for (const f of existsSync(folder) ? readdirSync(folder) : []) rmSync(join(folder, f));
  await recordOneAnswer(page);
  const cards = await openCards(page);
  await cards.getByRole('button', { name: 'Save Recordings to This Mac' }).click();
  await expect(cards.getByRole('status')).toContainText('Saved 1 recording');
  const files = readdirSync(folder).filter(f => f.startsWith('IELTS-21-Test-1-Part-1-Question-1-Practice-'));
  expect(files.filter(f => f.endsWith('.webm'))).toHaveLength(1);
  expect(files.filter(f => f.endsWith('.json'))).toHaveLength(1);
  const audio = files.find(f => f.endsWith('.webm'))!;
  expect(readFileSync(join(folder, audio)).length).toBeGreaterThan(500);
  expect(existsSync(join(folder, audio.replace('.webm', '.json')))).toBe(true);
  await cards.getByRole('button', { name: 'Save Recordings to This Mac' }).click(); // saving the same take again changes nothing
  await expect(cards.getByRole('status')).toContainText('Saved 1 recording');
  expect(readdirSync(folder).filter(f => f.startsWith('IELTS-21-Test-1-Part-1-Question-1-Practice-'))).toHaveLength(2);
});
