import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomMix, pickSet, oneSection } from './helpers';
const sections = Object.values(JSON.parse(readFileSync(resolve('..', 'content/data/sections.json'), 'utf8')).items) as any[];
const questions = JSON.parse(readFileSync(resolve('..', 'content/data/questions.json'), 'utf8')).items;
async function original(p: Page) {
  const box = p.locator('.original');
  await box.waitFor();
  await oneSection(p);
  return box;
}
async function set(p: Page) {
  await p.goto('/');
  await randomMix(p);
  await p
    .getByRole('button', { name: /^Verbal/ })
    .first()
    .click();
  await p
    .getByRole('group', { name: 'Topic', exact: true })
    .getByRole('button', { name: /^Sentence Equivalence/ })
    .click();
  await p.getByRole('button', { name: '5', exact: true }).click();
  await p.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(p.locator('.desk-count')).toHaveText('Question 1 of 5');
}

test('keyboard answers work after leaving a practice set for an original section', async ({ page }) => {
  await set(page);
  await page.getByRole('button', { name: '← GRE', exact: true }).click();
  await pickSet(page);
  const box = await original(page);
  await box
    .getByRole('button', { name: /Verbal/ })
    .filter({ hasText: /Hard/ })
    .first()
    .click();
  await box.getByRole('button', { name: 'Start Practice', exact: true }).click();
  const section = sections.find(s => s.id === 'test-1/verbal-second-hard');
  // Discover the deterministic captured position, rather than assuming its number.
  const n = section.positions.find((p: any) => questions[p.questionId].type === 'multiple_select').number;
  await page.getByRole('button', { name: new RegExp(`^Question ${n},`) }).click();
  await page.keyboard.press('1');
  await expect(page.locator('.desk-question:visible').getByRole('checkbox').first()).toBeChecked();
});

test('marked review Next skips questions excluded by the filter', async ({ page }) => {
  await page.goto('/');
  await (await original(page)).getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Mark for Review', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: false }).click();
  await page.getByRole('button', { name: 'Next', exact: false }).click();
  await page.getByRole('button', { name: 'Mark for Review', exact: true }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Submit Section', exact: true }).click();
  await page.getByRole('group', { name: 'Show', exact: true }).getByRole('button', { name: 'Marked', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: false }).click();
  await expect(page.locator('.desk-count')).toHaveText('Question 3 of 12');
});

test('timed set expiry dismisses the now-stale submission dialog', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await randomMix(page);
  await page.getByRole('button', { name: 'Timed', exact: true }).first().click();
  await page.getByRole('button', { name: 'Custom Minutes', exact: true }).click();
  await page.getByLabel('Minutes for the whole set').fill('1');
  await page.getByRole('button', { name: 'Start Timed Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Start Clock', exact: true }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.clock.fastForward('01:05');
  await expect(page.getByText('Set complete', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('a rapid double click starts a single set', async ({ page }) => {
  await page.goto('/');
  await randomMix(page);
  await page.getByRole('button', { name: 'Start Practice', exact: true }).dblclick();
  await expect(page.locator('.desk-count')).toBeVisible();
  await page.getByRole('button', { name: '← GRE', exact: true }).click();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.locator('.session-row')).toHaveCount(1);
});

test('Back then Forward restores an in-progress set and answer', async ({ page }) => {
  await set(page);
  await page.locator('.desk-question').getByRole('checkbox').first().check();
  await expect(page.getByRole('status')).toContainText('saved');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'GRE', exact: true })).toBeVisible();
  await page.goForward();
  await expect(page.locator('.desk-count:visible')).toHaveText('Question 1 of 5');
  await expect(page.locator('.desk-question:visible').getByRole('checkbox').first()).toBeChecked();
});
