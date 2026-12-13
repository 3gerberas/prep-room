import { test, expect, type Page } from '@playwright/test';
test.skip(
  ({ browserName }) => browserName === 'firefox',
  'Firefox cannot be granted the microphone (Playwright) or emulate a phone, so this file runs in Chromium only (audit T6, 2026-12-12).',
);

// A fake microphone for the whole file (the first group replaces getUserMedia with its own, slower one).
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

// Two failures found by the desktop audit (21 November 2026, docs/audits/desktop-ielts-audit-20261121.md), kept as regression tests.

const grid = (page: Page) => page.getByRole('group', { name: 'Tests by skill' });
const startSpeaking = async (page: Page, part: string) => {
  await page.goto('/#ielts');
  await grid(page).getByRole('button', { name: 'Test 1 Speaking' }).click();
  await page
    .locator('.ielts-board')
    .getByRole('group', { name: 'Test 1 Speaking' })
    .getByRole('button', { name: part, exact: true })
    .click();
  await page.locator('.ielts-board').getByRole('button', { name: 'Start Speaking', exact: true }).click();
};
const exitButton = (page: Page) => page.getByRole('button', { name: 'Back to IELTS' });

/** A microphone whose first `real` requests are answered at once by the fake device and every later one only when the test says so (`__open()`); every stream is remembered, with the number of requests made. */
const gateMicrophone = (page: Page, real = 0) =>
  page.addInitScript((realCalls: number) => {
    const w = window as unknown as { __streams: MediaStream[]; __open: () => void; __calls: number };
    w.__streams = [];
    w.__calls = 0;
    const original = MediaDevices.prototype.getUserMedia;
    MediaDevices.prototype.getUserMedia = async constraints => {
      // on the prototype: in WebKit one set on navigator.mediaDevices at page start is gone by the time the page asks
      if (++w.__calls <= realCalls) {
        const s = await original.call(navigator.mediaDevices, constraints);
        w.__streams.push(s);
        return s;
      }
      const stream = new AudioContext().createMediaStreamDestination().stream;
      w.__streams.push(stream);
      await new Promise<void>(resolve => {
        w.__open = resolve;
      });
      return stream;
    };
  }, real);
const trackStates = (page: Page) =>
  page.evaluate(() => (window as unknown as { __streams: MediaStream[] }).__streams.flatMap(s => s.getTracks().map(t => t.readyState)));
const requests = (page: Page) => page.evaluate(() => (window as unknown as { __calls: number }).__calls);
const allow = (page: Page) => page.evaluate(() => (window as unknown as { __open: () => void }).__open());

test.describe('a microphone request that is still waiting when you leave the card', () => {
  for (const action of ['Exit', 'Next Question'] as const) {
    test(`${action}: the stream that arrives late is stopped, and nothing changes on the next screen`, async ({ page }) => {
      await page.addInitScript(() => {
        // a microphone that answers only when the test says so, with an audio track that shows whether it was stopped
        const w = window as unknown as { __streams: MediaStream[]; __allow: () => void };
        w.__streams = [];
        MediaDevices.prototype.getUserMedia = async () => {
          const stream = new AudioContext().createMediaStreamDestination().stream;
          w.__streams.push(stream);
          await new Promise<void>(resolve => {
            w.__allow = resolve;
          });
          return stream;
        };
      });
      await startSpeaking(page, 'All Parts');
      await page.getByRole('button', { name: 'Cards', exact: true }).click();
      await page.getByRole('dialog', { name: 'Cards' }).getByRole('button', { name: 'Cue Card' }).click();
      await page.getByRole('button', { name: 'Start Preparing', exact: true }).click();
      await expect.poll(() => page.evaluate(() => (window as unknown as { __streams: unknown[] }).__streams.length)).toBe(1); // the request is waiting
      if (action === 'Exit') {
        await exitButton(page).click();
        await expect(page.locator('.ielts-board')).toBeVisible();
      } else await page.getByRole('button', { name: 'Next Question →', exact: true }).click();
      await page.evaluate(() => (window as unknown as { __allow: () => void }).__allow()); // the permission arrives late
      const states = () =>
        page.evaluate(() =>
          (window as unknown as { __streams: MediaStream[] }).__streams.flatMap(s => s.getTracks().map(t => t.readyState)),
        );
      await expect.poll(states).toEqual(['ended']); // nothing left open
      if (action === 'Next Question') {
        await expect(page.locator('.speak-where')).toHaveText('Part 3');
        await expect(page.getByRole('timer')).toHaveCount(0); // no stale preparation clock from the cue card
        await expect(page.getByRole('button', { name: 'Record Answer', exact: true })).toBeVisible();
      }
    });
  }
});

