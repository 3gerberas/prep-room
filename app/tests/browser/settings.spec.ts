import { test, expect, type Page } from '@playwright/test';

/**
 * Settings (sidebar, below My Sessions): General (Sounds, and the examiner's voice), Backups, Offline Access and Updates. Progress (GRE) keeps
 * Performance and Retry Questions. The voice choices are the Speaking screen's own: changing them in either place changes both.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // two voices, so the voice choices show (a test browser may have none)
    try {
      if (localStorage.getItem('speaking-voice') === null) localStorage.setItem('speaking-voice', 'daniel');
    } catch {
      /* the examiner stays the recorded voice */
    } // these tests are about the browser's voice: the recorded one has its own spec
    const voices = [
      { name: 'Daniel', lang: 'en-GB', voiceURI: 'daniel', default: true, localService: true },
      { name: 'Karen', lang: 'en-AU', voiceURI: 'karen', default: false, localService: true },
    ];
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => voices,
        speak: (u: { onend?: () => void }) => setTimeout(() => u.onend?.(), 300),
        cancel() {},
        addEventListener() {},
        removeEventListener() {},
      },
    });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = function (
      this: { text: string },
      text: string,
    ) {
      this.text = text;
    };
  });
});
const tabs = (page: Page) => page.locator('nav.tabs button');

test('Settings has General, Backups, Offline Access and Updates; Progress has Performance and Retry Questions for the GRE', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(/#settings$/);
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(tabs(page)).toHaveText(['General', 'Backups', 'Offline Access', 'Updates']);
  await expect(page.getByRole('heading', { name: 'Sounds' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Speaking Voice' })).toBeVisible();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(page).toHaveURL(/#progress$/);
  await expect(page.getByRole('heading', { name: 'Progress', level: 1 })).toBeVisible();
  await expect(tabs(page)).toHaveText(['Performance', 'Retry Questions']);
  await expect(page.getByRole('button', { name: 'Progress', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('the examiner’s voice is one set of choices: Slow chosen in Settings shows in the Speaking screen’s Voice window, and back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#settings');
  const voice = page.getByRole('region', { name: 'Speaking Voice' });
  await voice.getByRole('radio', { name: 'Slow' }).click();
  await voice.getByRole('combobox', { name: 'Voice' }).click();
  await page.getByRole('option', { name: 'Karen', exact: true }).click();
  await page.goto('/#ielts');
  await page.getByRole('group', { name: 'Tests by skill' }).getByRole('button', { name: 'Test 1 Speaking' }).click();
  await page.locator('.ielts-board').getByRole('button', { name: 'Start Speaking' }).click();
  await page.getByRole('button', { name: 'Voice', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Examiner Voice' });
  await expect(dialog.getByRole('radio', { name: 'Slow' })).toHaveAttribute('aria-checked', 'true');
  await expect(dialog.getByRole('combobox', { name: 'Voice' })).toHaveText('Karen');
  await dialog.getByRole('radio', { name: 'Normal' }).click();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Back to IELTS' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(voice.getByRole('radio', { name: 'Normal' })).toHaveAttribute('aria-checked', 'true'); // read again when the page opens
});

for (const width of [820, 540])
  test(`in a ${width} px window the bottom bar has Settings, and Settings has no sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#settings');
    await expect(page.locator('.sidebar .nav-item:visible')).toHaveText(['GRE', 'IELTS', 'Sessions', 'Progress', 'Settings'], {
      useInnerText: true,
    });
    await expect(page.locator('.sidebar .nav-item:visible').last()).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
