import { test, expect, type Page } from '@playwright/test';
import { beginFullTest } from './helpers';

/** During a full test the menu (the sidebar on a computer, the bottom bar on a phone) is not on screen, not even between two stages. */
async function runWholeTest(page: Page) {
  const menu = page.locator('.sidebar');
  const check = async (where: string) => expect(await menu.count(), `the menu is on screen ${where}`).toBe(0);
  await page.goto('/');
  await expect(menu).toHaveCount(1); // the GRE page itself has the menu
  await beginFullTest(page, 'ETS Official Guide Practice Test 1', { how: 'Untimed' });
  await page.getByRole('button', { name: 'Start Test', exact: true }).click();
  for (let essay = 0; essay < 2; essay++) {
    await page.getByLabel('Your Essay').fill('A short essay.');
    await check(`while writing essay ${essay + 1}`);
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm Finish' }).click();
    await page.getByRole('button', { name: essay === 0 ? 'Start Next Essay' : 'Start Next Section' }).waitFor();
    await check(`after essay ${essay + 1}, between stages`);
    await page.getByRole('button', { name: essay === 0 ? 'Start Next Essay' : 'Start Next Section' }).click();
  }
  for (let section = 0; section < 4; section++) {
    await page.getByText('Question 1 of 25').waitFor();
    await check(`in section ${section + 1}`);
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm Finish' }).click();
    if (section < 3) {
      await page.getByRole('button', { name: 'Start Next Section' }).waitFor();
      await check(`after section ${section + 1}, between stages`);
      await page.getByRole('button', { name: 'Start Next Section' }).click();
    }
  }
  await expect(page.getByText('Test Complete')).toBeVisible();
  await expect(menu).toHaveCount(1); // the test is over: the menu is back
}

test('the menu stays hidden for the whole full test on a computer, between stages too, and returns with the results', async ({ page }) => {
  test.setTimeout(150_000);
  await runWholeTest(page);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('the bottom menu stays hidden for the whole full test, between stages too, and returns with the results', async ({ page }) => {
    test.setTimeout(150_000);
    await runWholeTest(page);
    await expect(page.locator('.sidebar .nav-item').first()).toBeVisible(); // on a phone the same menu is the bottom bar
  });
});

test('between two stages the page still has a way out, and a clear next step', async ({ page }) => {
  await beginFullTest(page, 'ETS Official Guide Practice Test 1', { how: 'Untimed' });
  await page.getByRole('button', { name: 'Start Test', exact: true }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm Finish' }).click();
  await expect(page.getByRole('heading', { name: /Essay finished\. It is now locked\./ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start Next Essay' })).toBeVisible();
  await page.getByRole('button', { name: '← GRE' }).click();
  await expect(page.getByRole('heading', { name: 'GRE', exact: true })).toBeVisible(); // leaving keeps the test in progress
  await expect(page.locator('.sidebar')).toHaveCount(1);
});

test('between two essays the page says "saved" only once the finished essay is really saved', async ({ page }) => {
  await beginFullTest(page, 'ETS Official Guide Practice Test 1', { how: 'Untimed' });
  await page.getByRole('button', { name: 'Start Test', exact: true }).click();
  await page.getByLabel('Your Essay').fill('A short essay.');
  await expect(page.getByText('Saved on this device').first()).toBeVisible();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    (window as any).__put = put;
    IDBObjectStore.prototype.put = function () {
      throw new Error('Disk is full');
    };
  });
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm Finish' }).click();
  await expect(page.getByRole('alert')).toContainText('Your latest changes to a test have not been saved.');
  const note = page.locator('.between-stage');
  await expect(note).toContainText('Your essay is locked.');
  await expect(note).not.toContainText('saved');
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = (window as any).__put;
  });
  await page.getByRole('button', { name: 'Retry Save' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(note).toContainText('Your essay is saved and locked.');
});