test.describe('a recording that cannot be saved', () => {
  /** Records on Part 1's first card, then makes the recordings database refuse writes (as if the disk were full). */
  const recordThenFailWrites = async (page: Page) => {
    await startSpeaking(page, 'Part 1');
    await page.getByRole('button', { name: 'Record Answer', exact: true }).click();
    await page.getByRole('button', { name: 'Stop Recording', exact: true }).waitFor();
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const w = window as unknown as { __failWrites: boolean };
      w.__failWrites = true;
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>) {
        if (w.__failWrites && this.transaction?.db.name === 'gre-studio-speaking')
          throw new DOMException('Test: recording storage full', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
  };
  const allowWrites = (page: Page) =>
    page.evaluate(() => {
      (window as unknown as { __failWrites: boolean }).__failWrites = false;
    });
  const savedKeys = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<string[]>(resolve => {
          const open = indexedDB.open('gre-studio-speaking');
          open.onsuccess = () => {
            const all = open.result.transaction('takes').objectStore('takes').getAllKeys();
            all.onsuccess = () => {
              open.result.close();
              resolve(all.result.map(String));
            };
          };
        }),
    );
  const kept = async (page: Page) => {
    // still on the card, with the take to play, the error, and the two ways forward
    await expect(page.locator('.speak-panel .error')).toContainText('could not be saved');
    await expect(page.getByLabel('Your recording')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try Saving Again' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Discard Recording' })).toBeVisible();
    await expect(page.locator('.focus-title .badge')).toHaveText('Card 1 of 4');
  };

  test('Stop Recording keeps the playable take with the error and the choice to try again or discard it', async ({ page }) => {
    await recordThenFailWrites(page);
    await page.getByRole('button', { name: 'Stop Recording', exact: true }).click();
    await kept(page);
  });

  test('Next Question stays on the card while the take is unsaved; Try Saving Again then saves it and Next goes on', async ({ page }) => {
    await recordThenFailWrites(page);
    await page.getByRole('button', { name: 'Next Question →', exact: true }).click(); // while it is still recording
    await kept(page); // it did not leave
    await page.getByRole('button', { name: 'Next Question →', exact: true }).click(); // and cannot be left by asking again
    await expect(page.locator('.speak-panel .error')).toContainText('not saved yet');
    await expect(page.locator('.focus-title .badge')).toHaveText('Card 1 of 4');
    await allowWrites(page);
    await page.getByRole('button', { name: 'Try Saving Again' }).click();
    await expect(page.locator('.speak-panel .error')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try Saving Again' })).toHaveCount(0);
    expect(await savedKeys(page)).toEqual(['ielts-cambridge-21/test-1/p1-1']);
    await page.getByRole('button', { name: 'Next Question →', exact: true }).click();
    await expect(page.locator('.focus-title .badge')).toHaveText('Card 2 of 4');
  });

  test('Exit stays on the card while the take is unsaved; Discard Recording clears it and Exit then works', async ({ page }) => {
    await recordThenFailWrites(page);
    await exitButton(page).click();
    await kept(page); // it did not leave
    await expect(page.locator('.ielts-board')).toHaveCount(0);
    await page.getByRole('button', { name: 'Discard Recording' }).click();
    await expect(page.getByLabel('Your recording')).toHaveCount(0);
    await expect(page.locator('.speak-panel .error')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Record Answer', exact: true })).toBeVisible();
    await exitButton(page).click();
    await expect(grid(page)).toBeVisible();
  });
});

