import { test, expect, type Page } from '@playwright/test';
test.skip(
  ({ browserName }) => browserName === 'firefox',
  'Firefox cannot be granted the microphone (Playwright) or emulate a phone, so this file runs in Chromium only (audit T6, 2026-12-12).',
);

/**
 * Transcribe Answer (2026-11-24, the user): after a recording, a button under the replay sends it to the launcher's speech model and shows what it heard, with fillers, a word said
 * twice, long pauses and unsure words marked; a click on a word plays from there; it is kept with the recording. Here the model's answer is a stand-in (a flawed answer);
 * the last test asks the real model (`GRE_SPEAKING_E2E=1`, a development server on this computer, the model downloaded).
 */
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

const heard = [
  { w: 'Um,', s: 0, e: 0.3, p: 0.58 },
  { w: 'I', s: 0.4, e: 0.5, p: 0.99 },
  { w: 'go', s: 0.5, e: 0.7, p: 0.99 },
  { w: 'to', s: 0.7, e: 0.8, p: 0.99 },
  { w: 'the,', s: 0.8, e: 1, p: 0.99 },
  { w: 'the', s: 1.1, e: 1.2, p: 0.99 },
  { w: 'hairdresser', s: 1.2, e: 1.9, p: 0.98 },
  { w: 'yesterday,', s: 1.9, e: 2.4, p: 0.97 },
  { w: 'er,', s: 2.5, e: 2.7, p: 0.36 },
  { w: 'enjoyed,', s: 4.5, e: 5, p: 0.33 },
];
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
const stub = (page: Page, delay = 0) =>
  page.route('**/speaking-transcribe', async route => {
    if (delay) await new Promise(r => setTimeout(r, delay));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ words: heard }) });
  });

test('Transcribe Answer shows what was heard, marks the fillers, the repeat, the pause and the unsure words', async ({ page }) => {
  await stub(page, 400);
  await recordOneAnswer(page);
  const button = page.getByRole('button', { name: 'Transcribe Answer' });
  await expect(button).toBeVisible();
  await expect(page.getByLabel('Transcript')).toHaveCount(0); // nothing is transcribed until asked
  await button.click();
  await expect(page.getByRole('button', { name: 'Listening to Your Answer' })).toBeDisabled();
  await expect(page.locator('.answer-transcript [role="status"]')).toHaveText('Listening to Your Answer…');
  const text = page.getByLabel('Transcript');
  await expect(text).toContainText('Um, I go to the, the hairdresser yesterday, er,');
  await expect(text).toContainText('[pause 1.8 s]');
  await expect(text.locator('.at-filler')).toHaveText(['Um,', 'er,']);
  await expect(text.locator('.at-repeat')).toHaveText(['the']);
  await expect(text.locator('.at-unsure')).toHaveText(['Um,', 'er,', 'enjoyed,']);
  await expect(text.locator('.at-unsure').last()).toHaveAttribute('title', 'The model was 67% unsure of this word');
  await expect(page.getByText(/^10 words, \d+ words a minute, 2 fillers, 1 long pause$/)).toBeVisible();
  await expect(page.getByText('The model writes what it heard')).toHaveCount(0); // (the user, 2026-11-24: not needed)
  const again = page.getByRole('button', { name: 'Transcribe Again' }); // the button is a round one inside the player, beside the delete button
  await expect(again).toBeVisible();
  expect(await again.evaluate(el => el.closest('.speak-player') !== null)).toBe(true);
  const [a, d] = await Promise.all([again.boundingBox(), page.getByRole('button', { name: 'Delete Recording' }).boundingBox()]);
  expect(a!.width).toBeCloseTo(d!.width, 0);
  expect(a!.height).toBeCloseTo(d!.height, 0);
  expect(a!.y).toBeCloseTo(d!.y, 0);
});

test('the word being said is underlined as the recording plays, and nothing is in a pause', async ({ page }) => {
  await stub(page);
  await recordOneAnswer(page);
  await page.getByRole('button', { name: 'Transcribe Answer' }).click();
  await expect(page.getByLabel('Transcript')).toBeVisible();
  await page.evaluate(() => {
    // the page reads the audio's clock: the test sets it and says it was moved
    const a = document.querySelector('audio') as HTMLAudioElement & { __t?: number };
    Object.defineProperty(a, 'currentTime', {
      configurable: true,
      get: () => a.__t ?? 0,
      set: v => {
        a.__t = v;
      },
    });
    (window as unknown as { seek: (t: number) => void }).seek = (t: number) => {
      a.__t = t;
      a.dispatchEvent(new Event('seeked'));
    };
  });
  const now = page.locator('.at-text .at-w.now'),
    seek = (t: number) => page.evaluate(t => (window as unknown as { seek: (t: number) => void }).seek(t), t);
  await seek(1.5);
  await expect(now).toHaveText('hairdresser');
  await seek(2.0);
  await expect(now).toHaveText('yesterday,');
  await seek(3.4); // 0.4 s after "er," ended and a long way before the next word: nobody is speaking
  await expect(now).toHaveCount(0);
  await seek(4.6);
  await expect(now).toHaveText('enjoyed,');
  await seek(0);
  await expect(now).toHaveText('Um,');
});

