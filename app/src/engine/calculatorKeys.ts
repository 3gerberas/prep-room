import { calculate } from './calculator';

/** The number last calculated: what the display shows, and the full value behind it, so chained sums do not pick up rounding. */
export interface Held {
  text: string;
  value: number;
}
export interface CalcState {
  expression: string;
  held: Held | null;
  memory: number;
  error: string;
}
export const EMPTY: CalcState = { expression: '', held: null, memory: 0, error: '' };

/** What the display shows for a number: a whole number in full (up to 15 digits), anything else to 12 significant digits, never an exponent. */
export const formatNumber = (value: number) =>
  Number.isInteger(value) && Math.abs(value) < 1e15
    ? value.toFixed(0)
    : value.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 12 });
/** A number as plain decimal text at full precision, however large or small: 1e-21 is "0.000000000000000000001", never rounded to 0. */
export function fullText(value: number): string {
  const [mantissa, exponent] = value.toExponential().split('e'),
    sign = value < 0 ? '-' : '',
    digits = mantissa.replace(/[-.]/g, ''),
    point = Number(exponent) + 1;
  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`;
  return sign + (point >= digits.length ? digits + '0'.repeat(point - digits.length) : `${digits.slice(0, point)}.${digits.slice(point)}`);
}
const TRAILING_NUMBER = /(\d+\.?\d*|\.\d+)$/,
  PLAIN_NUMBER = /^-?(\d+\.?\d*|\.\d+)$/,
  STARTS_A_NUMBER = /^[0-9.(]$/;

/** True while the display shows a result nobody has touched: the next number starts afresh, an operator carries on from it. */
export const isFresh = (s: CalcState) => s.held !== null && s.expression === s.held.text;
export const startsNewNumber = (key: string) => STARTS_A_NUMBER.test(key);

/** Close any bracket still open, so "√(9" and "(2+3" calculate. */
export const closeBrackets = (expression: string) => {
  const open = [...expression].filter(c => c === '(').length - [...expression].filter(c => c === ')').length;
  return open > 0 ? expression + ')'.repeat(open) : expression;
};
/** The expression with the result at its start read at full precision instead of as shown. */
const withHeld = (expression: string, held: Held | null) => {
  if (!held || !expression.startsWith(held.text)) return expression;
  const next = expression[held.text.length];
  return next === undefined || /[+\-−×÷*/)]/.test(next) ? `(${fullText(held.value)})${expression.slice(held.text.length)}` : expression;
};
const valueOf = (s: CalcState) => calculate(withHeld(closeBrackets(s.expression), s.held));
/** A number may be typed up to 12 digits long, and a result may reach 15 digits (the most a number holds exactly); past that the screen says ERROR. */
const MAX_TYPED_DIGITS = 12,
  MAX_RESULT = 1e15;
const TOO_LARGE = 'The result is too large to show.';
const shown = (value: number): Held => {
  const text = formatNumber(value);
  if (Math.abs(value) >= MAX_RESULT || Math.abs(Number(text)) >= MAX_RESULT) throw Error(TOO_LARGE);
  return { text, value };
};

function evaluate(s: CalcState): CalcState {
  if (!s.expression.trim()) return s;
  try {
    const held = shown(valueOf(s));
    return { ...s, expression: held.text, held, error: '' };
  } catch (e) {
    return { ...s, error: (e as Error).message };
  }
}

function addToMemory(s: CalcState, sign: 1 | -1): CalcState {
  if (!s.expression.trim()) return s;
  const memory = s.memory + sign * entry(s).value;
  return Math.abs(memory) < MAX_RESULT ? { ...s, memory } : { ...s, error: 'Memory value is too large.' };
}

/** True when the text ends in a minus that makes the next number negative (at the start, or after an operator or bracket), not one that subtracts. */
const isUnaryMinus = (before: string) => {
  const text = before.trimEnd();
  if (!/[-−]$/.test(text)) return false;
  const rest = text.slice(0, -1).trimEnd();
  return rest === '' || /[+\-−×÷*/(]$/.test(rest);
};

/** Where the bracket that closes at the end of the text opens. */
const openingOf = (text: string) => {
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === ')') depth++;
    else if (text[i] === '(' && --depth === 0) return i;
  }
  return 0;
};

/** Where the last whole thing typed starts: a number, or a closed bracket, with any roots in front of it (-1 when the sum ends in an operator or an open bracket). */
function unitStart(e: string): number {
  let i = e.endsWith(')') ? openingOf(e) : (e.match(TRAILING_NUMBER)?.index ?? -1);
  if (i < 0) return -1;
  while (e[i - 1] === '√') i--;
  return i;
}
/** The same, with a minus sign in front of it when there is one. */
function unitWithSign(e: string): number {
  const i = unitStart(e),
    before = e.slice(0, i);
  return i >= 0 && isUnaryMinus(before) ? before.trimEnd().length - 1 : i;
}

/** The number the screen shows: the result, else the number being typed, else the last one typed; after a closing bracket or a root, its value. */
export function entry(s: CalcState): { text: string; value: number } {
  if (isFresh(s)) return { text: s.held!.text, value: s.held!.value };
  const e = s.expression.replace(/[+\-−×÷*/]+$/, ''); // an operator just pressed leaves the screen as it was
  if (!e) return { text: '0', value: 0 };
  const start = unitStart(e);
  if (start >= 0 && (e.endsWith(')') || e[start] === '√')) {
    try {
      const value = calculate(closeBrackets(e.slice(unitWithSign(e))));
      return { text: formatNumber(value), value };
    } catch {
      /* a half-made sum: show the last number instead */
    }
  }
  const last = [...e.matchAll(/\d+\.?\d*|\.\d+/g)].at(-1);
  if (!last) return { text: '0', value: 0 };
  const negative = isUnaryMinus(e.slice(0, last.index));
  return { text: (negative ? '-' : '') + last[0], value: (negative ? -1 : 1) * Number(last[0]) };
}
/** A number with a comma between every three digits of its whole part, as GregMat shows it: 1234567.5 reads 1,234,567.5. */
const withCommas = (text: string) => text.replace(/^-?\d+/, whole => whole.replace(/\B(?=(\d{3})+$)/g, ','));
const SCREEN_CHARACTERS = 20;
/** The number as the screen can hold it: a very long fraction is rounded to the decimals that fit (a result too small for that reads 0), the sum behind it keeps every digit. */
function onScreen(s: CalcState): string {
  const { text, value } = entry(s),
    [whole, fraction = ''] = text.split('.'),
    room = SCREEN_CHARACTERS - withCommas(whole).length - 1;
  if (fraction.length <= room) return text;
  const rounded = value.toFixed(Math.max(0, room)).replace(/\.?0+$/, '');
  return /^-?0?$/.test(rounded) ? '0' : rounded;
}
/** The screen text: the number with its decimal point, so a whole number reads "12.", as on the real calculator; "ERROR" after a mistake. */
export const displayOf = (s: CalcState) => {
  if (s.error) return 'ERROR';
  const text = withCommas(onScreen(s));
  return text.includes('.') ? text : `${text}.`;
};
/** What Transfer Display puts into an answer box: the number on the screen, without commas or the closing point. */
export const transferText = (s: CalcState) => (s.error ? '' : onScreen(s));
export const hasOpenBracket = (expression: string) =>
  [...expression].filter(c => c === '(').length > [...expression].filter(c => c === ')').length;

/** MR: with nothing, a result, or a half-typed number on the display, the memory takes its place; after an operator it goes in as a number. */
function recall(s: CalcState): CalcState {
  const text = formatNumber(s.memory),
    full = fullText(s.memory),
    wrapped = s.memory < 0 ? `(${full})` : full;
  if (!s.expression || isFresh(s)) return { ...s, expression: text, held: { text, value: s.memory } };
  const match = s.expression.match(TRAILING_NUMBER);
  if (match) {
    const before = s.expression.slice(0, match.index);
    return { ...s, expression: (isUnaryMinus(before) ? before.trimEnd().slice(0, -1) : before) + wrapped };
  }
  return { ...s, expression: s.expression + (s.expression.endsWith(')') ? '×' : '') + wrapped };
}

/** ± changes the sign of the number on the screen: a minus in front of the number, bracket or root being shown (or of the result), never of the whole sum. */
function negate(s: CalcState): CalcState {
  if (!s.expression) return { ...s, expression: '-' };
  if (isFresh(s)) {
    const value = -s.held!.value,
      held = shown(value);
    return { ...s, expression: held.text, held: { text: held.text, value } };
  }
  const i = unitStart(s.expression);
  if (i < 0) return s;
  const before = s.expression.slice(0, i);
  return { ...s, expression: (isUnaryMinus(before) ? before.trimEnd().slice(0, -1) : before + '-') + s.expression.slice(i) };
}

/** √ works on the number on the screen at once: a result or a plain number is replaced by its root; a number or bracket inside a sum gets the root put in front; after an operator it opens "√(", which closes by itself. */
function root(s: CalcState): CalcState {
  if (isFresh(s) || PLAIN_NUMBER.test(s.expression)) {
    const value = isFresh(s) ? s.held!.value : Number(s.expression);
    if (value < 0) return { ...s, error: 'Square root needs a nonnegative number.' };
    const held = shown(Math.sqrt(value));
    return { ...s, expression: held.text, held, error: '' };
  }
  const i = unitStart(s.expression);
  if (i < 0) return { ...s, expression: s.expression + '√(' };
  if (entry(s).value < 0) return { ...s, error: 'Square root needs a nonnegative number.' };
  const unit = s.expression.slice(i);
  return { ...s, expression: s.expression.slice(0, i) + '√' + (unit.endsWith(')') ? unit : `(${unit})`) };
}

/** CE wipes the number, bracket or root on the screen and leaves the rest of the sum; after a result it clears everything but the memory. */
function clearEntry(s: CalcState): CalcState {
  if (isFresh(s)) return { ...EMPTY, memory: s.memory };
  const i = unitWithSign(s.expression);
  return i < 0 ? s : { ...s, expression: s.expression.slice(0, i) };
}

const dropLast = (expression: string) => (expression.endsWith('√(') ? expression.slice(0, -2) : expression.slice(0, -1));

/** A digit, point, operator or bracket: a number has one point, no leading zeros and at most 12 digits; a number typed over a result starts afresh. */
function typeKey(s: CalcState, key: string): CalcState {
  const expression = isFresh(s) && startsNewNumber(key) ? '' : s.expression,
    number = expression.match(TRAILING_NUMBER)?.[0] ?? '';
  if (key === '.' && number.includes('.')) return s;
  if (/^\d$/.test(key)) {
    if (number === '0') return key === '0' ? s : { ...s, expression: expression.slice(0, -1) + key };
    if (number.replace('.', '').length >= MAX_TYPED_DIGITS) return s;
  }
  return { ...s, expression: expression + key };
}

/** ) closes a bracket, and a bracket whose value is too large for the screen is an ERROR at once, as an = would be. */
function closeBracket(s: CalcState): CalcState {
  if (!hasOpenBracket(s.expression)) return s;
  const next = { ...s, expression: s.expression + ')' };
  try {
    shown(entry(next).value);
  } catch (e) {
    return { ...next, error: (e as Error).message };
  }
  return next;
}

/** The calculator's whole behaviour: what each key does to the state. */
export function pressKey(state: CalcState, key: string): CalcState {
  if (state.error && key !== 'C') return state; // after ERROR only C answers, as on the real calculator
  const s = state;
  switch (key) {
    case 'C':
      return { ...EMPTY, memory: s.memory };
    case 'CE':
      return clearEntry(s);
    case 'MC':
      return { ...s, memory: 0 };
    case 'MR':
      return recall(s);
    case 'M+':
      return addToMemory(s, 1);
    case 'M−':
      return addToMemory(s, -1);
    case '=':
      return evaluate(s);
    case '⌫':
      return { ...s, expression: dropLast(s.expression) };
    case '±':
      return negate(s);
    case '√':
      return root(s);
    case ')':
      return closeBracket(s);
    default:
      return typeKey(s, key);
  }
}
