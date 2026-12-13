import { test, expect, type Page } from '@playwright/test';
import { oneSection } from './helpers';

async function openCalculator(page: Page) {
  await page.goto('/');
  await oneSection(page);
  await page.locator('.original').getByRole('button', { name: 'Start Practice' }).click();
  await expect(page.getByText('Question 1 of 12')).toBeVisible();
  await page.getByRole('button', { name: /^Calculator/ }).click();
  const key = (name: string) => page.locator('.calculator-keys').getByRole('button', { name, exact: true });
  const screen = page.locator('.calc-value');
  const press = async (keys: string[]) => {
    for (const k of keys) await key(k).click();
  };
  return { key, screen, press, memory: page.locator('.calc-memory'), error: page.locator('.calculator [role="alert"]') };
}

test("the keys are in the real calculator's order, coloured in the app's own palette", async ({ page }) => {
  const { key } = await openCalculator(page);
  const names = await page.locator('.calculator-keys button').allTextContents();
  expect(names).toEqual([
    'MR',
    'MC',
    'M+',
    '(',
    ')',
    '7',
    '8',
    '9',
    '÷',
    'C',
    '4',
    '5',
    '6',
    '×',
    'CE',
    '1',
    '2',
    '3',
    '−',
    '√',
    '±',
    '0',
    '.',
    '+',
    '=',
  ]);
  const colour = (name: string) => key(name).evaluate(el => getComputedStyle(el).backgroundColor);
  expect(await colour('7')).toBe('rgb(255, 255, 255)'); // digits: the page surface
  expect(await colour('MR')).toBe('rgb(242, 244, 246)'); // memory: the page's grey
  expect(await colour('÷')).toBe('rgb(232, 237, 249)'); // operators: the blue tint
  expect(await colour('C')).toBe('rgb(251, 233, 230)'); // clears: the red tint
  expect(await colour('=')).toBe('rgb(35, 66, 166)'); // equals: the navy of the primary buttons
  const colours = await Promise.all(['7', 'MR', '÷', 'C', '='].map(colour));
  expect(new Set(colours).size).toBe(5);
  expect(await page.locator('.calc-value').textContent()).toBe('0.');
});

test('a number typed after a result starts a new number, and an operator carries on from it', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press(['2', '+', '3', '=']);
  await expect(screen).toHaveText('5.');
  await press(['7']);
  await expect(screen).toHaveText('7.');
  await press(['C', '2', '+', '3', '=', '+', '1', '=']);
  await expect(screen).toHaveText('6.');
});

test('the screen shows one number at a time, as on the real calculator', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press(['1', '2']);
  await expect(screen).toHaveText('12.');
  await press(['+']);
  await expect(screen).toHaveText('12.');
  await press(['3']);
  await expect(screen).toHaveText('3.');
  await press(['=']);
  await expect(screen).toHaveText('15.');
  await press(['÷', '4', '=']);
  await expect(screen).toHaveText('3.75');
});

test('typing a number on the keyboard over a result starts a new number too', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press(['2', '+', '3', '=']);
  await page.keyboard.press('7');
  await expect(screen).toHaveText('7.');
  await page.keyboard.type('+1');
  await page.keyboard.press('Enter');
  await expect(screen).toHaveText('8.');
});

test('the root key works on the screen, or inside a sum with its bracket closing by itself', async ({ page }) => {
  const { screen, press, error } = await openCalculator(page);
  await press(['9', '√']);
  await expect(screen).toHaveText('3.');
  await press(['C', '2', '×', '√', '9', '=']);
  await expect(screen).toHaveText('6.');
  await expect(error).toHaveCount(0);
  await press(['C', '2', '×', '√']);
  await page.keyboard.press('Backspace');
  await press(['3', '=']);
  await expect(screen).toHaveText('6.');
});

