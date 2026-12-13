import { test, expect, type Page } from '@playwright/test';

/**
 * The flashcard check of 2026-12-11: every deck of every Study sheet, in every card type and front, studied through the day's new cards.
 * Each card must show a front, turn to a back, offer the four grades with Anki's times for a new card, and take the count down by one;
 * the deck then ends on Done for Today, and no error reaches the console.
 */
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const rail = (page: Page) => page.getByRole('navigation', { name: 'Study Contents' });
const unfold = async (page: Page) => {
  const where = page.locator('.rail-where');
  if ((await where.isVisible()) && (await where.getAttribute('aria-expanded')) === 'false') await where.click();
};
const openSheet = async (page: Page, task: '1' | '2', sheet: string) => {
  await page.goto('/#ielts');
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await unfold(page);
  await radio(page, `Task ${task}`).click();
  await unfold(page);
  await rail(page).getByRole('button', { name: sheet, exact: true }).click();
  await expect(page.getByRole('heading', { name: sheet, level: 2 })).toBeVisible();
  await radio(page, 'Cards').click();
};
const setting = async (page: Page, group: string, name: string) => {
  await page.getByRole('button', { name: 'Card Settings' }).click();
  await page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click();
  await page.getByRole('dialog', { name: 'Card Settings' }).getByRole('button', { name: 'Close' }).click();
};
const newCount = async (page: Page) =>
  Number((await page.locator('.review-top .counts').getAttribute('aria-label'))!.match(/New (\d+)/)![1]);

/** Studies the deck now open to its end, each card Easy, turning cards in turn by click, Space and Enter. Returns the fronts seen. */
async function walk(page: Page, expected: number) {
  const fronts: string[] = [];
  for (let i = 0; i < expected; i++) {
    const flash = page.locator('.flash');
    await expect(flash, `card ${i + 1}`).toBeVisible();
    const left = await newCount(page);
    expect(left, `card ${i + 1}: the new count`).toBe(expected - i);
    await expect(flash.locator('.flash-top')).toContainText('New Card');
    if (await flash.evaluate(e => e.classList.contains('gap'))) {
      const sentence = (await flash.locator('.t1-gap-sentence, .study-mean-def').first().innerText()).trim();
      expect(sentence.length, `card ${i + 1}: a gap card has its sentence`).toBeGreaterThan(0);
      fronts.push(sentence);
      await page.getByRole('button', { name: 'I Don’t Know' }).click();
      await expect(flash.locator('.t1-gap-filled')).not.toHaveText('');
    } else {
      const front = (await flash.locator('.flash-front').innerText()).trim();
      expect(front.length, `card ${i + 1}: a front`).toBeGreaterThan(0);
      fronts.push(front);
      if (i % 3 === 0) await page.getByRole('button', { name: 'Show Answer' }).click();
      else {
        await page
          .locator('body')
          .click({ position: { x: 2, y: 2 } })
          .catch(() => {});
        await page.keyboard.press(i % 3 === 1 ? 'Space' : 'Enter');
      }
      await expect(flash.locator('.flash-back'), `card ${i + 1}: a back`).not.toBeEmpty();
    }
    const grades = page.getByRole('group', { name: 'How Well Did You Know It?' }).getByRole('button');
    expect(await grades.evaluateAll(bs => bs.map(b => b.getAttribute('aria-label'))), `card ${i + 1}: Anki's times`).toEqual([
      'Again, back in 1m',
      'Hard, back in 6m',
      'Good, back in 10m',
      'Easy, back in 4d',
    ]);
    if (i % 2) await page.keyboard.press('4');
    else await grades.nth(3).click();
    if (i + 1 < expected) await expect.poll(() => newCount(page), `card ${i + 1}: the count goes down`).toBe(left - 1);
  }
  await expect(page.getByRole('heading', { name: 'Done for Today' })).toBeVisible();
  await expect(page.locator('.done-next')).toHaveText(/^Tomorrow: 0 due/);
  return fronts;
}

/** Opens a sheet's Today panel deck and walks it; the number of cards is New on the Today panel. */
async function today(page: Page) {
  const n = Number(await page.locator('.today dd').first().innerText());
  expect(n, 'cards to study').toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Study Now' }).click();
  return walk(page, n);
}

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.setViewportSize({ width: 1280, height: 900 });
});
test.afterEach(() => {
  expect(errors, 'no errors in the console').toEqual([]);
});

