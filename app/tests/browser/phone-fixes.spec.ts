import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseSource, oneSection } from './helpers';
import { saved } from './ielts-answers';
test.skip(
  ({ browserName }) => browserName === 'firefox',
  'Firefox cannot be granted the microphone (Playwright) or emulate a phone, so this file runs in Chromium only (audit T6, 2026-12-12).',
);

/**
 * Phone defects from the Codex audit (F2, F3) and the phone screenshots of 2026-11-22, with the freeze lifted for them: the Speaking reveal by double-tap, the voice
 * controls at 320 and 360 px, the Full Test screens, the Reading passage tabs, tables cut off with no sign, the Speaking clock, and the IELTS grid beside the sidebar.
 */
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  hasTouch: true,
  isMobile: true,
});
const tone = readFileSync(new URL('./fixtures/tone-2s.mp3', import.meta.url));
test.beforeEach(async ({ page }) => {
  await page.route('**/ielts-audio/**', route =>
    route.fulfill({ status: 200, body: tone, contentType: 'audio/mpeg', headers: { 'accept-ranges': 'bytes' } }),
  );
  await page.addInitScript(() => {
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
        speak: () => undefined,
        cancel: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = function (
      this: { text: string },
      text: string,
    ) {
      this.text = text;
    };
  });
});
const grid = (page: Page) => page.getByRole('group', { name: 'Tests by skill' });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const openSkill = async (page: Page, test: number, skill: string, choice: string, start = /^Start/) => {
  await page.goto('/#ielts');
  await grid(page)
    .getByRole('button', { name: `Test ${test} ${skill}` })
    .click();
  await page
    .locator('.ielts-board')
    .getByRole('group', { name: `Test ${test} ${skill}` })
    .getByRole('button', { name: choice, exact: true })
    .click();
  await page.locator('.ielts-board').getByRole('button', { name: start }).click();
  if (skill !== 'Speaking') await saved(page); // the new session's first save: until it ends, leaving the screen asks first
};

test('F2: a double-tap reveals the Speaking question and a second double-tap covers it; a single tap does nothing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSkill(page, 1, 'Speaking', 'Part 1', /^Start Speaking/);
  const cover = page.getByRole('button', { name: 'Reveal Question' });
  await expect(page.locator('.speak-cover-hint')).toHaveText('Double-Tap to Reveal');
  const at = (await cover.boundingBox())!,
    x = at.x + at.width / 2,
    y = at.y + at.height / 2;
  await page.touchscreen.tap(x, y);
  await expect(cover).toBeVisible(); // one tap is not enough
  await page.waitForTimeout(600);
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(40);
  await page.touchscreen.tap(x, y);
  await expect(page.locator('.speak-question')).toBeVisible();
  const text = (await page.locator('.speak-question').boundingBox())!;
  await page.touchscreen.tap(text.x + 10, text.y + 5);
  await page.waitForTimeout(40);
  await page.touchscreen.tap(text.x + 10, text.y + 5);
  await expect(page.getByRole('button', { name: 'Reveal Question' })).toBeVisible(); // covered again
  await page.getByRole('button', { name: 'Reveal Question' }).focus();
  await page.keyboard.press('Enter'); // the keyboard still reveals at once
  await expect(page.locator('.speak-question')).toBeVisible();
});

