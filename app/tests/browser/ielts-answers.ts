import { expect, type Page } from '@playwright/test';
import { variants } from '../../src/engine/ielts';

/** A Reading or Listening test's data, as much as the browser specs need to answer it from its key. */
export type Group = { kind: string; from: number; to: number; options?: unknown[] };
export type TestData = {
  answers: Record<string, string[]>;
  guidance?: [number, number][];
  passages: { number: number; groups: Group[] }[];
};

/** Waits until the IELTS test screen's latest change is saved. Until then the app holds Back and a changed address on the screen and asks
 * "Leave This Test?" (by design), so a step that leaves the screen right after a change or Submit must wait for this first. */
export const saved = (page: Page) => expect(page.locator('.focus .save')).toHaveText('Saved on this device');

/** Answers every question of one part or passage from the key, whatever the kind of group. */
export async function answerPart(page: Page, d: TestData, part: number) {
  for (const g of d.passages.find(p => p.number === part)!.groups) {
    const numbers = Array.from({ length: g.to - g.from + 1 }, (_, i) => g.from + i),
      key = (n: number) => d.answers[n][0];
    if (g.kind === 'choice')
      for (const n of numbers)
        await page
          .locator(`.mcq[data-q="${n}"] .choice`)
          .nth(key(n).charCodeAt(0) - 65)
          .click();
    else if (g.kind === 'choose')
      for (const n of numbers)
        await page
          .locator(`.mcq[data-q="${g.from}"] .choice`)
          .nth(key(n).charCodeAt(0) - 65)
          .click();
    else if ((g.kind === 'notes' || g.kind === 'table') && !g.options)
      for (const n of numbers) await page.getByRole('textbox', { name: `Question ${n}`, exact: true }).fill(variants(key(n))[0]);
    else
      for (const n of numbers) {
        await page.locator(`[data-q="${n}"] .match-blank`).click();
        await page.getByRole('option', { name: key(n), exact: true }).click();
      }
  }
}

/** Answers a whole test, part by part (label "Part") or passage by passage (label "Passage"), through its tabs. */
export async function answerWhole(page: Page, d: TestData, label: string) {
  for (const p of d.passages) {
    await page
      .locator('.passage-tabs')
      .getByRole('button', { name: new RegExp(`^${label} ${p.number}`) })
      .click();
    await answerPart(page, d, p.number);
  }
}