test('Formal Words: twenty new cards, then Done; Study 10 More New Cards goes on; Undo (Z) brings the last card back', async ({ page }) => {
  await openSheet(page, '2', 'Formal Words');
  const fronts = await today(page);
  expect(new Set(fronts).size).toBe(20);
  await page.getByRole('button', { name: 'Study 10 More New Cards' }).click();
  await expect.poll(() => newCount(page)).toBe(10);
  const front = await page.locator('.flash-front').innerText();
  await page.keyboard.press('Space');
  await page.keyboard.press('3');
  await expect(page.locator('.flash-front')).not.toHaveText(front);
  await page.keyboard.press('z');
  await expect(page.locator('.flash-front')).toHaveText(front);
  await expect.poll(() => newCount(page)).toBe(10);
});

for (const type of ['Flip', 'Write', 'Mixed']) {
  test(`Linking Words, ${type}: every new card of the day, then Done`, async ({ page }) => {
    await openSheet(page, '2', 'Linking Words');
    await setting(page, 'Card Type', type);
    const fronts = await today(page);
    if (type === 'Flip') expect(fronts).toHaveLength(7);
    if (type === 'Mixed') {
      expect(fronts).toHaveLength(14);
      expect(new Set(fronts).size, 'each job its own sentence').toBe(14);
    }
  });
  test(`Trend Words, ${type}: every new card of the day, then Done`, async ({ page }) => {
    await openSheet(page, '1', 'Trend Words');
    await setting(page, 'Card Type', type);
    const fronts = await today(page);
    if (type === 'Flip') expect(fronts).toHaveLength(13);
    if (type === 'Mixed') expect(await page.locator('.flash').count()).toBe(0);
  });
}

for (const front of ['Phrase', 'Number'])
  test(`Numbers and Dates, ${front} first: every new card of the day, then Done`, async ({ page }) => {
    await openSheet(page, '1', 'Numbers and Dates');
    await page.getByRole('button', { name: 'Card Settings' }).click();
    const r = page.getByRole('radiogroup', { name: 'Card Front' }).getByRole('radio');
    await r
      .filter({ hasText: new RegExp(`^${front}`) })
      .first()
      .click();
    await page.getByRole('dialog', { name: 'Card Settings' }).getByRole('button', { name: 'Close' }).click();
    await today(page);
  });

test('Describing Maps: all six decks, each to Done, and Back to Decks', async ({ page }) => {
  await openSheet(page, '1', 'Describing Maps');
  const rows = page.locator('.deck-list tbody tr');
  await expect(rows).toHaveCount(6);
  const names = await rows.locator('td.name').allInnerTexts();
  for (let i = 0; i < names.length; i++) {
    const n = Number(await rows.nth(i).locator('td').nth(1).innerText());
    await rows.nth(i).getByRole('button').click();
    await walk(page, n);
    await page.getByRole('button', { name: 'Back to Decks' }).click();
    await expect(rows.nth(i).locator('td').nth(1)).toHaveText(/^(0|–|)$/);
  }
});

const packRow = (page: Page) => page.locator('.study-pack-row.sum');
const studyPacks = async (page: Page) => {
  const n = Number(await packRow(page).locator('.counts3 > :nth-child(1)').innerText());
  await packRow(page)
    .getByRole('button', { name: /^Study / })
    .click();
  return walk(page, n);
};
for (const [type, front] of [
  ['Packs', 'Word'],
  ['Packs', 'Meaning'],
  ['Forms', ''],
]) {
  test(`Word List, ${type}${front ? `, ${front} first` : ''}: all packs, one pack and six packs, each to Done`, async ({ page }) => {
    await openSheet(page, '2', 'Word List');
    await setting(page, 'Card Type', type);
    if (front) await setting(page, 'Card Front', front);
    await studyPacks(page);
    await page.getByRole('button', { name: 'Back to Decks' }).click();
    const find = page.getByRole('searchbox', { name: 'Find Packs' });
    for (const h of ['abandon', 'academy', 'access', 'adapt', 'adjust', 'alter']) {
      await find.fill(h);
      await page.getByRole('checkbox', { name: `Select ${h}`, exact: true }).check();
    }
    await find.fill('');
    await expect(packRow(page)).toContainText('6 Packs');
    await studyPacks(page);
    await page.getByRole('button', { name: 'Back to Decks' }).click();
    await find.fill('analy');
    const row = page.locator('.study-pack-row').filter({ has: page.getByRole('button', { name: 'Study analyze', exact: true }) });
    const n = Number(await row.locator('.counts3 > :nth-child(1)').innerText());
    await row.getByRole('button', { name: 'Study analyze', exact: true }).click();
    if (n) await walk(page, n);
  });
}

