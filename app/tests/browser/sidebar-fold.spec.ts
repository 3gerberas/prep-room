import { test, expect } from '@playwright/test';

/** The sidebar folds to a strip of icons and opens again (the user, 2026-12-05): the page takes the room, the names become tooltips, and the choice is remembered. */
test('Close Sidebar folds it to its icons, and the logo opens it again ; the page widens, and the choice is remembered', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  const side = page.locator('.sidebar'),
    shell = page.locator('.main-shell'),
    close = page.getByRole('button', { name: 'Close Sidebar' });
  await expect(close).toHaveAttribute('aria-expanded', 'true');
  const open = (await side.boundingBox())!.width;
  await close.click();
  await expect.poll(async () => (await side.boundingBox())!.width).toBeLessThan(80);
  await expect.poll(async () => (await shell.boundingBox())!.x).toBeLessThan(80);
  expect(open).toBeGreaterThan(200);
  await expect(page.locator('.sidebar .nav-full').first()).toHaveCSS('opacity', '0'); // the names fade, clipped by the strip's edge
  await expect(page.getByRole('button', { name: 'Close Sidebar' })).toHaveCount(0); // folded: no close button; the logo opens it (the user, 2026-12-05)
  await expect(page.getByRole('button', { name: 'Open Sidebar' }).locator('img.brand-mark')).toBeVisible();
  const ielts = page.getByRole('button', { name: 'IELTS', exact: true });
  await expect(ielts).toHaveAttribute('title', 'IELTS'); // the name as a tooltip
  await expect(ielts).toHaveAttribute('aria-current', 'page');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open Sidebar' })).toHaveAttribute('aria-expanded', 'false'); // remembered
  expect((await side.boundingBox())!.width).toBeLessThan(80);
  await page.getByRole('button', { name: 'GRE', exact: true }).click();
  await expect(page).not.toHaveURL(/#ielts/);
  await page.getByRole('button', { name: 'Open Sidebar' }).click();
  await expect.poll(async () => (await side.boundingBox())!.width).toBeGreaterThan(200);
  await expect(page.locator('.brand')).toHaveText('Prep Room');
});

test('folding moves nothing but the width: the logo and every icon keep their place, the names never spill out while it slides (2026-12-06)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  const marks = () =>
    page.locator('.sidebar .brand-mark, .sidebar .nav-item svg').evaluateAll(es =>
      es.map(e => {
        const r = e.getBoundingClientRect();
        return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
      }),
    );
  const open = await marks();
  expect(new Set(open.map(([x]) => x)), "one column, at the folded strip's middle").toEqual(new Set([36]));
  await page.getByRole('button', { name: 'Close Sidebar' }).click();
  await page.waitForTimeout(60);
  const spill = await page.locator('.sidebar').evaluate(s => s.scrollWidth <= s.clientWidth || getComputedStyle(s).overflowX === 'hidden');
  expect(spill, 'nothing shows outside the sliding edge').toBe(true);
  await expect.poll(async () => (await page.locator('.sidebar').boundingBox())!.width).toBeLessThan(80);
  expect(await marks()).toEqual(open);
  await page.getByRole('button', { name: 'Open Sidebar' }).click();
  await expect.poll(async () => (await page.locator('.sidebar').boundingBox())!.width).toBeGreaterThan(200);
  expect(await marks()).toEqual(open);
  await expect(page.locator('.sidebar .nav-full').first()).toHaveCSS('opacity', '1');
});

test('a narrow window keeps its tab bar whether or not the sidebar was folded', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  await page.getByRole('button', { name: 'Close Sidebar' }).click();
  await page.setViewportSize({ width: 540, height: 800 });
  await expect(page.getByRole('button', { name: 'Open Sidebar' })).toBeHidden();
  const bar = (await page.locator('.sidebar').boundingBox())!;
  expect(bar.width).toBe(540);
  await expect(page.locator('.sidebar .nav-short').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test('folded, Update App keeps its height, so its tint is a circle round the disc, not a tall oval (2026-12-06)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  // the button shows only when the launcher serves a newer release (not in development), so its markup is put in place to measure it
  await page
    .locator('.sidebar')
    .evaluate(s =>
      (s.querySelector('nav') ?? s).insertAdjacentHTML(
        'beforeend',
        '<button class="update-app" title="Update App"><span class="update-disc"></span><span class="update-text"><strong>Update App</strong><small>A new version is ready</small></span></button>',
      ),
    );
  const size = () =>
    page.locator('.update-app').evaluate(e => {
      const r = e.getBoundingClientRect();
      return [Math.round(r.width), Math.round(r.height)];
    });
  const [, open] = await size();
  await page.getByRole('button', { name: 'Close Sidebar' }).click();
  await expect.poll(async () => (await page.locator('.sidebar').boundingBox())!.width).toBeLessThanOrEqual(72); // the fold has finished sliding (Firefox under load measured it half-way: audit, 2026-12-12)
  const [w, h] = await size();
  expect(h, 'as tall folded as open').toBe(open);
  expect(Math.abs(w - h), 'about as wide as it is tall').toBeLessThanOrEqual(2);
});

test('the logo is as far from the first icon as the icons are from each other, and the line sits halfway between the two groups, open and folded (2026-12-06)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#ielts');
  for (const state of ['open', 'folded']) {
    if (state === 'folded') {
      await page.getByRole('button', { name: 'Close Sidebar' }).click();
      await expect.poll(async () => (await page.locator('.sidebar').boundingBox())!.width).toBeLessThan(80);
    }
    const ink = await page.evaluate(() =>
      [...document.querySelectorAll('.sidebar .brand-mark, .sidebar .nav-item svg, .sidebar .nav-rule')].map(e => {
        const r = e.getBoundingClientRect();
        return [r.top, r.bottom];
      }),
    );
    const gaps = ink.slice(1).map((r, i) => Math.round(r[0] - ink[i][1])); // logo, GRE, IELTS, line, Sessions, Progress, Settings
    expect(Math.max(...gaps) - Math.min(...gaps), `${state}: even gaps ${gaps.join(' ')}`).toBeLessThanOrEqual(2);
  }
});

test('the folded logo shows only its even ring when pointed at, with no pale box behind it (2026-12-06)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Close Sidebar' }).click();
  const logo = page.getByRole('button', { name: 'Open Sidebar' });
  await logo.hover();
  await expect(logo.locator('.brand-mark')).toHaveCSS('box-shadow', /0px 0px 0px 3px/);
  await expect(logo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)'); // the general hover tint drew a box wider than the logo
  await expect(logo).toHaveCSS('border-top-width', '0px');
});
