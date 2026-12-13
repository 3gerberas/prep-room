import { expect, test, type Page } from '@playwright/test';
import { oneSection } from './helpers';
import { open } from './ielts-helpers';

/** Regression cases from the desktop keyboard audit of 2026-11-21 (docs/audits/full-desktop-keyboard-audit-20261121.md). */

const count = (p: Page, n: number, total = 40) => expect(p.locator('.desk-count')).toHaveText(`Question ${n} of ${total}`);
const goTo = async (p: Page, n: number) => {
  await p
    .locator('.strip-nums')
    .getByRole('button', { name: new RegExp(`^Question ${n},`) })
    .click();
  await p.locator('.desk').focus();
};
const tabTo = async (p: Page, browserName: string, target: ReturnType<Page['locator']>) => {
  const forward = browserName === 'webkit' ? 'Alt+Tab' : 'Tab',
    back = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';
  // Firefox goes on from the control last clicked and does not wrap round to the top, so a control before it is reached by going back (audit T4, 2026-12-12).
  for (const key of [forward, back])
    for (let i = 0; i < 150; i++) {
      if (await target.evaluate(e => e === document.activeElement)) return;
      await p.keyboard.press(key);
    }
  await expect(target).toBeFocused();
};
async function startVerbalSecondHard(page: Page) {
  await page.goto('/');
  await oneSection(page);
  await page
    .locator('.original')
    .getByRole('button', { name: /^Verbal, Second · Hard,/ })
    .click();
  await oneSection(page);
  await page.locator('.original').getByRole('button', { name: 'Start Practice', exact: true }).click();
}

