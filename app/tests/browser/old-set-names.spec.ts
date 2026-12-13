import { test, expect } from '@playwright/test';
import { randomMix, chooseSource } from './helpers';

test('a set saved with the old wording is shown in Title Case on every page that lists it', async ({ page }) => {
  await page.goto('/');
  await chooseSource(page, 'ETS Verbal Book');
  await randomMix(page);
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await expect(page.getByText('Question 1 of 5', { exact: true })).toBeVisible();
  await page.locator('.focus-bar > .text-button').click();
  const old = 'ETS Verbal book · Verbal · Easy · Text completion';
  await page.evaluate(async old => {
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
    for (const { origin, ...d } of all) store.put({ ...d, title: old }); // a record from before origins existed
    await new Promise(ok => {
      store.transaction.oncomplete = ok;
    });
    db.close();
  }, old);
  await page.reload();
  const shown = 'ETS Verbal Book · Verbal · Easy · Text Completion';
  await expect(page.locator('.continue h2')).toHaveText(shown);
  await expect(page.locator('.session-row strong', { hasText: shown })).toBeVisible();
  await page.getByRole('button', { name: 'My Sessions', exact: true }).click();
  await expect(page.locator('.session-row strong', { hasText: shown })).toBeVisible();
  await expect(page.getByText(old, { exact: true })).toHaveCount(0);
});
