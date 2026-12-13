import { test, expect, type Page } from '@playwright/test';
import { chooseCollection, chooseSource, oneSection } from './helpers';

/** Where each equation's marks sit on screen: the box without the breathing room added around it. */
async function equationBoxes(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.desk-question .rich math')]
      .filter(m => !m.parentElement?.closest('math'))
      .map(m => {
        const r = m.getBoundingClientRect(),
          c = getComputedStyle(m);
        return {
          display: c.display,
          top: r.top + parseFloat(c.paddingTop),
          bottom: r.bottom - parseFloat(c.paddingBottom),
          clipped: c.overflowX !== 'visible' && m.scrollHeight > m.clientHeight + 1,
        }; // only a scroll box can cut marks off
      }),
  );
}

for (const width of [1280, 390]) {
  test(`two equations on their own lines have a clear gap, in a quiz (Group 6, question 1) at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await chooseSource(page, 'GregMat Quizzes');
    await chooseCollection(page, 'Quantitative', 'Quant Flashcards');
    await page.getByRole('button', { name: 'Start GRE Quant Flashcards Group 6 Quiz', exact: true }).click();
    await expect(page.getByText('Question 1 of 15')).toBeVisible();
    const [first, second] = (await equationBoxes(page)).filter(e => /^block( math)?$/.test(e.display));
    expect(second.top - first.bottom, 'gap between the two lines').toBeGreaterThanOrEqual(8);
  });

  test(`two equations under a figure no longer overprint each other (Practice Test 1 First Section, question 12) at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await oneSection(page); // the board opens on Full Test
    await page.locator('.original').getByRole('button', { name: 'Start Practice' }).click();
    await page.getByRole('button', { name: /^Question 12,/ }).click();
    await expect(page.getByText('Question 12 of 12')).toBeVisible();
    const [first, second] = (await equationBoxes(page)).filter(e => /^block( math)?$/.test(e.display));
    expect(second.top - first.bottom, 'gap between the two lines').toBeGreaterThanOrEqual(8);
    expect(
      (await equationBoxes(page)).some(e => e.clipped),
      'no equation cuts off its own marks',
    ).toBe(false);
  });
}

for (const [width, column] of [
  [1280, 736],
  [390, 358],
]) {
  test(`every equation in the library has room for its marks and a gap from the line next to it, at ${width}px`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#library');
    await expect(page.getByRole('heading', { name: 'GRE', exact: true })).toBeVisible();
    const devServer = await page.evaluate(
      async () => (await fetch('/src/content/library.ts')).headers.get('content-type')?.includes('javascript') ?? false,
    );
    test.skip(!devServer, 'This scan reads the library through the development server (npm run dev); a packaged build does not serve it.');
    const problems = await page.evaluate(async column => {
      const where = '/src/content/library.ts';
      const { library } = await import(/* @vite-ignore */ where);
      const pieces: { id: string; html: string }[] = [];
      const add = (id: string, html?: string) => {
        if (html?.includes('<math')) pieces.push({ id, html });
      };
      for (const q of Object.values<any>(library.questions)) {
        q.promptBlocks.forEach((b: any, i: number) => add(`${q.id}#p${i}`, b.html));
        q.choices.forEach((c: any) => add(`${q.id}#${c.id}`, c.content.html));
        (q.quantities ?? []).forEach((v: any) => add(`${q.id}#${v.label}`, v.content.html));
      }
      for (const e of Object.values<any>(library.explanations)) add(e.id, e.content.html);
      document.body.innerHTML = `<div class="desk"><div class="desk-question" id="host" style="max-width:none;margin:0;position:absolute;left:0;top:0;width:${column}px"></div></div>`;
      const host = document.getElementById('host')!,
        found: string[] = [];
      const marks = (m: Element) => {
        const r = m.getBoundingClientRect(),
          c = getComputedStyle(m);
        return {
          top: r.top + parseFloat(c.paddingTop),
          bottom: r.bottom - parseFloat(c.paddingBottom),
          block: c.display === 'block math' || c.display === 'block',
        };
      };
      for (const piece of pieces) {
        host.innerHTML = `<div class="rich">${piece.html}</div>`;
        const maths = [...host.querySelectorAll('math')].filter(m => !m.parentElement?.closest('math'));
        if (maths.some(m => getComputedStyle(m).overflowX !== 'visible' && m.scrollHeight > m.clientHeight + 1))
          found.push(`${piece.id}: cut off`);
        for (let i = 0; i + 1 < maths.length; i++) {
          const a = marks(maths[i]),
            b = marks(maths[i + 1]);
          if (a.block && b.block && b.top - a.bottom < 4 && b.top >= a.top) found.push(`${piece.id}: lines touch`);
        }
      }
      return found;
    }, column);
    expect(problems.slice(0, 5), `at ${width}px`).toEqual([]);
  });
}
