import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** The captured-section board is what "Pick a Set" shows for GregMat Practice Tests. Return it, so a step can be scoped to it. */
export async function original(page: Page) {
  const box = page.locator('.original');
  await box.waitFor();
  await oneSection(page);
  return box;
}

/** The board opens on Full Test (the user, 2026-11-24), which hides the section grid: a step that picks a section first switches the board to One Section. */
export async function oneSection(page: Page) {
  const choice = page
    .locator('.original')
    .getByRole('group', { name: 'Practice', exact: true })
    .getByRole('button', { name: 'One Section' });
  await choice.waitFor({ timeout: 8000 }).catch(() => undefined); // the board may still be drawing; a page without a board is left alone
  if ((await choice.count()) && (await choice.getAttribute('aria-pressed')) !== 'true') await choice.click();
}

/** Choose a source and show its section grid (the board opens on Full Test, which hides the grid): for a step that picks a section tile. */
export async function chooseSourceSections(page: Page, name: string) {
  await chooseSource(page, name);
  await oneSection(page);
}

/** Switch the Practice Library to its random-mix setup (the default view is "Pick a Set"). */
export async function randomMix(page: Page) {
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Random Mix', exact: true }).click();
}

const CHOICES: { id: string; label: string; kind: string }[] = JSON.parse(
  readFileSync(new URL('../../../content/meta/sources.json', import.meta.url), 'utf8'),
).choices;

/** Choose a Question Source. On a computer that is its kind tab, then its chip when the kind has several (for Tests in Pick a Set, the board's first button of that source); on a phone the sources sit behind one button. */
export async function chooseSource(page: Page, name: string) {
  await page.locator('.source-nav, .source-pick').first().waitFor();
  const sheet = page.locator('.source-pick');
  if (await sheet.count()) {
    if (!(await sheet.evaluate(d => (d as HTMLDetailsElement).open))) await sheet.locator('summary').click();
    const group = page.getByRole('group', { name: 'Question Source' }),
      entry = group.getByRole('button', { name, exact: true });
    if (await entry.count()) {
      await entry.click();
      return;
    }
    // Tests in Pick a Set is one entry in the list; its sources are the board's test buttons.
    const choice = CHOICES.find(c => c.label === name)!;
    await group.getByRole('button', { name: choice.kind, exact: true }).click();
    await page.locator(`.original [data-choice="${choice.id}"]`).first().click();
    return;
  }
  const choice = CHOICES.find(c => c.label === name),
    kind = choice?.kind ?? name;
  await page.getByRole('group', { name: 'Kind of source' }).getByRole('button', { name: kind, exact: true }).click();
  if (!choice || CHOICES.filter(c => c.kind === kind).length < 2) return;
  // Tests in Pick a Set have no source row: the board's grouped test buttons choose the source.
  await page.locator('.source-list, .lib-main > .original').first().waitFor();
  const row = page.getByRole('group', { name: 'Question Source' });
  if (await row.count()) await row.getByRole('button', { name, exact: true }).click();
  else await page.locator(`.original [data-choice="${choice.id}"]`).first().click();
}

/** Switch the Practice Library back to "Pick a Set" (the choice is remembered, so a test that used the random mix may need it). */
export async function pickSet(page: Page) {
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Pick a Set', exact: true }).click();
}

/** In a quiz source: choose the area, then the collection. A collection that is alone in its area has no toggle, so nothing more is clicked. */
export async function chooseCollection(page: Page, area: 'Quantitative' | 'Verbal', group: string) {
  await page
    .getByRole('group', { name: 'Practice area' })
    .getByRole('button', { name: new RegExp(`^${area}`) })
    .click();
  const toggle = page.getByRole('group', { name: 'Quiz Collection' });
  if (await toggle.count()) await toggle.getByRole('button', { name: group, exact: true }).click();
}

/** On a book's own test, under Pick a Set: choose a section tile ("Quantitative", section 2), then Start Practice in the bar. */
export async function startBookSection(page: Page, area: 'Quantitative' | 'Verbal', section: 1 | 2) {
  await oneSection(page);
  await page.getByRole('button', { name: new RegExp(`^${area}, Section ${section},`) }).click();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
}

/** The same, on the clock: choose the tile, switch to Timed, and press Start Timed Section. The board then asks to confirm the clock ("Start Clock"). */
export async function startBookTimed(page: Page, area: 'Quantitative' | 'Verbal', section: 1 | 2) {
  await oneSection(page);
  await page.getByRole('button', { name: new RegExp(`^${area}, Section ${section},`) }).click();
  await page.getByRole('button', { name: 'Timed', exact: true }).click();
  await page.getByRole('button', { name: 'Start Timed Section', exact: true }).click();
}

/** The choices of a full test on the GRE page's Tests board (Practice: Full Test); left out, a choice stays as it is (Timed, Standard, Adaptive, tools Off by default). */
export interface FullTestChoices {
  how?: 'Timed' | 'Untimed';
  time?: 'Standard' | '1.5×' | '2×';
  second?: 'Adaptive' | 'I Choose';
  quant?: 'Easy' | 'Medium' | 'Hard';
  verbal?: 'Easy' | 'Medium' | 'Hard';
  tools?: 'Off' | 'On';
}

/**
 * Begins a full test from the GRE page's Tests board: the test (its button's name, "Practice Test 1" for GregMat's, "ETS Official Guide Practice Test 2"
 * for a book's), Practice: Full Test, the choices, then Begin Full Test. The confirmation is left open ("Start Clock", or "Start Test" when untimed).
 */
export async function beginFullTest(page: Page, test = 'Practice Test 1', c: FullTestChoices = {}) {
  await page.goto('/');
  const book = /^ETS Official Guide Practice Test (\d)$/.exec(test);
  await chooseSource(page, book ? `ETS Official Guide Test ${book[1]}` : 'GregMat Practice Tests');
  const board = page.locator('.original');
  if (!book) await board.getByRole('button', { name: test, exact: true }).click();
  await board.getByRole('group', { name: 'Practice', exact: true }).getByRole('button', { name: 'Full Test' }).click();
  const pick = async (group: string, name?: string) => {
    if (name) await board.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();
  };
  await pick('How', c.how);
  await pick('Time', c.time);
  await pick('Second Sections', c.second);
  await pick('Second Quantitative Difficulty', c.quant);
  await pick('Second Verbal Difficulty', c.verbal);
  await pick('Practice Tools', c.tools);
  await board.getByRole('button', { name: 'Begin Full Test' }).click();
}

/** What to write for a Formal Words answer as shown ("large (number / percentage), considerable"): the first choice, a note in brackets left out (it does not count), a phrase with "…" whole. */
export function firstChoice(shown: string): string {
  const plain = shown.replace(/\s*\([^)]*\)/g, '').trim() || shown,
    one = plain.split(' / ')[0];
  return one.includes('…') ? one : one.split(', ')[0];
}