test.describe('the recorder when asked twice, or when you move on while it waits', () => {
  test('pressing Record Answer twice asks for the microphone once and leaves nothing open afterwards', async ({ page }) => {
    await gateMicrophone(page);
    await startSpeaking(page, 'Part 1');
    await page.getByRole('button', { name: 'Record Answer', exact: true }).dblclick();
    await expect.poll(() => requests(page)).toBe(1); // one request, shared
    await allow(page);
    await expect(page.getByRole('button', { name: 'Stop Recording', exact: true })).toBeVisible();
    expect(await trackStates(page)).toEqual(['live']);
    await page.getByRole('button', { name: 'Stop Recording', exact: true }).click();
    await expect.poll(() => trackStates(page)).toEqual(['ended']);
    expect(await requests(page)).toBe(1);
  });

  test('a microphone that answers after you moved to a card that already has a recording leaves that card as it was', async ({ page }) => {
    await gateMicrophone(page, 1); // the first request (card 2's recording) is answered at once; the later one waits
    await startSpeaking(page, 'Part 1');
    await page.getByRole('button', { name: 'Next Question →', exact: true }).click();
    await page.getByRole('button', { name: 'Record Answer', exact: true }).click();
    await page.getByRole('button', { name: 'Stop Recording', exact: true }).waitFor();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Stop Recording', exact: true }).click();
    await expect(page.getByLabel('Your recording')).toBeVisible(); // card 2 has its recording
    await page.getByRole('button', { name: '← Previous Question', exact: true }).click();
    await page.getByRole('button', { name: 'Record Answer', exact: true }).click(); // card 1: the microphone is asked and waits
    await expect.poll(() => requests(page)).toBe(2);
    await page.getByRole('button', { name: 'Next Question →', exact: true }).click(); // on to card 2 before it answers
    await expect(page.locator('.focus-title .badge')).toHaveText('Card 2 of 4');
    await expect(page.getByLabel('Your recording')).toBeVisible();
    await allow(page);
    await expect.poll(() => trackStates(page)).toEqual(['ended', 'ended']); // the late stream was stopped
    await expect(page.getByLabel('Your recording')).toBeVisible(); // and card 2 still shows its recording, not an empty card
    await expect(page.locator('.focus-title .badge')).toHaveText('Card 2 of 4');
  });

  test('discarding an unsaved second take brings back the recording that was already saved', async ({ page }) => {
    await startSpeaking(page, 'Part 1');
    await page.getByRole('button', { name: 'Record Answer', exact: true }).click();
    await page.getByRole('button', { name: 'Stop Recording', exact: true }).waitFor();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Stop Recording', exact: true }).click();
    await expect(page.getByLabel('Your recording')).toBeVisible(); // saved
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Record Again', exact: true }).click();
    await page.getByRole('button', { name: 'Stop Recording', exact: true }).waitFor();
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      // now the database refuses writes
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>) {
        if (this.transaction?.db.name === 'gre-studio-speaking')
          throw new DOMException('Test: recording storage full', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
    await page.getByRole('button', { name: 'Stop Recording', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Try Saving Again' })).toBeVisible(); // the second take is unsaved
    await page.getByRole('button', { name: 'Discard Recording' }).click();
    await expect(page.getByRole('button', { name: 'Try Saving Again' })).toHaveCount(0);
    await expect(page.getByLabel('Your recording')).toBeVisible(); // the first, saved one is back
    await page.getByRole('button', { name: 'Cards' }).click();
    await expect(page.getByRole('dialog', { name: 'Cards' }).locator('.speak-chip .speak-tick')).toHaveCount(1); // and still marked Recorded
  });
});
