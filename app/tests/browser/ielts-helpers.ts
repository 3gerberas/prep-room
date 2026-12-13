import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Group = { kind: string; from: number; to: number; options?: { letter: string }[]; items?: Record<string, unknown> };
export type Data = { answers: Record<string, string[]>; passages: { number: number; groups: Group[] }[]; guidance?: [number, number][] };
export const data = (test: number, book = 21): Data =>
  JSON.parse(readFileSync(resolve(process.cwd(), `../content/ielts-cambridge-${book}/reading/test-${test}.json`), 'utf8'));

/** Opens a Reading passage of Cambridge IELTS 21 (or 20) from Tests by Skill (0 for the whole test) and starts it. */
export const open = async (page: Page, test: number, passage: number, untimed = false, book = 21) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  if (book !== 21)
    await page
      .getByRole('group', { name: 'Book' })
      .getByRole('button', { name: `IELTS ${book}` })
      .click();
  await page
    .getByRole('group', { name: 'Tests by skill' })
    .getByRole('button', { name: `Test ${test} Reading` })
    .click();
  await page
    .getByRole('group', { name: 'Passages' })
    .getByRole('button', { name: passage === 0 ? 'Whole Test' : `Passage ${passage}` })
    .click();
  if (untimed) await page.getByRole('group', { name: 'Time' }).getByRole('button', { name: 'Untimed' }).click();
  await page
    .locator('.ielts-board')
    .getByRole('button', { name: passage === 0 ? 'Start Test' : 'Start Practice' })
    .click();
  await expect(page.locator('.desk-count')).toBeVisible();
};
export const pick = async (page: Page, n: number, value: string) => {
  await page.locator(`[data-q="${n}"] .match-blank`).click();
  await page.getByRole('option', { name: value, exact: true }).click();
};
/** The book's first accepted answer, as it would be typed. */
export const typed = (answer: string) =>
  answer
    .split('/')[0]
    .replace(/\(.*\)/, '')
    .trim();

/** Answers every question of a passage as the book's key has it, whatever the kind of group. */
export async function answerAll(page: Page, d: Data, passage: number) {
  for (const g of d.passages.find(p => p.number === passage)!.groups) {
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
      for (const n of numbers) await page.getByRole('textbox', { name: `Question ${n}` }).fill(typed(key(n)));
    else for (const n of numbers) await pick(page, n, key(n));
  }
}