for (const width of [320, 360, 390])
  test(`F3: the voice controls fit Settings and the Voice window at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/#settings');
    await expect(page.getByRole('radiogroup', { name: 'Speed' })).toBeVisible();
    expect(await sideways(page), 'Settings').toBe(0);
    const right = await page.evaluate(() =>
      Math.max(...[...document.querySelectorAll('.voice-panel .speak-setting *')].map(e => e.getBoundingClientRect().right)),
    );
    expect(right).toBeLessThanOrEqual(width);
    await openSkill(page, 1, 'Speaking', 'Part 1', /^Start Speaking/);
    await page.getByRole('button', { name: 'Voice' }).click();
    const panel = page.getByRole('dialog', { name: /Voice/ }),
      over = await panel.evaluate(el => el.scrollWidth - el.clientWidth);
    expect(over, 'Voice window').toBe(0);
  });

for (const width of [320, 390])
  test(`the Full Test screens fit a ${width} px phone: between sections and results`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/#ielts');
    await grid(page).getByRole('button', { name: 'Test 1 Full Test' }).click();
    await page.getByRole('button', { name: 'Start Full Test' }).click();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page
      .getByRole('button', { name: /^Submit/ })
      .last()
      .click();
    await expect(page.getByRole('heading', { name: 'Listening is done' })).toBeVisible();
    const inside = () =>
      page.evaluate(() => {
        const w = document.documentElement.clientWidth;
        return [
          ...document.querySelectorAll(
            '.ielts-full .between, .ielts-full .full-results, .ielts-full h2, .ielts-full p, .ielts-full .track li, .ielts-full button',
          ),
        ].every(e => {
          const b = e.getBoundingClientRect();
          return b.left >= -1 && b.right <= w + 1;
        });
      });
    expect(await inside(), 'between sections').toBe(true);
    await page.getByRole('button', { name: 'Start Reading' }).click();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page
      .getByRole('button', { name: /^Submit/ })
      .last()
      .click();
    await page.getByRole('button', { name: 'Start Writing' }).click();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('dialog', { name: 'Finish Writing' }).getByRole('button', { name: 'Confirm Finish' }).click();
    await expect(page.getByRole('heading', { name: 'Full Test Results' })).toBeVisible();
    expect(await inside(), 'results').toBe(true);
    const overlap = await page.evaluate(() =>
      [...document.querySelectorAll('.full-results tr')].some(r => {
        const words = r.querySelector('.words, .num') as HTMLElement | null,
          btn = r.querySelector('button') as HTMLElement;
        if (!words) return false;
        const a = words.getBoundingClientRect(),
          b = btn.getBoundingClientRect();
        return a.right > b.left + 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
      }),
    );
    expect(overlap, 'a score never sits under its button').toBe(false);
  });

test('the three Reading passage tabs all fit a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSkill(page, 1, 'Reading', 'Whole Test');
  const tabs = page.getByRole('navigation', { name: 'Passages' }).getByRole('button');
  await expect(tabs).toHaveCount(3);
  for (const i of [0, 1, 2]) {
    const b = (await tabs.nth(i).boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(390);
  }
});

test('a table wider than the phone shows a soft edge on the side that has more, and it clears at the end', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSkill(page, 1, 'Listening', 'Part 1');
  const frame = page.locator('.table-edges').first();
  await expect(frame).toHaveClass(/more-right/);
  await expect(frame).not.toHaveClass(/more-left/);
  await page
    .locator('.table-scroll')
    .first()
    .evaluate(el => {
      el.scrollLeft = el.scrollWidth;
    });
  await expect(frame).toHaveClass(/more-left/);
  await expect(frame).not.toHaveClass(/more-right/);
});

for (const width of [390, 320])
  test(`the Speaking clock fits the screen while recording at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openSkill(page, 1, 'Speaking', 'Part 1', /^Start Speaking/);
    await page.getByRole('button', { name: 'Record Answer' }).click();
    await expect(page.locator('.speak-slot .speak-clock')).toBeVisible();
    const box = (await page.locator('.speak-slot .speak-clock').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    // the pair is symmetrical: both buttons level, the same size, and the clock centred under them
    const discs = await page.locator('.speak-controls .speak-disc').evaluateAll(es =>
      es.map(e => {
        const b = e.getBoundingClientRect();
        return [Math.round(b.top), Math.round(b.width), Math.round(b.left + b.width / 2)];
      }),
    );
    const labels = await page
      .locator('.speak-controls .speak-label')
      .evaluateAll(es => es.map(e => Math.round(e.getBoundingClientRect().top)));
    expect(discs[0][0]).toBe(discs[1][0]);
    expect(discs[0][1]).toBe(discs[1][1]);
    expect(labels[0]).toBe(labels[1]);
    expect(Math.abs(box.x + box.width / 2 - (discs[0][2] + discs[1][2]) / 2)).toBeLessThan(2);
  });

