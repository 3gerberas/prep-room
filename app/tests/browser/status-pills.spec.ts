import { test, expect, type Page } from '@playwright/test';
import { chooseSource, oneSection } from './helpers';

/** Status pills with a visible edge, coloured by score; the delete dialog's rows; the writing bar like a section's bar; the calculator icon centred (the user, 2026-11-22). */
test.use({ hasTouch: true });
const submitSection = async (page: Page) => {
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Submit/ })
    .click();
  await expect(page.getByRole('button', { name: 'Submit', exact: true })).toHaveCount(0); // the review has no Submit
};
/** A finished section (0 of 12, red) and a second attempt left in progress. */
async function twoSessions(page: Page) {
  await page.goto('/');
  await oneSection(page);
  await page
    .locator('.original')
    .locator('.start-bar')
    .getByRole('button', { name: /^Start/ })
    .click();
  await submitSection(page);
  await page.goto('/');
  await page.getByRole('button', { name: /^Start Practice|^Start a New Attempt/ }).click();
  await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await page.goto('/#sessions');
}

test('session pills have a visible round edge: In Progress in blue, a score coloured by how well it went', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await twoSessions(page);
  const going = page.locator('.badge.pill.going'),
    low = page.locator('.badge.pill.low');
  await expect(going.first()).toHaveText('In Progress');
  await expect(low.first()).toHaveText('0 / 12 correct');
  for (const pill of [going.first(), low.first()]) {
    const s = await pill.evaluate(e => {
      const c = getComputedStyle(e);
      return { width: parseFloat(c.borderTopWidth), style: c.borderTopStyle, radius: parseFloat(c.borderTopLeftRadius) };
    });
    expect(s.width).toBeGreaterThanOrEqual(1); // an edge you can see, also on a selected row
    expect(s.style).toBe('solid');
    expect(s.radius).toBeGreaterThan(10); // round
  }
  const edge = (p: ReturnType<Page['locator']>) => p.evaluate(e => getComputedStyle(e).borderTopColor);
  expect(await edge(going.first())).not.toBe(await edge(low.first()));
});

test('the delete dialog lists each session on a row with its pill, and its two buttons sit side by side, equal, on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await twoSessions(page);
  await page.getByRole('button', { name: 'Select Sessions' }).click();
  await page.getByRole('checkbox', { name: /Select all/ }).check();
  await page.getByRole('button', { name: /^Delete \d/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete sessions' });
  const rows = dialog.locator('.delete-list li');
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator('.badge.pill')).toBeVisible();
  const [keep, remove] = await Promise.all([
    dialog.getByRole('button', { name: 'Keep Sessions' }).boundingBox(),
    dialog.getByRole('button', { name: /^Delete 2 Sessions/ }).boundingBox(),
  ]);
  expect(Math.abs(keep!.y - remove!.y)).toBeLessThan(2); // one row
  expect(Math.abs(keep!.width - remove!.width)).toBeLessThan(2); // the same width
  expect(remove!.height).toBeLessThan(50); // the name is on one line
});

for (const width of [540, 390])
  test(`the GRE writing start bar is laid out like a section's bar at ${width} px: the title above, two equal buttons side by side`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await oneSection(page);
    await page
      .locator('.original')
      .getByRole('button', { name: /^Writing, Issue Essay/ })
      .click();
    const bar = page.locator('.original .start-bar'),
      untimed = bar.getByRole('button', { name: /^Write .+ untimed$/i }),
      timed = bar.getByRole('button', { name: /^Write .+ timed$/i });
    const [a, b, t] = await Promise.all([untimed.boundingBox(), timed.boundingBox(), bar.locator('strong').boundingBox()]);
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(2); // side by side
    expect(Math.abs(a!.width - b!.width)).toBeLessThan(2); // equal
    expect(t!.y + t!.height).toBeLessThanOrEqual(a!.y + 1); // under the title
  });

