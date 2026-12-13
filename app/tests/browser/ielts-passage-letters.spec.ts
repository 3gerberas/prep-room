import { test, expect } from '@playwright/test';
import { data, open } from './ielts-helpers';

// Every Reading passage with lettered sections, in all three books.
const lettered = [19, 20, 21].flatMap(book =>
  [1, 2, 3, 4].flatMap(n =>
    data(n, book)
      .passages.filter(p => 'labels' in p)
      .map(p => ({ book, n, passage: p.number })),
  ),
);

for (const { book, n, passage } of lettered) {
  test(`IELTS ${book} Test ${n} Passage ${passage}: each letter sits on the first line of its paragraph`, async ({ page }, info) => {
    await open(page, n, passage, true, book);
    for (const width of [1280, 820, 540]) {
      await page.setViewportSize({ width, height: 900 });
      // A probe of no size at the start of a line sits on that line's baseline.
      const offsets = await page.locator('.desk-passage .para.lettered').evaluateAll(rows => {
        const baseline = (el: Element) => {
          const probe = document.createElement('span');
          probe.style.cssText = 'display:inline-block;width:0;height:0';
          el.prepend(probe);
          const y = probe.getBoundingClientRect().top;
          probe.remove();
          return y;
        };
        return rows
          .map(row => [row.querySelector('.para-label')!, row.querySelector('p')!] as const)
          .filter(([label]) => label.textContent)
          .map(([label, text]) => `${label.textContent} ${Math.round(baseline(label) - baseline(text))}`);
      });
      expect(offsets.length).toBeGreaterThan(1);
      expect(
        offsets.filter(o => !/ -?0$/.test(o)),
        `${width} px: letters off their line, in px`,
      ).toEqual([]);
      await page.screenshot({ path: info.outputPath(`passage-${width}.png`) });
    }
  });
}