test('memory recall replaces a half-typed number, and the M marks that memory is in use', async ({ page }) => {
  const { screen, press, memory } = await openCalculator(page);
  await expect(memory).toHaveCount(0);
  await press(['3', 'M+']);
  await expect(memory).toBeVisible();
  await press(['C', '5', 'MR']);
  await expect(screen).toHaveText('3.');
  await press(['C', '2', '×', 'MR', '=']);
  await expect(screen).toHaveText('6.');
  await press(['MC']);
  await expect(memory).toHaveCount(0);
  await press(['C', '0', '.', '1', 'M+', 'C', '0', '.', '2', 'M+', 'C', 'MR']);
  await expect(screen).toHaveText('0.3');
});

test('M+ adds the number on the screen, not the whole sum', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press(['2', '+', '3', 'M+', 'C', 'MR']);
  await expect(screen).toHaveText('3.');
  await press(['MC', 'C', '2', '+', '3', '=', 'M+', 'C', 'MR']);
  await expect(screen).toHaveText('5.');
});

test('± changes the sign of the number being typed or of the result, not of the whole sum', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press(['5', '±']);
  await expect(screen).toHaveText('-5.');
  await press(['C', '5', '+', '3', '±']);
  await expect(screen).toHaveText('-3.');
  await press(['=']);
  await expect(screen).toHaveText('2.');
  await press(['C', '2', '+', '3', '=', '±']);
  await expect(screen).toHaveText('-5.');
});

test('= and the memory keys do nothing, and show no error, when the screen is empty', async ({ page }) => {
  const { screen, press, error, memory } = await openCalculator(page);
  await press(['=', 'M+']);
  await expect(error).toHaveCount(0);
  await expect(screen).toHaveText('0.');
  await expect(memory).toHaveCount(0);
});

test('a division by zero shows ERROR and says why', async ({ page }) => {
  const { screen, press, error } = await openCalculator(page);
  await press(['7', '÷', '0', '=']);
  await expect(screen).toHaveText('ERROR');
  await expect(error).toContainText('Cannot divide by zero.');
  await press(['C']);
  await expect(screen).toHaveText('0.');
  await expect(error).toHaveCount(0);
});

test('CE wipes the number on the screen and keeps the rest of the sum', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press(['1', '2', '+', '3', '4', 'CE']);
  await expect(screen).toHaveText('12.');
  await press(['5', '=']);
  await expect(screen).toHaveText('17.');
  await press(['CE']);
  await expect(screen).toHaveText('0.');
});

test('the closing bracket is greyed out until a bracket is open', async ({ page }) => {
  const { key, screen, press } = await openCalculator(page);
  await expect(key(')')).toBeDisabled();
  await press(['(', '2', '+', '3']);
  await expect(key(')')).toBeEnabled();
  await press([')']);
  await expect(screen).toHaveText('5.');
  await expect(key(')')).toBeDisabled();
  await press(['×', '4', '=']);
  await expect(screen).toHaveText('20.');
});

test('a result chained into a sum keeps its precision: 1 ÷ 3 = × 3 = is 1', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press(['1', '÷', '3', '=']);
  await expect(screen).toHaveText('0.333333333333');
  await press(['×', '3', '=']);
  await expect(screen).toHaveText('1.');
});

test('Enter presses a key reached with Tab, but after clicking keys it is "="', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari and WebKit move between buttons with Option+Tab, not Tab: the next test covers them.');
  const { key, screen, press, memory } = await openCalculator(page);
  await press(['3', 'M+', 'C']);
  await expect(memory).toBeVisible();
  await key('MR').click(); // focus is on MR (and it recalled the 3)
  await page.keyboard.press('Tab'); // keyboard focus moves to MC
  await expect(key('MC')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(memory).toHaveCount(0); // Enter pressed MC, it did not calculate
  await key('C').click();
  await press(['5', '+', '5']);
  await page.keyboard.press('Enter'); // after clicking keys, Enter is "="
  await expect(screen).toHaveText('10.');
});