test('the passage and part tabs sit inside the card, not over its edge, for Reading, Listening and Writing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [skill, choice] of [
    ['Reading', 'Whole Test'],
    ['Listening', 'Whole Recording'],
    ['Writing', 'Both Tasks'],
  ] as const) {
    await openSkill(page, 1, skill, choice);
    const m = await page.evaluate(() => {
      const pane = document.querySelector('.desk-passage')!.getBoundingClientRect(),
        tabs = document.querySelector('.passage-tabs')!.getBoundingClientRect(),
        first = document.querySelector('.passage-tabs button')!.getBoundingClientRect();
      return { top: Math.round(first.top - pane.top), left: Math.round(tabs.left - pane.left), right: Math.round(pane.right - tabs.right) };
    });
    expect(m.top, `${skill}: the tabs start below the card's top edge`).toBeGreaterThanOrEqual(4);
    expect(m.left, `${skill}: and inside its sides`).toBeGreaterThanOrEqual(0);
    expect(m.right).toBeGreaterThanOrEqual(0);
  }
});

test('beside the sidebar (844 px) the IELTS grid keeps every cell’s text inside it', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/#ielts');
  await expect(grid(page).getByRole('button', { name: 'Test 4 Full Test' })).toBeVisible();
  await page.waitForTimeout(300);
  const clipped = await page.evaluate(
    () =>
      [...document.querySelectorAll('.skills-grid .cell')].filter(c =>
        [...c.querySelectorAll('span')].some(
          s => s.scrollWidth > s.clientWidth + 1 || s.getBoundingClientRect().right > c.getBoundingClientRect().right + 1,
        ),
      ).length,
  );
  expect(clipped).toBe(0);
});

for (const width of [844, 900, 1000])
  test(`the Full Test cell’s "Test N" fits its cell at ${width} px, beside the sidebar`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await page.goto('/#ielts');
    await expect(grid(page).getByRole('button', { name: 'Test 4 Full Test' })).toBeVisible();
    await page.waitForTimeout(300);
    const over = await page.evaluate(
      () => [...document.querySelectorAll('.skills-grid .cell .score')].filter(s => s.scrollWidth > s.clientWidth + 1).length,
    );
    expect(over).toBe(0);
  });

test('on a phone held sideways (844 x 390) the Listening recording stays a column beside the questions, as a strip would leave them no room', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await openSkill(page, 1, 'Listening', 'Part 1');
  const pane = (await page.locator('.ielts-listening .desk-passage').boundingBox())!,
    questions = (await page.locator('.ielts-listening .desk-question').boundingBox())!;
  expect(questions.x).toBeGreaterThanOrEqual(pane.x + pane.width - 1);
  expect(questions.height).toBeGreaterThan(150);
});

