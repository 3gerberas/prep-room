import { test, expect, type Page } from '@playwright/test';
test.skip(
  ({ browserName }) => browserName === 'firefox',
  'Firefox cannot be granted the microphone (Playwright) or emulate a phone, so this file runs in Chromium only (audit T6, 2026-12-12).',
);

// A fake microphone and voice as in the other Speaking specs, and a stand-in for Web Audio that lists the pitch of every beep it is asked to make.
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __beeps: number[]; __recordings: number };
    w.__beeps = [];
    w.__recordings = 0;
    const begin = MediaRecorder.prototype.start; // counts the recordings that really begin
    MediaRecorder.prototype.start = function (this: MediaRecorder, ...args: [number?]) {
      w.__recordings++;
      return begin.apply(this, args);
    };
    try {
      if (localStorage.getItem('speaking-voice') === null) localStorage.setItem('speaking-voice', 'test-gb');
    } catch {
      /* the examiner stays the recorded voice */
    } // these tests are about the browser's voice: the recorded one has its own spec
    const voices = [{ name: 'Test Voice', lang: 'en-GB', voiceURI: 'test-gb', default: true, localService: true }];
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => voices,
        speak: (u: { onend?: () => void }) => {
          setTimeout(() => u.onend?.(), 1500);
        },
        cancel: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = function (
      this: { text: string },
      text: string,
    ) {
      this.text = text;
    };
    class FakeAudio {
      currentTime = 0;
      destination = {};
      resume() {
        return Promise.resolve();
      }
      createGain() {
        return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
      }
      createOscillator() {
        const o = {
          f: 0,
          frequency: {
            setValueAtTime: (f: number) => {
              o.f = f;
            },
            linearRampToValueAtTime() {},
          },
          connect() {},
          start: () => {
            w.__beeps.push(o.f);
          },
          stop() {},
        };
        return o;
      }
    }
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudio;
  });
});

const beeps = (page: Page) => page.evaluate(() => (window as unknown as { __beeps: number[] }).__beeps);
const recordings = (page: Page) => page.evaluate(() => (window as unknown as { __recordings: number }).__recordings);
const TICKS = [1800, 1300],
  START = [660, 990],
  STOP = [880];
const ticks = async (page: Page) => (await beeps(page)).filter(f => TICKS.includes(f)).length;
const advance = async (page: Page, ms: number) => {
  for (let left = ms; left > 0; left -= 200) {
    await page.clock.runFor(Math.min(200, left));
    await page.waitForTimeout(12);
  }
};

async function open(page: Page, part: string, timed: boolean) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Speaking' }).click();
  const board = page.locator('.ielts-board');
  await board.getByRole('group', { name: 'Test 1 Speaking' }).getByRole('button', { name: part, exact: true }).click();
  if (timed) await board.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Timed Test' }).click();
  await board.getByRole('button', { name: timed ? 'Start Timed Test' : 'Start Speaking' }).click();
}

test('Timed Test: ticks over the 5-second lead-in, the start beep and then the recording, no ticks while recording, a stop beep when the answer ends', async ({
  page,
}) => {
  await open(page, 'Part 1', true);
  await expect(page.locator('.timed-ring')).toBeVisible();
  await advance(page, 5400);
  expect(await ticks(page)).toBe(5); // 5, 4, 3, 2, 1: once each
  await advance(page, 2400); // the examiner reads (1.5 s), a pause, then the answer starts at 7.6 s
  await expect.poll(() => beeps(page)).toEqual([...(await beeps(page)).filter(f => TICKS.includes(f)), ...START]); // the microphone opens in real time, so the beep follows a moment later
  await advance(page, 31000); // through the answer's last 5 seconds and past its end at 37.6 s
  expect(await ticks(page)).toBe(5); // no tick while recording: the speakers would be heard in the take
  await expect.poll(async () => (await beeps(page)).filter(f => STOP.includes(f)).length).toBe(1);
});

test('practice: the start beep comes first and recording follows it, a stop beep, and nothing at all once Sounds is turned off', async ({
  page,
}) => {
  await open(page, 'Part 1', false);
  await page.getByRole('button', { name: 'Record Answer', exact: true }).click();
  await expect.poll(() => beeps(page)).toEqual(START);
  await expect(page.getByRole('button', { name: 'Stop Recording' })).toHaveCount(0); // still waiting for the beep to end: the beep is not in the take
  await advance(page, 400);
  await expect(page.getByRole('button', { name: 'Stop Recording' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop Recording' }).click();
  await expect(page.getByRole('button', { name: 'Record Again' })).toBeVisible();
  expect(await beeps(page)).toEqual([...START, ...STOP]);

  await page.getByRole('button', { name: 'Voice', exact: true }).click();
  const sounds = page.getByRole('switch', { name: 'Sounds' });
  await expect(sounds).toHaveAttribute('aria-checked', 'true'); // on unless turned off
  await sounds.click();
  await expect(sounds).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('dialog', { name: 'Examiner Voice' }).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Record Again' }).click();
  await expect(page.getByRole('button', { name: 'Stop Recording' })).toBeVisible(); // with Sounds off there is no beep to wait for
  await page.getByRole('button', { name: 'Stop Recording' }).click();
  await expect(page.getByRole('button', { name: 'Record Again' })).toBeVisible();
  expect(await beeps(page)).toEqual([...START, ...STOP]); // no new sound
  await page.reload();
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Speaking' }).click();
  await page.locator('.ielts-board').getByRole('button', { name: 'Start Speaking' }).click();
  await page.getByRole('button', { name: 'Voice', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Sounds' })).toHaveAttribute('aria-checked', 'false'); // remembered
});

test('practice Part 2: ticks over the last 5 seconds of the minute of preparation, then the start beep as recording begins by itself, and no ticks while recording', async ({
  page,
}) => {
  await open(page, 'Part 2', false);
  await page.getByRole('button', { name: 'Start Preparing' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await advance(page, 54000);
  expect(await beeps(page)).toEqual([]); // nothing before the last 5 seconds
  await advance(page, 5400);
  expect(await ticks(page)).toBe(5);
  await advance(page, 1800);
  await expect(page.getByRole('button', { name: 'Stop Recording' })).toBeVisible();
  expect((await beeps(page)).slice(-2)).toEqual(START);
  await advance(page, 116000); // to the end of the recording's 2 minutes
  expect(await ticks(page)).toBe(5); // none over its last 5 seconds
});

test('pressing Record twice during the start beep gives one beep and one recording', async ({ page }) => {
  await open(page, 'Part 1', false);
  const record = page.getByRole('button', { name: 'Record Answer', exact: true });
  await record.click();
  await record.click({ force: true }).catch(() => undefined); // the screen shows nothing yet, so a second press is easy to make
  await page.keyboard.press('s');
  await expect.poll(() => beeps(page)).toEqual(START); // the microphone opens in real time; the beep, then its wait, follow
  await advance(page, 600);
  await expect(page.getByRole('button', { name: 'Stop Recording' })).toBeVisible();
  expect(await beeps(page)).toEqual(START);
  expect(await recordings(page)).toBe(1);
});

test('leaving the card during the start beep begins no recording', async ({ page }) => {
  await open(page, 'Part 1', false);
  await page.getByRole('button', { name: 'Record Answer', exact: true }).click();
  await expect.poll(() => beeps(page)).toEqual(START); // the beep is playing and recording waits for it
  await page.getByRole('button', { name: 'Back to IELTS' }).click();
  await expect(page.locator('.ielts-board')).toBeVisible();
  await advance(page, 600);
  expect(await recordings(page)).toBe(0);
});
