import { test, expect } from '@playwright/test';
import { original, randomMix } from './helpers';

test('Continue Where You Left Off sits under the Practice heading and its description, above the source list', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('radio').first().check();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to GRE' }).click();
  const heading = (await page.getByRole('heading', { name: 'GRE', exact: true }).boundingBox())!,
    lede = (await page.locator('.library > .lede').boundingBox())!;
  const card = (await page.locator('.continue').boundingBox())!,
    source = (await page.locator('.lib-body').boundingBox())!;
  expect(card.y).toBeGreaterThan(lede.y + lede.height);
  expect(card.y - (lede.y + lede.height)).toBeLessThan(24); // close to the description, not floating away
  expect(card.y + card.height).toBeLessThan(source.y);
  expect(lede.y).toBeGreaterThan(heading.y);
});

test('every page shows its saved note in the bottom-left corner, and the sidebar has no extra note', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Everything stays on this device')).toHaveCount(0);
  const view = page.viewportSize()!;
  for (const tab of ['GRE', 'My Sessions', 'Progress']) {
    // IELTS and Settings show no saved note of their own
    await page.getByRole('button', { name: tab, exact: true }).click();
    const note = (await page.locator('.save:visible').boundingBox())!;
    expect(note.x, tab).toBeLessThan(40);
    expect(note.y + note.height, tab).toBeGreaterThan(view.height - 60);
  }
});