test('between sections: a computer keeps the horizontal steps above the title, and only a phone lists them top to bottom under it', async ({
  page,
}) => {
  const layout = async (width: number) => {
    await page.setViewportSize({ width, height: 800 });
    return page.evaluate(() => {
      const li = [...document.querySelectorAll('.ielts-full .track li')].map(e => e.getBoundingClientRect()),
        h2 = document.querySelector('.ielts-full .between h2')!.getBoundingClientRect(),
        track = document.querySelector('.ielts-full .track')!.getBoundingClientRect();
      return {
        sameRow: li.every(r => Math.abs(r.top - li[0].top) < 2),
        stacked: li[1].top > li[0].bottom - 1,
        trackAboveTitle: track.bottom <= h2.top + 1,
      };
    });
  };
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#ielts');
  await grid(page).getByRole('button', { name: 'Test 1 Full Test' }).click();
  await page.getByRole('button', { name: 'Start Full Test' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page
    .getByRole('button', { name: /^Submit/ })
    .last()
    .click();
  await expect(page.getByRole('heading', { name: 'Listening is done' })).toBeVisible();
  expect(await layout(1280)).toEqual({ sameRow: true, stacked: false, trackAboveTitle: true });
  expect(await layout(641)).toEqual({ sameRow: true, stacked: false, trackAboveTitle: true });
  expect(await layout(390)).toEqual({ sameRow: false, stacked: true, trackAboveTitle: false });
  await expect(page.locator('.ielts-full .between p')).toContainText('The clock starts when you press Start Reading.');
});

test('on a computer the Speaking clock stays beside the record button; on a phone it is under the pair', async ({ page }) => {
  const at = async (width: number) => {
    await page.setViewportSize({ width, height: 800 });
    return page.evaluate(() => {
      const disc = document.querySelector('.speak-round.record .speak-disc')!.getBoundingClientRect(),
        clock = document.querySelector('.speak-slot .speak-clock')!.getBoundingClientRect();
      return { beside: clock.left >= disc.right, under: clock.top >= disc.bottom };
    });
  };
  await openSkill(page, 1, 'Speaking', 'Part 1', /^Start Speaking/);
  await page.getByRole('button', { name: 'Record Answer' }).click();
  await expect(page.locator('.speak-slot .speak-clock')).toBeVisible();
  expect(await at(1280)).toEqual({ beside: true, under: false });
  expect(await at(390)).toEqual({ beside: false, under: true });
});

for (const width of [390, 360])
  test(`on a ${width} px phone the IELTS top bar is one row: the test name, the clock and the buttons share a line`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const oneRow = () =>
      page.evaluate(() => {
        const bar = document.querySelector('.focus-bar')!,
          kids = [...bar.querySelectorAll(':scope > .text-button, :scope .focus-title strong, :scope .focus-actions > *:not(.save)')].map(
            e => e.getBoundingClientRect(),
          );
        const b = bar.getBoundingClientRect();
        return {
          height: Math.round(b.height),
          level: kids.every(
            r =>
              r.top >= b.top - 1 && r.bottom <= b.bottom + 1 && Math.abs((r.top + r.bottom) / 2 - (kids[0].top + kids[0].bottom) / 2) < 8,
          ),
          inside: kids.every(r => r.right <= document.documentElement.clientWidth + 1),
          name: (document.querySelector('.focus-title strong') as HTMLElement).innerText,
        };
      });
    for (const [skill, choice, start] of [
      ['Reading', 'Passage 1', /^Start/],
      ['Reading', 'Whole Test', /^Start/],
      ['Listening', 'Part 1', /^Start/],
      ['Writing', 'Both Tasks', /^Start/],
      ['Speaking', 'Part 1', /^Start Speaking/],
    ] as const) {
      await openSkill(page, 1, skill, choice, start);
      const m = await oneRow();
      expect(m.height, `${skill} ${choice}: one row`).toBeLessThan(64);
      expect(m.level, `${skill} ${choice}: everything on one line`).toBe(true);
      expect(m.inside).toBe(true);
      expect(m.name.startsWith('IELTS 21')).toBe(true); // "Cambridge " is dropped on a phone so the name fits
    }
  });

test('the recording clock is centred on the line between the two buttons, close under their labels', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openSkill(page, 1, 'Speaking', 'Part 1', /^Start Speaking/);
  await page.getByRole('button', { name: 'Record Answer' }).click();
  await expect(page.locator('.speak-slot .speak-clock')).toBeVisible();
  const m = await page.evaluate(() => {
    const d = [...document.querySelectorAll('.speak-controls .speak-disc')].map(e => e.getBoundingClientRect()),
      l = document.querySelector('.speak-slot .speak-label')!.getBoundingClientRect(),
      s = document.querySelector('.speak-slot .speak-clock strong')!.getBoundingClientRect();
    return { axis: (d[0].left + d[0].width / 2 + d[1].left + d[1].width / 2) / 2, digits: s.left + s.width / 2, gap: s.top - l.bottom };
  });
  expect(Math.abs(m.digits - m.axis), 'the digits sit on the middle line').toBeLessThan(2);
  expect(m.gap, 'and close under the labels').toBeLessThan(24);
});

test('Select Sessions is a checkbox icon on the same row as the filters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openSkill(page, 1, 'Reading', 'Passage 1');
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Submit/ })
    .click();
  await expect(page.locator('.ielts-reading .save')).toHaveText('Saved on this device'); // the session is stored before the list is opened
  await expect(page.getByText(/Passage Complete/)).toBeAttached();
  await page.goto('/#sessions');
  const select = page.getByRole('button', { name: 'Select Sessions' });
  await expect(select).toBeVisible();
  await expect(select.locator('svg')).toBeVisible();
  expect((await select.innerText()).trim()).toBe(''); // an icon, no words
  await expect(select).toHaveAttribute('title', 'Select Sessions');
  const [a, b] = await Promise.all([page.getByRole('button', { name: 'All', exact: true }).boundingBox(), select.boundingBox()]);
  expect(Math.abs(a!.y + a!.height / 2 - (b!.y + b!.height / 2))).toBeLessThan(6); // the same row as All, In Progress and Completed
  await select.click();
  await expect(page.getByRole('group', { name: 'Delete sessions' })).toBeVisible();
});