test('a click on a word plays the recording from there', async ({ page }) => {
  await stub(page);
  await recordOneAnswer(page);
  await page.getByRole('button', { name: 'Transcribe Answer' }).click();
  await page.evaluate(() => {
    // the page reads and sets the audio's clock: the test records what was set
    const a = document.querySelector('audio') as HTMLAudioElement & { __set?: number };
    Object.defineProperty(a, 'currentTime', {
      configurable: true,
      get: () => a.__set ?? 0,
      set: v => {
        a.__set = v;
      },
    });
    a.play = () => Promise.resolve();
  });
  await page.getByRole('button', { name: 'hairdresser', exact: true }).click();
  expect(await page.evaluate(() => (document.querySelector('audio') as HTMLAudioElement & { __set?: number }).__set)).toBe(1.2);
});

test('the transcript is kept with the recording, and a new recording of the card starts without it', async ({ page }) => {
  await stub(page);
  await recordOneAnswer(page);
  await page.getByRole('button', { name: 'Transcribe Answer' }).click();
  await expect(page.getByLabel('Transcript')).toBeVisible();
  await page.getByRole('button', { name: 'Next Question →' }).click(); // another card, and back
  await page.getByRole('button', { name: '← Previous Question' }).click();
  await expect(page.getByLabel('Transcript')).toContainText('hairdresser'); // still there, with no new request
  await page.getByRole('button', { name: 'Record Again' }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Stop Recording' }).click();
  await expect(page.getByRole('button', { name: 'Record Again' })).toBeVisible();
  await expect(page.getByLabel('Transcript')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Transcribe Answer' })).toBeVisible();
});

test('when the launcher or the model is not there, it says what to do and the recording stays', async ({ page }) => {
  await page.route('**/speaking-transcribe', route =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        error: 'The speech model is not on this Mac yet. Run tools/data/transcribe_speaking.py once to download it.',
      }),
    }),
  );
  await recordOneAnswer(page);
  await page.getByRole('button', { name: 'Transcribe Answer' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'speech model is not on this Mac' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Transcribe Answer' })).toBeEnabled(); // try again
  await page.unroute('**/speaking-transcribe');
  await page.route('**/speaking-transcribe', route => route.abort());
  await page.getByRole('button', { name: 'Transcribe Answer' }).click();
  await expect(page.getByRole('alert')).toContainText('Transcribing needs the Mac’s launcher');
  await expect(page.getByRole('button', { name: 'Record Again' })).toBeVisible();
});

test('a recording with no speech says so', async ({ page }) => {
  await page.route('**/speaking-transcribe', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"words":[]}' }),
  );
  await recordOneAnswer(page);
  await page.getByRole('button', { name: 'Transcribe Answer' }).click();
  await expect(page.getByText('No speech was heard.')).toBeVisible();
  await expect(page.getByLabel('Transcript')).toHaveCount(0);
});

test('the transcript fits at 1280, 820, 540 and 390 px, with nothing sideways', async ({ page }) => {
  await stub(page);
  await recordOneAnswer(page);
  await page.getByRole('button', { name: 'Transcribe Answer' }).click();
  await expect(page.getByLabel('Transcript')).toBeVisible();
  for (const width of [1280, 820, 540, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}`).toBe(0);
    const inside = await page.getByLabel('Transcript').evaluate(e => {
      const r = e.getBoundingClientRect();
      return r.left >= 0 && r.right <= window.innerWidth;
    });
    expect(inside, `${width}`).toBe(true);
    // the footer's Next and Previous stay where they were: the transcript scrolls with the stage, not the bar
    await expect(page.getByRole('button', { name: 'Next Question →' })).toBeInViewport();
  }
  await page.screenshot({ path: test.info().outputPath('transcript-390.png') });
});

test('against the real model the recording is heard and its figures shown', async ({ page }) => {
  test.skip(
    process.env.GRE_SPEAKING_E2E !== '1',
    'needs a development server on this computer with the speech model downloaded, and GRE_SPEAKING_E2E=1',
  );
  await recordOneAnswer(page);
  await page.getByRole('button', { name: 'Transcribe Answer' }).click();
  await expect(page.getByRole('button', { name: 'Transcribe Again' })).toBeVisible({ timeout: 60_000 }); // the fake microphone's tone has no speech: either way it is heard without an error
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.answer-transcript .hint').first()).toContainText(/No speech was heard\.|words/);
});
