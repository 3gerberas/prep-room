import { test, expect } from '@playwright/test';
import { oneSection } from './helpers';

/**
 * iPhone Safari lifts a formula above the words around it when the formula has vertical padding (checked on an iPhone, 2026-11-09);
 * Chromium does not show it, so this test pins the cause: inline math is plain inline math.
 */
test('inline math has no vertical padding, margin or overflow, so every browser keeps it on the text baseline', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await oneSection(page);
  await page.locator('.original').getByRole('button', { name: 'Start Practice' }).click();
  await page.getByRole('button', { name: /^Question 2,/ }).click();
  await expect(page.getByText('Question 2 of 12')).toBeVisible();
  const inline = await page.evaluate(() =>
    [...document.querySelectorAll('.desk-question .rich math:not([display="block"])')].map(m => {
      const c = getComputedStyle(m);
      return {
        text: m.textContent!.trim().slice(0, 12),
        padding: [c.paddingTop, c.paddingBottom],
        margin: [c.marginTop, c.marginBottom],
        overflow: [c.overflowX, c.overflowY],
      };
    }),
  );
  expect(inline.length).toBeGreaterThanOrEqual(3); // "n", "7 to the n" and "7 to the 8 times 7 to the n"
  for (const m of inline) {
    expect(m.padding, m.text).toEqual(['0px', '0px']);
    expect(m.margin, m.text).toEqual(['0px', '0px']);
    expect(m.overflow, m.text).toEqual(['visible', 'visible']);
  }
});

test('a formula too wide for its column becomes a scroll block on its own line, and goes back to inline when the column widens', async ({
  page,
}) => {
  await page.goto('/#library');
  await expect(page.getByRole('heading', { name: 'GRE', exact: true })).toBeVisible();
  const devServer = await page.evaluate(
    async () => (await fetch('/src/components/mathFit.ts')).headers.get('content-type')?.includes('javascript') ?? false,
  );
  test.skip(!devServer, 'This test loads the fitter through the development server (npm run dev); a packaged build does not serve it.');
  const result = await page.evaluate(async () => {
    const where = '/src/components/mathFit.ts';
    const { fitMath } = await import(/* @vite-ignore */ where);
    const terms = Array.from({ length: 40 }, (_, i) => `<mn>${i + 100}</mn>`).join('<mo>+</mo>');
    document.body.innerHTML = `<div class="rich" id="column" style="width:200px;font-size:19px">The sum <math id="short"><mi>n</mi></math> equals <math id="long"><mrow>${terms}</mrow></math> exactly.</div>`;
    const column = document.getElementById('column')!,
      long = document.getElementById('long')!,
      short = document.getElementById('short')!;
    const stop = fitMath(column);
    const narrow = [short.getAttribute('display'), long.getAttribute('display')];
    column.style.width = '3000px';
    await new Promise(done => setTimeout(done, 200));
    const wide = [short.getAttribute('display'), long.getAttribute('display')];
    column.style.width = '200px';
    await new Promise(done => setTimeout(done, 200));
    const narrowAgain = [short.getAttribute('display'), long.getAttribute('display')];
    stop();
    return { narrow, wide, narrowAgain, sideways: column.scrollWidth - column.clientWidth };
  });
  expect(result.narrow).toEqual([null, 'block']); // the short formula stays in the line, the long one gets its own scroll box
  expect(result.wide).toEqual([null, null]); // room again: both are inline
  expect(result.narrowAgain).toEqual([null, 'block']);
  expect(result.sideways, 'the column itself does not overflow').toBeLessThanOrEqual(0);
});