test('a very small result chained into a sum is not rounded to zero', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  const big = ['1', ...Array(11).fill('0')];
  await press(['1', '÷', ...big, '÷', ...big, '=']);
  await expect(screen).toHaveText('0.'); // too small for the screen, but the sum keeps every digit
  await press(['×', ...big, '×', ...big, '=']);
  await expect(screen).toHaveText('1.');
});

test('memory recall over a negative number being typed keeps the sign of the memory', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press(['3', '±', 'M+', 'C', '±', '5', 'MR']);
  await expect(screen).toHaveText('-3.');
  await press(['=']);
  await expect(screen).toHaveText('-3.');
  await press(['C', 'MR']);
  await expect(screen).toHaveText('-3.');
});

test('Enter presses a key reached with Alt+Tab as well, as in Safari', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', "Alt+Tab is Safari's way of moving between buttons; Firefox does not move focus with it.");
  const { key, press, memory } = await openCalculator(page);
  await press(['3', 'M+', 'C']);
  await expect(memory).toBeVisible();
  await key('MR').click();
  await page.keyboard.press('Alt+Tab');
  await expect(key('MC')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(memory).toHaveCount(0);
});

test('Transfer Display is greyed out on a multiple-choice question and fills the answer box of a number-entry question', async ({
  page,
}) => {
  await page.goto('/');
  const library = page.locator('.original');
  await oneSection(page);
  await library.getByRole('button', { name: /^Quantitative, Second · Easy,/ }).click();
  await library.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: /^Calculator/ }).click();
  const key = (name: string) => page.locator('.calculator-keys').getByRole('button', { name, exact: true });
  const press = async (keys: string[]) => {
    for (const k of keys) await key(k).click();
  };
  const screen = page.locator('.calc-value'),
    transfer = page.getByRole('button', { name: 'Transfer Display' });
  const box = page.locator('.desk-question .numeric input').first();
  await press(['1', '2', '+', '3', '=']);
  await expect(screen).toHaveText('15.');
  for (let i = 0; i < 14 && !(await box.count()); i++) {
    await expect(transfer).toBeDisabled();
    await page.getByRole('button', { name: /^Next/ }).click();
  }
  await expect(box).toBeVisible();
  await expect(transfer).toBeEnabled();
  await transfer.click();
  await expect(box).toHaveValue('15');
  await press(['÷', '4', '=']);
  await transfer.click();
  await expect(box).toHaveValue('3.75'); // the box takes the new number, it does not add to the old one
});

test('numbers go far past 99,999,999, with a comma between every three digits like GregMat', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press(['9', '9', '9', '9', '9', '9', '9', '9', '+', '1', '=']);
  await expect(screen).toHaveText('100,000,000.');
  await press(['C', ...'1234567890'.split('')]);
  await expect(screen).toHaveText('1,234,567,890.');
  await press(['C', ...'999999999999'.split(''), '×', '1', '0', '0', '0', '=']);
  await expect(screen).toHaveText('999,999,999,999,000.');
  await press(['C', '1', '2', '3', '4', '.', '5']);
  await expect(screen).toHaveText('1,234.5');
  await press(['C', '9', '9', '9']);
  await expect(screen).toHaveText('999.');
});

test('a number stops at 12 digits and one decimal point, and drops leading zeros', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press([...'1234567890123'.split('')]);
  await expect(screen).toHaveText('123,456,789,012.');
  await press(['C', '1', '.', '2', '.', '3']);
  await expect(screen).toHaveText('1.23');
  await press(['C', '0', '0', '7']);
  await expect(screen).toHaveText('7.');
  await press(['C', ...'999999999999'.split(''), '×', ...'1000000'.split(''), '=']);
  await expect(screen).toHaveText('ERROR');
});

