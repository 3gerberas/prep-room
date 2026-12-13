import { test, expect, type Page } from '@playwright/test';

/** Three finished verbal quizzes, written through the app's own modules (the development server serves them), half of each answered right. Plain text, because it runs in the page. */
const SEED = `(async () => {
  const { library } = await import('/src/content/library.ts'), { createAttempt } = await import('/src/engine/attempts.ts'), { writeAttempt } = await import('/src/storage/attempts.ts');
  const sections = Object.values(library.sections).filter(s => s.sourceId === 'gregmat-quizzes' && s.subject === 'verbal').slice(0, 3);
  for (const [n, s] of sections.entries()) {
    const a = createAttempt(s.id, library.sources[s.sourceId].version, crypto.randomUUID()), responses = {}, when = new Date(Date.now() - n * 3 * 86400000).toISOString();
    s.positions.forEach((pos, i) => { const q = library.questions[pos.questionId], key = library.answers[q.id]; if (key && key.choiceIds && q.choices) responses[pos.id] = { kind: 'choices', selected: i % 2 ? key.choiceIds : [q.choices.find(c => !key.choiceIds.includes(c.id)).id] }; });
    await writeAttempt({ ...a, responses, status: 'submitted', submittedAt: when, updatedAt: when, createdAt: when, revision: 1 });
  }
})()`;
// The seed below imports the app's own source modules, which only the development server serves; a production build answers with the page instead.
test.beforeEach(async ({ request }) => {
  const source = await request.get('/src/content/library.ts');
  test.skip(
    !(source.headers()['content-type'] ?? '').includes('javascript'),
    'These layout tests seed their data through source modules, so they run against the development server only.',
  );
});
async function quizzes(page: Page) {
  await page.goto('/#progress');
  await expect(page.getByRole('heading', { name: 'Progress', exact: true })).toBeVisible();
  await page.evaluate(SEED);
  await page.reload();
  await page.getByRole('button', { name: 'Performance', exact: true }).click();
}

for (const width of [920, 980, 390, 360]) {
  test(`with only quiz answers the charts stay readable at ${width} px: whole topic names, a reason instead of empty difficulty bars, uncut week labels`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await quizzes(page);
    const names = page.locator('.bars .bar-name');
    await expect(names.first()).toBeVisible();
    for (const name of await names.all()) {
      const {
        lines,
        longestWord,
        width: w,
      } = await name.evaluate(e => ({
        lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)),
        width: e.getBoundingClientRect().width,
        longestWord: Math.max(
          ...e.textContent!.split(' ').map(word => {
            const r = document.createRange(),
              t = e.firstChild!;
            const start = e.textContent!.indexOf(word);
            r.setStart(t, start);
            r.setEnd(t, start + word.length);
            return r.getBoundingClientRect().width;
          }),
        ),
      }));
      expect(lines, `${await name.textContent()} at ${width}px`).toBeLessThanOrEqual(2);
      expect(w + 1, `${await name.textContent()} keeps its longest word whole`).toBeGreaterThanOrEqual(longestWord);
    }
    const difficulty = page.getByRole('region', { name: 'By Question Difficulty' });
    await expect(difficulty).toContainText('quiz questions are not rated');
    await expect(difficulty.getByRole('list')).toHaveCount(0);
    const cut = await page
      .locator('.week')
      .evaluateAll(weeks =>
        weeks.flatMap(w =>
          [...w.querySelectorAll('.week-day, .week-pct')]
            .filter(
              e =>
                getComputedStyle(e).visibility !== 'hidden' &&
                e.textContent &&
                e.scrollWidth > (e.classList.contains('week-pct') ? w.clientWidth : e.clientWidth) + 1,
            )
            .map(e => e.textContent),
        ),
      );
    expect(cut).toEqual([]);
    const lastLabel = await page
      .locator('.week-day')
      .last()
      .evaluate(e => ({
        text: e.textContent,
        lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)),
      }));
    expect(lastLabel.text).toBe('This Week');
    expect(
      lastLabel.lines,
      `This Week at ${width}px: one line on a phone, at most two (at the space) beside it, never broken inside a word`,
    ).toBeLessThanOrEqual(width <= 640 ? 1 : 2);
    // The weekly bars: each exactly as wide as its week, never over a neighbour; the dates shown stay inside the chart.
    const weeks = await page.locator('.weeks').evaluate(chart => {
      const box = chart.getBoundingClientRect();
      return {
        box: [box.left, box.right],
        weeks: [...chart.querySelectorAll('.week')].map(w => {
          const col = w.getBoundingClientRect(),
            bar = w.querySelector('.week-bar')!.getBoundingClientRect(),
            day = w.querySelector('.week-day')!,
            d = day.getBoundingClientRect();
          return {
            col: [col.left, col.right],
            bar: [bar.left, bar.right],
            day: getComputedStyle(day).visibility === 'hidden' ? null : [d.left, d.right],
          };
        }),
      };
    });
    for (const [i, w] of weeks.weeks.entries()) {
      expect(Math.abs(w.bar[0] - w.col[0]) + Math.abs(w.bar[1] - w.col[1]), `week ${i + 1}: bar within its column`).toBeLessThan(1);
      if (i > 0) expect(w.bar[0], `week ${i + 1}: a gap before it`).toBeGreaterThan(weeks.weeks[i - 1].bar[1] + 1);
      if (w.day) {
        expect(w.day[0]).toBeGreaterThanOrEqual(weeks.box[0] - 0.5);
        expect(w.day[1]).toBeLessThanOrEqual(weeks.box[1] + 0.5);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}