/** One shared check for "the top bar is one row": every control level with the name, inside the screen. */
const barIsOneRow = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector('.focus-bar')!,
      b = bar.getBoundingClientRect(),
      kids = [...bar.querySelectorAll(':scope > .text-button, :scope .focus-title strong, :scope .focus-actions > *:not(.save)')].map(e =>
        e.getBoundingClientRect(),
      );
    const mid = (r: DOMRect) => (r.top + r.bottom) / 2;
    return {
      height: Math.round(b.height),
      level: kids.every(r => Math.abs(mid(r) - mid(kids[0])) < 8),
      inside: kids.every(r => r.right <= document.documentElement.clientWidth + 1),
      submit: ([...bar.querySelectorAll('.focus-actions button')].find(e => e.textContent?.trim() === 'Submit') as HTMLElement | undefined)
        ?.textContent,
      calc: (bar.querySelector('.calc-toggle') as HTMLElement | null)?.innerText.trim(),
    };
  });

const greScreens: [string, boolean, (page: Page) => Promise<void>][] = [
  [
    'practice section',
    true,
    async page => {
      await page.goto('/');
      await oneSection(page);
      await page
        .locator('.original')
        .locator('.start-bar')
        .getByRole('button', { name: /^Start/ })
        .click();
      await expect(page.getByRole('button', { name: 'Calculator' })).toBeVisible();
    },
  ],
  [
    'quiz (a long title)',
    true,
    async page => {
      await page.goto('/');
      await chooseSource(page, 'GregMat Quizzes');
      await page
        .getByRole('group', { name: 'Practice area' })
        .getByRole('button', { name: /^Quantitative/ })
        .click();
      await page
        .getByRole('button', { name: /^Start/ })
        .first()
        .click();
      await expect(page.getByRole('button', { name: 'Calculator' })).toBeVisible();
    },
  ],
  [
    'essay',
    false,
    async page => {
      await page.goto('/');
      await chooseSource(page, 'All Sources');
      await page
        .getByRole('group', { name: 'Practice area' })
        .getByRole('button', { name: /^Writing/ })
        .click();
      await page
        .getByRole('button', { name: /^Write .+ untimed$/ })
        .first()
        .click();
      await expect(page.locator('.focus-bar')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeVisible();
    },
  ],
  [
    'timed section',
    true,
    async page => {
      await page.goto('/');
      await oneSection(page);
      await page.locator('.original').getByRole('button', { name: 'Timed', exact: true }).click();
      await page.locator('.original').getByRole('button', { name: 'Start Timed Section' }).click();
      await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
      await expect(page.getByRole('timer')).toBeVisible();
    },
  ],
];
for (const width of [390, 360])
  for (const [label, quant, go] of greScreens)
    test(`the GRE ${label}'s top bar is one row at ${width} px${quant ? ', with a calculator icon' : ''} and Submit`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await go(page);
      const m = await barIsOneRow(page);
      expect(m.height, 'one row').toBeLessThan(64);
      expect(m.level, 'everything level with the name').toBe(true);
      expect(m.inside, 'inside the screen').toBe(true);
      expect(m.submit).toBe('Submit');
      if (quant) expect(m.calc, 'the calculator is an icon, no words').toBe('');
    });

for (const [width, height] of [
  [390, 844],
  [360, 740],
])
  test(`the Listening whole-recording pane shows its Start Recording button whole at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openSkill(page, 1, 'Listening', 'Whole Recording', /^Start/);
    const button = page.getByRole('button', { name: 'Start Recording' });
    await expect(button).toBeVisible();
    const pane = (await page.locator('.ielts-listening .desk-passage').boundingBox())!,
      b = (await button.boundingBox())!;
    expect(b.y + b.height, 'the button ends inside the pane').toBeLessThanOrEqual(pane.y + pane.height - 4);
  });

test('the IELTS book choice keeps each name on one line at 390 px', async ({ browser, baseURL }) => {
  const page = await (
    await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  ).newPage();
  await page.goto('/#ielts');
  await expect(page.getByRole('group', { name: 'Book' })).toBeVisible();
  for (const b of await page.getByRole('group', { name: 'Book' }).getByRole('button').all())
    expect(
      await b.evaluate(e => {
        const r = document.createRange();
        r.selectNodeContents(e);
        return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size;
      }),
      (await b.textContent()) ?? '',
    ).toBe(1);
});
