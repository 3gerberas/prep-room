import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** The library's own descriptors (the real ones or the sample's placeholders), so the spec quotes none of them. */
const library = process.env.PREP_CONTENT || 'content';
const bands = JSON.parse(readFileSync(new URL(`../../../${library}/ielts-band-descriptors.json`, import.meta.url), 'utf8'));
const names = (skill: string) => bands[skill].map((c: { name: string }) => c.name);
const row = (skill: string, band: string) => `${band} ${bands[skill].find((r: string[]) => r[0] === band)[1]}`;

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const cut = (page: Page) =>
  page
    .locator('.bands-page')
    .locator('button, th, td')
    .evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));
const openBands = async (page: Page) => {
  await page.goto('/#ielts');
  await page.getByRole('button', { name: 'Band Descriptors' }).click();
  await expect(page.getByRole('heading', { name: 'Band Descriptors', level: 1 })).toBeVisible();
};
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });

test("the Band Descriptors tile over the books' panel opens the page, and both ways back work", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  const button = (await page.getByRole('button', { name: 'Band Descriptors', exact: true }).boundingBox())!,
    board = (await page.locator('.ielts-board').boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual(board.y); // above the panel (the user, 2026-12-05)
  await expect(page.getByRole('button', { name: 'Band Descriptors', exact: true })).toHaveAccessibleDescription(
    'What examiners look for at each band, skill by skill.',
  );
  await page.getByRole('button', { name: 'Band Descriptors' }).click();
  await expect(page).toHaveURL(/#ielts-bands$/);
  await expect(page).toHaveTitle('Band Descriptors · Prep Room');
  await expect(page.getByRole('button', { name: 'IELTS', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.ielts-hub')).toHaveCount(0);
  await page.getByRole('button', { name: '← IELTS' }).click();
  await expect(page.getByRole('group', { name: 'Tests by skill' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Band Descriptors', level: 1 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Band Descriptors', level: 1 })).toBeVisible();
});

test('opens on Writing Task 2 band 7, changes by skill, task and band, and remembers them', async ({ page }) => {
  await openBands(page);
  for (const name of ['Writing', 'Task 2', '7.0']) await expect(radio(page, name)).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.criterion h2')).toHaveText(names('task2'));
  await expect(page.locator('.criterion').first().locator('li').first()).toHaveText(bands.task2[0].bands['7'][0]);
  await radio(page, 'Task 1').click();
  await expect(page.locator('.criterion h2').first()).toHaveText(bands.task1[0].name);
  await expect(page.locator('.source')).toContainText('Academic Task 1.');
  await radio(page, '6.0').click();
  await expect(page.locator('.criterion').first()).toContainText(bands.task1[0].bands['6'][0]);
  await radio(page, 'Speaking').click();
  await expect(page.locator('.criterion h2')).toHaveText(names('speaking'));
  await expect(radio(page, '6.0')).toHaveAttribute('aria-checked', 'true'); // the band stays as you change skill
  await page.reload();
  await expect(radio(page, 'Speaking')).toHaveAttribute('aria-checked', 'true');
  await expect(radio(page, '6.0')).toHaveAttribute('aria-checked', 'true');
  await radio(page, 'Writing').click();
  await expect(radio(page, 'Task 1')).toHaveAttribute('aria-checked', 'true');
});

test('Listening and Reading show the score table and no band buttons', async ({ page }) => {
  await openBands(page);
  await radio(page, 'Listening').click();
  await expect(page.getByRole('radiogroup', { name: 'Band' })).toHaveCount(0);
  await expect(page.locator('.convert tbody tr')).toHaveCount(9);
  await expect(page.getByRole('row', { name: row('listening', '7.0') })).toBeVisible();
  await radio(page, 'Reading').click();
  await expect(page.getByRole('row', { name: row('reading', '7.0') })).toBeVisible();
  await expect(page.locator('.source')).toContainText('Your results in Prep Room stay raw scores.');
});

test('the arrow keys move along a row of choices, and Tab stops once in each', async ({ page }) => {
  await openBands(page);
  await radio(page, 'Writing').focus();
  await page.keyboard.press('Tab');
  await expect(radio(page, 'Task 2')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(radio(page, '7.0')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(radio(page, '6.0')).toBeFocused();
  await expect(radio(page, '6.0')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('End');
  await expect(radio(page, '5.0')).toBeFocused();
});

for (const width of [1920, 1280, 820, 641, 540, 390, 320]) {
  test(`fits ${width} px wide: no sideways scrolling and nothing cut off`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width < 500 ? 740 : 900 });
    await page.goto('/#ielts');
    await expect(page.getByRole('button', { name: 'Band Descriptors' })).toBeInViewport();
    expect(await sideways(page)).toBe(0);
    await page.screenshot({ path: info.outputPath(`ielts-${width}.png`) });
    await page.getByRole('button', { name: 'Band Descriptors' }).click();
    for (const skill of ['Listening', 'Reading', 'Writing', 'Speaking']) {
      await radio(page, skill).click();
      expect(await sideways(page), skill).toBe(0);
      expect(await cut(page), skill).toEqual([]);
      // Once the fade has run, only the chosen skill is filled.
      const fills = () =>
        page
          .getByRole('radiogroup', { name: 'Skill' })
          .getByRole('radio')
          .evaluateAll(els =>
            els
              .filter(e => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)')
              .map(e => `${e.textContent} ${getComputedStyle(e).backgroundColor}`),
          );
      await page.mouse.move(0, 0);
      await expect.poll(fills).toEqual([`${skill} rgb(35, 66, 166)`]);
      await page.screenshot({ path: info.outputPath(`${skill.toLowerCase()}-${width}.png`), animations: 'disabled' });
    }
    await radio(page, 'Writing').click();
    await radio(page, 'Task 1').click();
    for (const band of ['9.0', '8.0', '7.0', '6.0', '5.0']) {
      await radio(page, band).click();
      expect(await sideways(page), band).toBe(0);
    }
    // The last line of the page clears the bar at the foot of a narrow window.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const note = (await page.locator('.source').boundingBox())!,
      bar = width <= 820 ? (await page.locator('.sidebar').boundingBox())!.y : page.viewportSize()!.height;
    expect(note.y + note.height).toBeLessThanOrEqual(bar);
  });
}

test('on a phone the Task 1 / Task 2 choice spans the card in two equal halves, 15 rem on a computer (2026-12-08)', async ({ page }) => {
  for (const width of [1280, 540, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await openBands(page);
    const seg = (await page.getByRole('radiogroup', { name: 'Writing Task' }).boundingBox())!,
      card = (await page.locator('.bands-card').boundingBox())!;
    const [a, b] = [(await radio(page, 'Task 1').boundingBox())!, (await radio(page, 'Task 2').boundingBox())!];
    if (width <= 640) {
      expect(Math.round(seg.width), `${width}: as wide as the card's content`).toBeGreaterThan(card.width - 60);
      expect(Math.abs(seg.x + seg.width - (card.x + card.width - (seg.x - card.x))), `${width}: even edges`).toBeLessThan(2);
    } else expect(Math.round(seg.width)).toBe(240);
    expect(Math.abs(a.width - b.width), `${width}: two equal halves`).toBeLessThan(2);
    expect(await sideways(page)).toBe(0);
  }
});