for (const width of [390, 1280])
  test(`the calculator icon is large and exactly centred in its button at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await oneSection(page);
    await page
      .locator('.original')
      .locator('.start-bar')
      .getByRole('button', { name: /^Start/ })
      .click();
    const button = page.getByRole('button', { name: 'Calculator' });
    const [b, i] = await Promise.all([button.boundingBox(), button.locator('svg').boundingBox()]);
    expect(i!.width).toBeGreaterThanOrEqual(24);
    expect(Math.abs(b!.x + b!.width / 2 - (i!.x + i!.width / 2))).toBeLessThan(1);
    expect(Math.abs(b!.y + b!.height / 2 - (i!.y + i!.height / 2))).toBeLessThan(1);
  });

for (const width of [390, 1280])
  test(`Resume and Review sit at the row's right edge, the same width, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await twoSessions(page);
    await expect(page.locator('.sessions .session-row')).toHaveCount(2);
    const m = await page.locator('.sessions .session-row').evaluateAll(rows =>
      rows.map(r => {
        const b = r.querySelector('button')!.getBoundingClientRect(),
          box = r.getBoundingClientRect(),
          pad = parseFloat(getComputedStyle(r).paddingRight);
        return { name: r.querySelector('button')!.textContent, gap: Math.round(box.right - pad - b.right), width: Math.round(b.width) };
      }),
    );
    expect(m.map(x => x.name).sort()).toEqual(['Resume', 'Review']);
    for (const x of m) expect(Math.abs(x.gap), x.name!).toBeLessThan(2); // on the right edge, whatever the status beside it
    expect(m[0].width).toBe(m[1].width);
  });

test('on a phone a session row is divided vertically: the details and status at the left, Resume or Review at the right, centred on the row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await twoSessions(page);
  await expect(page.locator('.sessions .session-row')).toHaveCount(2);
  const m = await page.locator('.sessions .session-row').evaluateAll(rows =>
    rows.map(r => {
      const row = r.getBoundingClientRect(),
        b = r.querySelector('button')!.getBoundingClientRect(),
        text = r.querySelector('div')!.getBoundingClientRect(),
        pill = r.querySelector('.badge')!.getBoundingClientRect();
      return {
        centred: Math.abs((b.top + b.bottom) / 2 - (row.top + row.bottom) / 2) < 8,
        apart: text.right <= b.left + 1 && pill.right <= b.left + 1,
        short: row.height < 150,
      };
    }),
  );
  for (const x of m) expect(x).toEqual({ centred: true, apart: true, short: true });
});

for (const width of [390, 360])
  test(`Settings' tabs (General, Backups, Offline Access, Updates) are on one line at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/#settings');
    const tabs = page.getByRole('navigation', { name: 'Settings' }).getByRole('button');
    await expect(tabs).toHaveCount(4);
    const boxes = await tabs.evaluateAll(bs =>
      bs.map(b => {
        const r = b.getBoundingClientRect();
        return { top: Math.round(r.top), right: Math.round(r.right) };
      }),
    );
    expect(new Set(boxes.map(b => b.top)).size).toBe(1);
    expect(Math.max(...boxes.map(b => b.right))).toBeLessThanOrEqual(width);
  });

test('My Sessions has the shorter description', async ({ page }) => {
  await page.goto('/#sessions');
  await expect(page.locator('.lede')).toHaveText('Everything you have started, newest first.');
});

test('no "Saved automatically" note under the GRE or IELTS essay box', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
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
  await expect(page.getByRole('textbox', { name: 'Your Essay' })).toBeVisible();
  await expect(page.getByText(/Saved automatically/)).toHaveCount(0);
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Writing' }).click();
  await page
    .locator('.ielts-board')
    .getByRole('button', { name: /^Start/ })
    .click();
  await expect(page.locator('.focus-bar')).toBeVisible();
  await expect(page.getByText(/Saved automatically/)).toHaveCount(0);
});

for (const [name, url] of [
  ['IELTS', '/#ielts'],
  ['GRE', '/'],
] as const)
  test(`the last Recent Practice row clears the pinned bar at the bottom of the ${name} page on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    if (name === 'GRE') await twoSessions(page);
    else {
      // two IELTS sessions: a whole Reading test left in progress and a Listening part
      await page.goto('/#ielts');
      for (const [skill, choice] of [
        ['Reading', 'Passage 1'],
        ['Listening', 'Part 1'],
      ]) {
        await page
          .getByRole('group', { name: 'Tests by skill' })
          .getByRole('button', { name: `Test 1 ${skill}` })
          .click();
        await page
          .locator('.ielts-board')
          .getByRole('group', { name: `Test 1 ${skill}` })
          .getByRole('button', { name: choice, exact: true })
          .click();
        await page
          .locator('.ielts-board')
          .getByRole('button', { name: /^Start/ })
          .click();
        await page.waitForTimeout(600);
        await page.goto('/#ielts');
        await page.reload();
      }
    }
    await page.goto(url);
    await page.reload(); // from a hash address, goto alone only changes the view
    await expect(page.locator('.original .start-bar').first()).toBeVisible();
    await expect(page.locator('.session-row').first()).toBeAttached(); // the list is loaded before the page is scrolled to its end
    await page.waitForTimeout(500);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const bar = document.querySelector('.original .start-bar')!.getBoundingClientRect(),
        last = [...document.querySelectorAll('.session-row, .see-all')].pop()!.getBoundingClientRect();
      return { barTop: Math.round(bar.top), lastBottom: Math.round(last.bottom) };
    });
    expect(m.lastBottom, 'the last row ends above the pinned bar').toBeLessThanOrEqual(m.barTop);
  });