test.describe('held keys count once (K2, K3)', () => {
  test('a held M marks once', async ({ page }) => {
    await startVerbalSecondHard(page);
    await page.locator('.desk-count').click();
    await page.keyboard.down('m');
    for (let i = 0; i < 5; i++) await page.keyboard.down('m');
    await page.keyboard.up('m');
    await expect(page.locator('.mark')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a held number key picks a multiple-select answer once', async ({ page }) => {
    await startVerbalSecondHard(page);
    const box = page.locator('.desk-question input[type="checkbox"]').first();
    for (let i = 0; i < 15 && (await box.count()) === 0; i++) await page.getByRole('button', { name: /Next/ }).click();
    await expect(box).toBeVisible();
    await page.locator('.desk-count').click();
    await page.keyboard.down('1');
    for (let i = 0; i < 5; i++) await page.keyboard.down('1');
    await page.keyboard.up('1');
    await expect(box).toBeChecked();
  });
});

test('Command-plus is the browser zoom and does not zoom the diagram too (K4)', async ({ page }) => {
  await page.goto('/');
  await oneSection(page);
  await page.locator('.original').getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.locator('.figure-frame').first().click();
  const fit = page.getByRole('button', { name: 'Fit to Screen' });
  await expect(fit).toHaveText('100%');
  await page.keyboard.press('ControlOrMeta+=');
  await expect(fit).toHaveText('100%');
  await page.keyboard.press('=');
  await expect(fit).not.toHaveText('100%');
});

test('the speed control is a radio group for the keyboard (K5)', async ({ page, browserName }) => {
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Speaking' }).click();
  await page.getByRole('button', { name: 'Start Speaking', exact: true }).click();
  await page.getByRole('button', { name: 'Voice', exact: true }).click();
  const normal = page.getByRole('radio', { name: 'Normal', exact: true }),
    slow = page.getByRole('radio', { name: 'Slow', exact: true });
  await tabTo(page, browserName, normal);
  await page.keyboard.press('ArrowRight');
  await expect(slow).toHaveAttribute('aria-checked', 'true');
  await expect(slow).toBeFocused();
  await page.keyboard.press('Home');
  await expect(normal).toHaveAttribute('aria-checked', 'true');
});

/** A session saved and left, so the pinned Start bar has its two-action (taller) form. */
async function leaveSessionBehind(page: Page, view: 'Library' | 'IELTS Hub') {
  if (view === 'Library') {
    await page.goto('/');
    await oneSection(page);
    await page
      .locator('.original')
      .getByRole('button', { name: /^Quantitative, Second · Medium,/ })
      .click();
    await oneSection(page);
    await page.locator('.original').getByRole('button', { name: 'Start Practice', exact: true }).click();
    await page.locator('.desk-question label.choice, .desk-question input').first().click();
    await expect(page.getByText(/Saved on this device/).first()).toBeAttached();
    await page.getByRole('button', { name: /Back to GRE/ }).click();
  } else {
    await open(page, 1, 0, true);
    await page.locator('.desk input').first().fill('x');
    await expect(page.getByText(/Saved on this device/).first()).toBeAttached();
    await page.getByRole('button', { name: /Back to IELTS/ }).click();
  }
}

for (const width of [820, 700])
  for (const resumed of [false, true])
    for (const view of ['Library', 'IELTS Hub', 'Retry Questions'] as const) {
      if (resumed && view === 'Retry Questions') continue;
      test(`${view}${resumed ? ' with a saved session' : ''}: a focused control is wholly clear of the fixed bars at ${width} wide (K1)`, async ({
        page,
        browserName,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        if (resumed) await leaveSessionBehind(page, view as 'Library' | 'IELTS Hub');
        await page.setViewportSize({ width, height: 800 });
        let target;
        if (view === 'Library') {
          await page.goto('/');
          await oneSection(page);
          await page
            .locator('.original')
            .getByRole('button', { name: /^Quantitative, Second · Medium,/ })
            .click();
          target = page.locator('.original').getByRole('button', { name: /^Quantitative, Second · Medium,/ });
        } else if (view === 'IELTS Hub') {
          await page.goto('/#ielts');
          if (resumed) {
            await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Reading' }).click();
            await page
              .getByRole('group', { name: 'Passages', exact: true })
              .getByRole('button', { name: 'Whole Test', exact: true })
              .click();
          }
          target = page.getByRole('group', { name: 'Passages', exact: true }).getByRole('button', { name: 'Whole Test', exact: true });
        } else {
          await page.goto('/#progress');
          await page.getByRole('button', { name: 'Retry Questions', exact: true }).click();
          target = page.getByRole('button', { name: 'Up to 5', exact: true });
        }
        await page.evaluate(() => {
          (document.activeElement as HTMLElement | null)?.blur();
          scrollTo(0, 0);
        });
        await tabTo(page, browserName, target);
        await page.waitForTimeout(750);
        const covered = await target.evaluate(el => {
          const r = el.getBoundingClientRect();
          return [r.top + 2, r.top + r.height / 2, r.bottom - 2].filter(y => {
            const hit = document.elementFromPoint(r.x + r.width / 2, y);
            return !hit || !(el.contains(hit) || hit.contains(el));
          });
        });
        expect(covered).toEqual([]);
      });
    }

test.describe('Reading keys', () => {
  for (const [key, start, next, last] of [
    ['ArrowRight', 1, 2, 3],
    ['ArrowDown', 1, 2, 3],
    ['ArrowLeft', 7, 6, 5],
    ['ArrowUp', 7, 6, 5],
  ] as const) {
    test(`${key} twice moves across typed questions without the answer box taking the key (R3)`, async ({ page }) => {
      await open(page, 1, 0, true);
      await goTo(page, start);
      await page.keyboard.press(key);
      await count(page, next);
      await page.keyboard.press(key);
      await count(page, last);
    });
  }

  for (const key of ['ArrowRight', 'ArrowDown']) {
    test(`${key} twice moves across drop-down questions without opening one (R3)`, async ({ page }) => {
      await open(page, 1, 0, true);
      await goTo(page, 8);
      await page.keyboard.press(key);
      await count(page, 9);
      await page.keyboard.press(key);
      await count(page, 10);
      await expect(page.getByRole('listbox')).toHaveCount(0);
    });
  }

  test('arrows from the number strip keep working on the desk (R3)', async ({ page }) => {
    await open(page, 1, 0, true);
    await page
      .locator('.strip-nums')
      .getByRole('button', { name: /^Question 1,/ })
      .focus();
    await page.keyboard.press('ArrowRight');
    await count(page, 2);
    await page.keyboard.press('ArrowRight');
    await count(page, 3);
  });

  test('after picking an answer in a drop-down, Right still moves on and Down still opens the list', async ({ page }) => {
    await open(page, 1, 1, true);
    await page.locator('[data-q="8"] .match-blank').click();
    await page.getByRole('option', { name: 'T', exact: true }).click();
    await expect(page.locator('[data-q="8"] .match-blank')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowRight');
    await count(page, 9, 13);
  });

  test('Mark after looking at a summary drop-down flags that question (R1)', async ({ page }) => {
    await open(page, 1, 3, true);
    const pick = page.locator('.gap .match-blank').first();
    await expect(pick).toHaveAttribute('aria-label', /Question 31/);
    await pick.click();
    await page.keyboard.press('Escape');
    await page.locator('.mark').click();
    await expect(page.locator('.strip-nums').getByRole('button', { name: /^Question 31,/ })).toHaveClass(/marked/);
  });

  test('M inside an open answer list marks nothing (R2)', async ({ page }) => {
    await open(page, 1, 1, true);
    await page.locator('[data-q="8"] .match-blank').click();
    await expect(page.getByRole('listbox')).toBeFocused();
    await page.keyboard.press('m');
    await expect(page.locator('.strip-nums button.marked')).toHaveCount(0);
  });
});