test('Word List: a pack with no cards (despite, whereas, via, albeit) is not offered in Cards or Write', async ({ page }) => {
  await openSheet(page, '2', 'Word List');
  const find = page.getByRole('searchbox', { name: 'Find Packs' });
  for (const h of ['despite', 'whereas', 'via', 'albeit']) {
    await find.fill(h);
    await expect(page.getByRole('button', { name: `Study ${h}`, exact: true })).toHaveCount(0);
  }
  await expect(page.locator('.study-pack-row.sum')).toContainText('566 packs');
  await radio(page, 'Write').click();
  await page.getByRole('searchbox', { name: 'Find Packs' }).fill('despite');
  await expect(page.getByRole('checkbox', { name: 'Select despite', exact: true })).toHaveCount(0);
});

test('keys: a held Space turns and grades once; 1 to 4 do nothing before the card is turned; Z after Done brings the last card back', async ({
  page,
}) => {
  await openSheet(page, '2', 'Formal Words');
  await page.getByRole('button', { name: 'Study Now' }).click();
  const front = await page.locator('.flash-front').innerText();
  await page.keyboard.press('3');
  await expect(page.locator('.flash-back')).toHaveCount(0);
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await expect(page.locator('.flash-back')).toBeVisible();
  await expect.poll(() => newCount(page)).toBe(20);
  await page.keyboard.press('Space');
  await expect(page.locator('.flash-front')).not.toHaveText(front);
  await expect.poll(() => newCount(page)).toBe(19);
  await page.keyboard.press('Space');
  await page.keyboard.press('1'); // Again: the card comes back in a minute
  await expect.poll(() => page.locator('.review-top .counts').getAttribute('aria-label')).toBe('New 18, Learning 2, Due 0');
});

const CONTINUE: [string, '1' | '2', string, string, string][] = [
  ['Trend Words', '1', 'Card Type', 'Write', 'gap'],
  ['Trend Words', '1', 'Card Type', 'Mixed', 'flip'],
  ['Linking Words', '2', 'Card Type', 'Write', 'gap'],
  ['Linking Words', '2', 'Card Type', 'Mixed', 'flip'],
  ['Numbers and Dates', '1', 'Card Front', 'Number', 'flip'],
  ['Word List', '2', 'Card Type', 'Forms', 'flip'],
];
for (const [sheet, task, group, choice, kind] of CONTINUE)
  test(`${sheet}, ${choice}: left after two cards, Continue in Sessions opens the same kind of deck where it stopped`, async ({ page }) => {
    await openSheet(page, task, sheet);
    await page.getByRole('button', { name: 'Card Settings' }).click();
    await page
      .getByRole('radiogroup', { name: group })
      .getByRole('radio')
      .filter({ hasText: new RegExp(`^${choice}`) })
      .first()
      .click();
    await page.getByRole('dialog', { name: 'Card Settings' }).getByRole('button', { name: 'Close' }).click();
    if (sheet === 'Word List')
      await packRow(page)
        .getByRole('button', { name: /^Study / })
        .click();
    else await page.getByRole('button', { name: 'Study Now' }).click();
    const start = await newCount(page);
    for (let i = 0; i < 2; i++) {
      if (await page.locator('.flash.gap').count()) await page.getByRole('button', { name: 'I Don’t Know' }).click();
      else await page.getByRole('button', { name: 'Show Answer' }).click();
      await page.keyboard.press('4');
    }
    await expect.poll(() => newCount(page)).toBeLessThan(start);
    const left = await newCount(page),
      gap = await page.locator('.flash.gap').count();
    await page.getByRole('button', { name: 'Back to Study' }).click();
    await page.getByRole('button', { name: 'Card Settings' }).click(); // choose the other kind, so Continue must bring this one back
    await page
      .getByRole('radiogroup', { name: group })
      .getByRole('radio')
      .filter({ hasNotText: new RegExp(`^${choice}`) })
      .first()
      .click();
    await page.getByRole('dialog', { name: 'Card Settings' }).getByRole('button', { name: 'Close' }).click();
    await unfold(page);
    await rail(page).getByRole('button', { name: 'Sessions', exact: true }).click();
    await page
      .locator('.study-sessions .session-row')
      .first()
      .getByRole('button', { name: /^Continue/ })
      .click();
    await expect(page.locator('.flash')).toBeVisible();
    expect(await newCount(page), 'the count where it stopped').toBe(left);
    expect(await page.locator('.flash.gap').count(), `a ${kind} deck`).toBe(gap);
  });
