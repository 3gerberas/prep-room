import { test, expect, type Page } from '@playwright/test';
import { randomMix, chooseSource } from './helpers';

async function rewriteTitles(page: Page, title: string) {
  await page.evaluate(async title => {
    const db: IDBDatabase = await new Promise((ok, no) => {
      const r = indexedDB.open('gre-studio-recovery');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    const store = db.transaction('drills', 'readwrite').objectStore('drills'),
      all: any[] = await new Promise(ok => {
        const r = store.getAll();
        r.onsuccess = () => ok(r.result);
      });
    for (const d of all) store.put({ ...d, title });
    await new Promise(ok => {
      store.transaction.oncomplete = ok;
    });
    db.close();
  }, title);
}

async function checkShown(page: Page, shown: string, old: string) {
  await page.reload();
  await expect(page.locator('.continue h2')).toHaveText(shown);
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.locator('.session-row strong', { hasText: shown })).toBeVisible();
  await expect(page.getByText(old, { exact: true })).toHaveCount(0);
}

test('a random set is named from its origin, not from its stored text', async ({ page }) => {
  await page.goto('/');
  await randomMix(page);
  await chooseSource(page, 'ETS Verbal Book');
  await page.getByRole('button', { name: /^Easy,/ }).click();
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
  await page.locator('.focus-bar > .text-button').click();
  const old = 'ETS Verbal book · Verbal · Easy · old';
  await rewriteTitles(page, old);
  await checkShown(page, 'ETS Verbal Book · Verbal · Easy', old);
});

test('a shuffled chapter set is named from its origin, not from its stored text', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'ETS Verbal Book');
  await page.getByRole('group', { name: 'Question Order' }).getByRole('button', { name: 'Shuffled' }).click();
  await page.getByRole('button', { name: /^Start Text Completion · Set 1 \(Easy\), shuffled$/ }).click();
  const shown = 'ETS Verbal · Text Completion · Set 1 (Easy) (Shuffled)';
  await expect(page.locator('.focus-title strong')).toHaveText(shown);
  await page.locator('.focus-bar > .text-button').click();
  const old = 'old ets text (shuffled)';
  await rewriteTitles(page, old);
  await checkShown(page, shown, old);
});
