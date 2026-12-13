import { test, expect, type Page } from '@playwright/test';
import { chooseSource, startBookTimed } from './helpers';

// A stand-in for Web Audio that lists the pitch of every beep it is asked to make, and a frozen page clock moved on by hand.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __beeps: number[] };
    w.__beeps = [];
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

const beeps = (page: Page) => page.evaluate(() => (window as unknown as { __beeps: number[] }).__beeps.length);
const advance = async (page: Page, ms: number) => {
  for (let left = ms; left > 0; left -= 200) {
    await page.clock.runFor(Math.min(200, left));
    await page.waitForTimeout(12);
  }
};

/** Starts a timed screen with the clock frozen, then jumps to 31 seconds before its end. */
async function untilLastHalfMinute(page: Page, minutes: number) {
  await page.clock.fastForward((minutes * 60 - 31) * 1000);
  await page.waitForTimeout(150);
}

async function startGreSection(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/');
  await chooseSource(page, 'ETS Official Guide Test 2');
  await startBookTimed(page, 'Quantitative', 2); // 40 minutes
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await expect(page.getByRole('timer')).toBeVisible();
}

async function startReading(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Reading' }).click();
  await page.getByRole('group', { name: 'Passages' }).getByRole('button', { name: 'Passage 1' }).click();
  await page.getByRole('group', { name: 'Time' }).getByRole('button', { name: '20 Minutes' }).click();
  await page.locator('.ielts-board').getByRole('button', { name: 'Start Practice' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
}

test('a timed GRE section ticks once a second over its last 30 seconds and not before', async ({ page }) => {
  await startGreSection(page);
  await untilLastHalfMinute(page, 40);
  await advance(page, 400);
  expect(await beeps(page)).toBe(0); // 30.6 seconds left: nothing yet
  await advance(page, 1000);
  expect(await beeps(page)).toBeGreaterThan(0); // inside the last 30 seconds
  await advance(page, 29000);
  expect(await beeps(page)).toBe(30); // 30, 29, ... 1: once each
});

test('a timed IELTS Reading passage ticks over its last 30 seconds, and there is no speaker button by its clock', async ({ page }) => {
  await startReading(page);
  await expect(page.getByRole('button', { name: 'Sounds' })).toHaveCount(0);
  await untilLastHalfMinute(page, 20);
  await advance(page, 1400);
  expect(await beeps(page)).toBeGreaterThan(0);
});

test('Progress has a Settings tab with Sounds on, and turning it off silences the ticks and is remembered', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/#settings');
  await page.getByRole('navigation', { name: 'Settings' }).getByRole('button', { name: 'General', exact: true }).click();
  const on = page.getByRole('group', { name: 'Play Sounds' }).getByRole('button', { name: 'On' }),
    off = page.getByRole('group', { name: 'Play Sounds' }).getByRole('button', { name: 'Off' });
  await expect(on).toHaveAttribute('aria-pressed', 'true'); // on by default
  await off.click();
  await expect(off).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await page.getByRole('navigation', { name: 'Settings' }).getByRole('button', { name: 'General', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Play Sounds' }).getByRole('button', { name: 'Off' })).toHaveAttribute(
    'aria-pressed',
    'true',
  ); // remembered
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Reading' }).click();
  await page.getByRole('group', { name: 'Passages' }).getByRole('button', { name: 'Passage 1' }).click();
  await page.getByRole('group', { name: 'Time' }).getByRole('button', { name: '20 Minutes' }).click();
  await page.locator('.ielts-board').getByRole('button', { name: 'Start Practice' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await untilLastHalfMinute(page, 20);
  await advance(page, 6000);
  expect(await beeps(page)).toBe(0); // muted
});

test('timed IELTS Writing ticks over its last 30 seconds', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Writing' }).click();
  await page
    .locator('.ielts-board')
    .getByRole('group', { name: 'Test 1 Writing' })
    .getByRole('button', { name: 'Task 1', exact: true })
    .click();
  await page.getByRole('group', { name: 'Time' }).getByRole('button', { name: '20 Minutes' }).click();
  await page
    .locator('.ielts-board')
    .getByRole('button', { name: /^Start/ })
    .click();
  await expect(page.getByRole('timer')).toBeVisible();
  await untilLastHalfMinute(page, 20);
  await advance(page, 3000);
  expect(await beeps(page)).toBeGreaterThan(0);
});

test('an untimed practice has no clock', async ({ page }) => {
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Reading' }).click();
  await page.getByRole('group', { name: 'Passages' }).getByRole('button', { name: 'Passage 1' }).click();
  await page.locator('.ielts-board').getByRole('button', { name: 'Start Practice' }).click();
  await expect(page.locator('.desk-count')).toBeVisible();
  await expect(page.getByRole('timer')).toHaveCount(0);
});