test('the selection bar on a phone is two even rows: select-all and the count, then Cancel and Delete the same width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await twoSessions(page);
  await page.getByRole('button', { name: 'Select Sessions' }).click();
  await page.getByRole('checkbox', { name: /Select all/ }).check();
  const bar = page.getByRole('group', { name: 'Delete sessions' });
  const [all, count, cancel, del, box] = await Promise.all([
    bar.locator('.pick-all').boundingBox(),
    bar.locator('.pick-count').boundingBox(),
    bar.getByRole('button', { name: 'Cancel' }).boundingBox(),
    bar.getByRole('button', { name: /^Delete/ }).boundingBox(),
    bar.boundingBox(),
  ]);
  expect(Math.abs(all!.y + all!.height / 2 - (count!.y + count!.height / 2))).toBeLessThan(4); // row one: checkbox and count level
  expect(count!.x + count!.width).toBeGreaterThan(box!.x + box!.width - 20); // the count at the right edge
  expect(Math.abs(cancel!.y - del!.y)).toBeLessThan(2); // row two: side by side
  expect(Math.abs(cancel!.width - del!.width)).toBeLessThan(2); // the same width
  expect(cancel!.x).toBeLessThan(box!.x + 20); // filling the bar from edge to edge
  expect(del!.x + del!.width).toBeGreaterThan(box!.x + box!.width - 20);
});

test('the GRE and IELTS essay screens have no Copy buttons', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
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
  await expect(page.getByRole('textbox', { name: 'Your Essay' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Copy/ })).toHaveCount(0);
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Writing' }).click();
  await page
    .locator('.ielts-board')
    .getByRole('button', { name: /^Start/ })
    .click();
  await expect(page.getByRole('textbox').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Copy/ })).toHaveCount(0);
});

test('See All Sessions looks the same on the IELTS page as on the GRE page: full width, centred, the same gap under the list', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await twoSessions(page); // a GRE session
  const measure = () =>
    page.evaluate(() => {
      const b = document.querySelector('.see-all')!.getBoundingClientRect(),
        list = document.querySelector('.sessions')!.getBoundingClientRect(),
        main = (document.querySelector('.library, .ielts-hub') as HTMLElement).getBoundingClientRect();
      return {
        gap: Math.round(b.top - list.bottom),
        width: Math.round(b.width),
        full: Math.round(main.width),
        centre: getComputedStyle(document.querySelector('.see-all')!).textAlign,
      };
    });
  await page.goto('/');
  await page.reload();
  await expect(page.locator('.see-all')).toBeVisible();
  const gre = await measure();
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Reading' }).click();
  await page
    .locator('.ielts-board')
    .getByRole('button', { name: /^Start/ })
    .click();
  await page.waitForTimeout(600);
  await page.goto('/#ielts');
  await page.reload();
  await expect(page.locator('.see-all')).toBeVisible();
  const ielts = await measure();
  expect(ielts.gap).toBe(gre.gap);
  expect(ielts.width).toBe(ielts.full);
  expect(ielts.centre).toBe('center');
  expect(gre.width).toBe(gre.full);
});