test('the saved note sits at the bottom-left of a question screen, clear of Back and Next', async ({ page }) => {
  await page.goto('/');
  await randomMix(page);
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
  const note = (await page.locator('.save:visible').boundingBox())!,
    back = (await page.getByRole('button', { name: /Back$/ }).boundingBox())!;
  expect(note.x).toBeLessThan(40);
  expect(note.y).toBeGreaterThanOrEqual(back.y + back.height);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('every tab fits the screen and the tab bar stays reachable', async ({ page }) => {
    await page.goto('/');
    for (const tab of ['GRE', 'IELTS', 'My Sessions', 'Progress', 'Settings']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      expect(widths[0], tab).toBeLessThanOrEqual(widths[1]);
    }
    await expect(page.locator('.sidebar')).toBeInViewport();
  });

  test('the saved note is not drawn on a phone, on pages or on a question screen, yet stays for screen readers', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.library .save')).toHaveText('Saved on this device');
    expect((await page.locator('.library .save').boundingBox())!.width).toBeLessThanOrEqual(2);
    await randomMix(page);
    await page.getByRole('button', { name: '5', exact: true }).click();
    await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
    await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
    expect((await page.locator('.focus-actions .save').boundingBox())!.width).toBeLessThanOrEqual(2);
    const strip = (await page.locator('.desk-strip').boundingBox())!;
    expect(strip.height).toBeLessThan(150); // no spare row reserved for the note
  });

  test('nothing sits under the iPhone home bar: the tab bar and the Back and Next buttons stay above it', async ({ page }) => {
    await expect(async () => {
      await page.goto('/');
    }).toPass();
    expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain('viewport-fit=cover');
    const homeBar = 34; // what an iPhone reserves; the app reads it from the system, here it is simulated
    const simulate = () => page.evaluate(px => document.documentElement.style.setProperty('--safe-bottom', px + 'px'), homeBar);
    await simulate();
    const height = page.viewportSize()!.height;
    for (const label of await page.locator('.nav-short').all())
      expect((await label.boundingBox())!.y + (await label.boundingBox())!.height).toBeLessThanOrEqual(height - homeBar);
    await expect(page.locator('.nav-short')).toHaveText(['GRE', 'IELTS', 'Sessions', 'Progress', 'Settings']);
    await randomMix(page);
    await page.getByRole('button', { name: '5', exact: true }).click();
    await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
    await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
    await simulate();
    for (const name of [/Back$/, /^Next/]) {
      const box = (await page.getByRole('button', { name }).last().boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(height - homeBar);
    }
  });

  test('the area tabs are compact and an empty saved list draws no stray line', async ({ page }) => {
    await page.goto('/');
    await randomMix(page);
    expect((await page.locator('.area-tabs button').first().boundingBox())!.height).toBeLessThan(64);
    await expect(page.getByRole('heading', { name: 'Recent Practice' })).toBeVisible(); // nothing practised yet
    await expect(page.locator('ul.sessions')).toBeHidden();
  });

  test('the Start bar is one slim row across the whole screen, above the tab bar', async ({ page }) => {
    await page.goto('/');
    await randomMix(page);
    const bar = (await page.locator('.setup-card .start-bar').boundingBox())!,
      tabs = (await page.locator('.sidebar').boundingBox())!,
      view = page.viewportSize()!;
    expect(bar.x).toBe(0);
    expect(bar.width).toBe(view.width);
    expect(bar.height).toBeLessThan(72);
    expect(Math.abs(bar.y + bar.height - tabs.y)).toBeLessThanOrEqual(1); // flush against the tab bar, no gap
    await expect(page.getByRole('button', { name: 'Start Practice', exact: true })).toBeVisible();
  });

  test('the Start bar stays flush with the tab bar when the iPhone home-bar space is added', async ({ page }) => {
    await page.goto('/');
    await randomMix(page);
    for (const homeBar of [0, 34]) {
      await page.evaluate(px => document.documentElement.style.setProperty('--safe-bottom', px + 'px'), homeBar);
      await expect(async () => {
        const bar = (await page.locator('.setup-card .start-bar').boundingBox())!,
          tabs = (await page.locator('.sidebar').boundingBox())!;
        expect(Math.abs(bar.y + bar.height - tabs.y), `home bar ${homeBar}px`).toBeLessThanOrEqual(1);
        expect(tabs.y + tabs.height).toBeCloseTo(page.viewportSize()!.height, 0);
      }).toPass();
    }
  });

  test('the source list is a flat sheet: square rows, the chosen source marked, Escape closes it', async ({ page }) => {
    await page.goto('/');
    await page.locator('.source-pick > summary').click();
    const chosen = page.getByRole('group', { name: 'Question Source' }).getByRole('button', { name: 'Tests', exact: true }); // while picking a set, the tests are one entry
    expect(await chosen.evaluate(b => getComputedStyle(b).borderRadius)).toBe('0px');
    expect(await chosen.evaluate(b => getComputedStyle(b).borderLeftWidth)).toBe('0px'); // no coloured bar; the tint and the tick mark the choice
    const box = page.locator('.source-pick');
    expect(await box.evaluate(d => getComputedStyle(d).borderBottomLeftRadius)).toBe('0px'); // open: the box and the list meet in a square joint, with no notch
    expect(await box.evaluate(d => getComputedStyle(d).borderBottomRightRadius)).toBe('0px');
    await page.keyboard.press('Escape');
    expect(await box.evaluate(d => getComputedStyle(d).borderBottomLeftRadius)).toBe('14px'); // closed: the corners are round again, as the Study page's contents box (2026-12-06)
    await expect(page.locator('.source-pick')).not.toHaveAttribute('open', '');
    await expect(page.locator('.source-pick > summary')).toBeFocused();
  });

  test('with a section in progress, the two Start bar buttons share one row and the bar stays slim', async ({ page }) => {
    await page.goto('/');
    await (await original(page)).getByRole('button', { name: 'Start Practice' }).click();
    await page.getByRole('radio').first().check();
    await page.getByRole('button', { name: 'Back to GRE' }).click();
    const bar = page.locator('.original .start-bar');
    const [a, b] = [
      await bar.getByRole('button', { name: 'Start a New Attempt' }).boundingBox(),
      await bar.getByRole('button', { name: 'Resume Practice' }).boundingBox(),
    ];
    expect(Math.abs(a!.y - b!.y)).toBeLessThanOrEqual(1);
    expect((await bar.boundingBox())!.height).toBeLessThan(115);
  });
});