test('after ERROR the keys wait for C, as on the real calculator', async ({ page }) => {
  const { screen, press, error } = await openCalculator(page);
  await press(['5', '÷', '0', '=']);
  await expect(screen).toHaveText('ERROR');
  await expect(error).toContainText('Press C to clear.');
  await press(['3', '+', '=']);
  await expect(screen).toHaveText('ERROR');
  await page.keyboard.press('7');
  await expect(screen).toHaveText('ERROR');
  await press(['C']);
  await expect(screen).toHaveText('0.');
  await expect(error).toHaveCount(0);
  await press(['3', '=']);
  await expect(screen).toHaveText('3.');
});

test('the frame turns blue while the keyboard goes to the calculator, and no hint text is shown', async ({ page }) => {
  const { key } = await openCalculator(page);
  const panel = page.locator('.calculator'),
    frame = () => panel.evaluate(el => getComputedStyle(el).borderTopColor);
  await expect(panel).toHaveClass(/active/);
  expect(await frame()).toBe('rgb(35, 66, 166)'); // the app blue
  await expect(page.getByText(/Keyboard active|use the keyboard|Escape closes/)).toHaveCount(0);
  await page.locator('.desk-count').click();
  await expect(panel).not.toHaveClass(/active/);
  expect(await frame()).toBe('rgb(92, 103, 120)'); // back to the grey outline
  await key('7').click();
  await expect(panel).toHaveClass(/active/);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('in a short landscape window the move and close bar stays in sight while the keys scroll', async ({ page }) => {
  const { key } = await openCalculator(page);
  await page.setViewportSize({ width: 667, height: 375 });
  await key('=').scrollIntoViewIfNeeded();
  const bar = await page.getByRole('group', { name: /Move calculator/ }).boundingBox();
  expect(bar!.y).toBeGreaterThanOrEqual(0);
  expect(bar!.y + bar!.height).toBeLessThan(120);
  await expect(page.getByRole('button', { name: 'Close Calculator' })).toBeInViewport();
});

test('the frame is a thin line, the keys have a flat shadow, and the close button is a plain round cross', async ({ page }) => {
  const { key } = await openCalculator(page);
  const panel = page.locator('.calculator');
  expect(await panel.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe('1px');
  expect(await panel.evaluate(el => getComputedStyle(el).boxShadow)).toContain('rgb(35, 66, 166) 0px 0px 0px 1px'); // active: one more pixel of blue, not three
  for (const name of ['7', 'MR', '÷', 'C', '='])
    expect(await key(name).evaluate(el => getComputedStyle(el).boxShadow), `${name} shadow`).toBe('rgb(180, 189, 201) 0px 2px 0px 0px');
  const close = page.getByRole('button', { name: 'Close Calculator' });
  expect(
    await close.evaluate(el => ({
      border: getComputedStyle(el).borderTopWidth,
      radius: getComputedStyle(el).borderRadius,
      svg: !!el.querySelector('svg'),
      text: el.textContent,
    })),
  ).toEqual({ border: '0px', radius: '50%', svg: true, text: '' });
  const box = (await close.boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([28, 28]);
  await close.click();
  await expect(panel).toHaveCount(0);
});

test("the close button stays a circle in a narrow computer window, where the top bar's buttons grow for thumbs", async ({ page }) => {
  await page.setViewportSize({ width: 540, height: 900 });
  await openCalculator(page);
  const box = (await page.getByRole('button', { name: 'Close Calculator' }).boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([28, 28]);
});

test('pointing at or tapping a key never turns C, CE or the operators blue-and-white: they keep their own hue', async ({ page }) => {
  const { key } = await openCalculator(page);
  const look = (name: string) =>
    key(name).evaluate(el => {
      const s = getComputedStyle(el);
      return { fill: s.backgroundColor, edge: s.borderTopColor };
    });
  for (const [name, edge] of [
    ['C', 'rgb(178, 58, 46)'],
    ['CE', 'rgb(178, 58, 46)'],
    ['÷', 'rgb(35, 66, 166)'],
    ['√', 'rgb(35, 66, 166)'],
  ]) {
    const rest = await look(name);
    await key(name).hover();
    const hover = await look(name);
    expect(hover.edge, `${name} outline while pointed at`).toBe(edge);
    expect(hover.fill, `${name} fill while pointed at is not white`).not.toBe('rgb(255, 255, 255)');
    expect(hover.fill).toBe(rest.fill);
    await page.mouse.move(0, 0);
  }
  await key('C').hover();
  await page.mouse.down();
  expect((await look('C')).edge).toBe('rgb(178, 58, 46)');
  await page.mouse.up();
});

test('a closed bracket is one number on the screen: ±, CE and the root key work on it', async ({ page }) => {
  const { screen, press } = await openCalculator(page);
  await press(['(', '2', '+', '7', ')']);
  await expect(screen).toHaveText('9.');
  await press(['±']);
  await expect(screen).toHaveText('-9.');
  await press(['±', '√']);
  await expect(screen).toHaveText('3.');
  await press(['=']);
  await expect(screen).toHaveText('3.');
  await press(['C', '5', '×', '(', '2', '+', '7', ')', 'CE', '3', '=']);
  await expect(screen).toHaveText('15.');
  await press(['C', '2', '+', '9', '√']);
  await expect(screen).toHaveText('3.');
  await press(['=']);
  await expect(screen).toHaveText('5.');
});

test('a bracket too large for the screen is an ERROR at once, and Transfer Display sends nothing', async ({ page }) => {
  await page.goto('/');
  const library = page.locator('.original');
  await oneSection(page);
  await library.getByRole('button', { name: /^Quantitative, Second · Easy,/ }).click();
  await library.getByRole('button', { name: 'Start Practice', exact: true }).click();
  await page.getByRole('button', { name: /^Calculator/ }).click();
  const key = (name: string) => page.locator('.calculator-keys').getByRole('button', { name, exact: true });
  const press = async (keys: string[]) => {
    for (const k of keys) await key(k).click();
  };
  const box = page.locator('.desk-question .numeric input').first();
  for (let i = 0; i < 14 && !(await box.count()); i++) await page.getByRole('button', { name: /^Next/ }).click();
  const transfer = page.getByRole('button', { name: 'Transfer Display' });
  await press([...'999999999999'.split(''), '×', '1', '0', '0', '0', '×', '1', '0', '0', '0', ')'.replace(')', '=')]);
  await expect(page.locator('.calc-value')).toHaveText('ERROR');
  await expect(transfer).toBeDisabled();
  await press(['C', '(', ...'999999999999'.split(''), '×', '1', '0', '0', '0', '×', '1', '0', '0', '0', ')']);
  await expect(page.locator('.calc-value')).toHaveText('ERROR');
  await expect(transfer).toBeDisabled();
  await expect(box).toHaveValue('');
  await press(['C', ...'999999999999'.split(''), '×', '1', '0', '0', '0', '+', '9', '9', '9', '=']);
  await expect(page.locator('.calc-value')).toHaveText('999,999,999,999,999.');
  await transfer.click();
  await expect(box).toHaveValue('999999999999999');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('a very small result fits the screen, with its decimal point in sight', async ({ page }) => {
    const { screen, press } = await openCalculator(page);
    const big = ['1', ...Array(10).fill('0')];
    await press(['1', '÷', ...big, '=', '÷', ...big, '=', '÷', ...big, '=', '÷', ...big, '=']);
    await expect(screen).toHaveText('0.');
    await press(['C', '2', '÷', '3', '÷', ...big, '=']);
    const fit = await page.locator('.calc-screen').evaluate(el => {
      const v = el.querySelector('.calc-value')!.getBoundingClientRect();
      return { text: v.width, box: el.clientWidth };
    });
    expect(fit.text).toBeLessThanOrEqual(fit.box - 24);
    expect((await screen.textContent())!.startsWith('0.')).toBe(true);
  });
});
