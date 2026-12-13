import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
test.skip(
  ({ browserName }) => browserName === 'firefox',
  'Firefox cannot be granted the microphone (Playwright) or emulate a phone, so this file runs in Chromium only (audit T6, 2026-12-12).',
);

/**
 * Two WebKit problems found by the audit of 2026-11-24 (`docs/audits/gre-ielts-audit-20261124.md`, A1 and A2), pinned here in Chromium by making Chromium behave
 * the way WebKit did: it guessed an Ogg file's length from its size, and it refused to play an examiner's clip that began seconds after the click.
 */
const tone = readFileSync(new URL('./fixtures/tone-2s.mp3', import.meta.url));
const grid = (page: Page) => page.getByRole('group', { name: 'Tests by skill' });
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

test("A1: the Listening player shows the part's real length even when the browser reports another (WebKit said 13:39 for 8:28)", async ({
  page,
}) => {
  await page.route('**/ielts-audio/**', route =>
    route.fulfill({ status: 200, body: tone, contentType: 'audio/mpeg', headers: { 'accept-ranges': 'bytes' } }),
  );
  await page.addInitScript(() => Object.defineProperty(HTMLMediaElement.prototype, 'duration', { configurable: true, get: () => 819.26 }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Book' }).getByRole('button', { name: 'IELTS 20' }).click();
  await grid(page).getByRole('button', { name: 'Test 4 Listening' }).click();
  await page.getByRole('group', { name: 'Test 4 Listening' }).getByRole('button', { name: 'Part 2', exact: true }).click();
  await page
    .locator('.ielts-board')
    .getByRole('button', { name: /^Start/ })
    .click();
  await expect(page.locator('.speak-time')).toHaveText('0:00 / 8:28');
  await expect(page.getByRole('slider', { name: 'Position in Recording' })).toHaveAttribute('max', '508.5');
});

/** A fake of what WebKit did: a clip may play only on an element that a click already started. Records every play on the page. */
async function refuseUnlessUnlocked(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __plays: { src: string; ok: boolean }[] };
    w.__plays = [];
    let inClick = false; // true only while a click is being handled: the browser's own activation lasts several seconds, longer than the countdown
    window.addEventListener(
      'click',
      () => {
        inClick = true;
        setTimeout(() => {
          inClick = false;
        });
      },
      true,
    );
    const unlocked = new WeakSet<HTMLMediaElement>(),
      real = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      const src = this.src.slice(0, 15),
        fromClick = inClick;
      if (fromClick) unlocked.add(this);
      if (!unlocked.has(this)) {
        w.__plays.push({ src, ok: false });
        return Promise.reject(new DOMException('not allowed', 'NotAllowedError'));
      }
      w.__plays.push({ src, ok: true });
      return real.call(this);
    };
    const voices = [{ name: 'Test Voice', lang: 'en-GB', voiceURI: 'test-gb', default: true, localService: true }];
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => voices,
        speak() {
          /* never ends: the text stays on screen */
        },
        cancel() {},
        addEventListener() {},
        removeEventListener() {},
      },
    });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = function (
      this: { text: string },
      text: string,
    ) {
      this.text = text;
    };
  });
}
const startTimed = async (page: Page) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  await grid(page).getByRole('button', { name: 'Test 1 Speaking' }).click();
  const board = page.locator('.ielts-board');
  await board.getByRole('group', { name: 'Test 1 Speaking' }).getByRole('button', { name: 'Part 1', exact: true }).click();
  await board.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Timed Test' }).click();
  await board.getByRole('button', { name: 'Start Timed Test' }).click();
};

test("A2: Start Timed Test unlocks the examiner's audio, so the clip that begins after the countdown plays on the same element", async ({
  page,
}) => {
  await page.route('**/speaking-audio/**', route => route.fulfill({ status: 200, body: tone, contentType: 'audio/mpeg' }));
  await refuseUnlessUnlocked(page);
  await startTimed(page);
  await expect(page.locator('.timed-status')).toHaveText('Listening to the examiner', { timeout: 15_000 });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __plays: { src: string; ok: boolean }[] }).__plays.length))
    .toBeGreaterThanOrEqual(2);
  const plays = await page.evaluate(() => (window as unknown as { __plays: { src: string; ok: boolean }[] }).__plays);
  expect(
    plays.every(p => p.ok),
    JSON.stringify(plays),
  ).toBe(true);
  expect(plays[0].src.startsWith('data:audio/wav')).toBe(true); // the silent moment played on the click
  expect(plays[1].src.startsWith('blob:')).toBe(true); // then the clip
});

test("A2: when the examiner's clip cannot play, the screen says so and shows the question instead of moving on silently", async ({
  page,
}) => {
  await page.route('**/speaking-audio/**', route => route.fulfill({ status: 200, body: tone, contentType: 'audio/mpeg' }));
  await page.addInitScript(() => {
    const real = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      return this.src.startsWith('blob:') ? Promise.reject(new DOMException('not allowed', 'NotAllowedError')) : real.call(this);
    };
    const voices = [{ name: 'Test Voice', lang: 'en-GB', voiceURI: 'test-gb', default: true, localService: true }];
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => voices,
        speak() {
          /* never ends */
        },
        cancel() {},
        addEventListener() {},
        removeEventListener() {},
      },
    });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = function (
      this: { text: string },
      text: string,
    ) {
      this.text = text;
    };
  });
  await startTimed(page);
  await expect(page.locator('.timed-status')).toContainText('could not play in this browser', { timeout: 15_000 });
  await expect(page.locator('.speak-question')).toBeVisible();
});
