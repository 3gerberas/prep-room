import { describe, expect, it } from 'vitest';
import {
  closeBrackets,
  displayOf,
  EMPTY,
  formatNumber,
  fullText,
  pressKey,
  transferText,
  type CalcState,
} from '../src/engine/calculatorKeys';

/** Press a row of keys, one character each, except the words MC MR M+ M− CE. */
const run = (keys: string, from: CalcState = EMPTY) =>
  [
    ...keys
      .replace(/M[CR+−]|CE/g, m => `\u0000${m}\u0000`)
      .split('\u0000')
      .flatMap(part => (/^(M[CR+−]|CE)$/.test(part) ? [part] : [...part])),
  ].reduce(pressKey, from);
const shows = (keys: string, from?: CalcState) => run(keys, from).expression;
const screen = (keys: string, from?: CalcState) => displayOf(run(keys, from));

describe('calculator keys', () => {
  it('does ordinary arithmetic with the on-screen keys', () => {
    expect(shows('2+3=')).toBe('5');
    expect(shows('2+3×4=')).toBe('14');
    expect(shows('(2+3)×4=')).toBe('20');
    expect(shows('7÷2=')).toBe('3.5');
    expect(shows('0.1+0.2=')).toBe('0.3');
    expect(run('7÷0=').error).toBe('Cannot divide by zero.');
  });

  it('1: a number typed after a result starts a new number; an operator carries on from the result', () => {
    expect(shows('2+3=7')).toBe('7');
    expect(shows('2+3=.')).toBe('.');
    expect(shows('2+3=+1=')).toBe('6');
    expect(shows('2+3=(1+1)×2=')).toBe('4');
    expect(shows('2+3=7', run('2+3=')).length).toBeGreaterThan(0);
  });

  it('2: the root key works on the display at once, or opens "√(" inside a sum, and open brackets close themselves', () => {
    expect(shows('9√')).toBe('3');
    expect(shows('2+3=√')).toBe('2.2360679775');
    expect(shows('2×√')).toBe('2×√(');
    expect(shows('2×√9=')).toBe('6');
    expect(shows('(2+3=')).toBe('5');
    expect(shows('√(16=')).toBe('4');
    expect(run('0−4=√').error).toBe('Square root needs a nonnegative number.');
    expect(closeBrackets('((1+2')).toBe('((1+2))');
    expect(closeBrackets('(1)+2')).toBe('(1)+2');
  });

  it('2: Backspace removes "√(" in one step', () => {
    expect(shows('2×√⌫')).toBe('2×');
    expect(shows('12⌫')).toBe('1');
  });

  it('3: memory recall replaces a half-typed number, or goes in after an operator', () => {
    const three = run('3M+C');
    expect(three.memory).toBe(3);
    expect(shows('5MR', three)).toBe('3');
    expect(shows('MR', three)).toBe('3');
    expect(shows('2×MR=', three)).toBe('6');
    expect(shows('2+5MR=', three)).toBe('5');
    expect(shows('(1+2)MR=', three)).toBe('9');
    const negative = run('3M−C');
    expect(shows('2×MR=', negative)).toBe('-6');
    expect(shows('2+5MR=', negative)).toBe('-1');
    expect(shows('MR', negative)).toBe('-3');
  });

  it('memory adds, subtracts and clears, and C keeps it', () => {
    expect(run('3M+C4M−').memory).toBe(-1);
    expect(run('3M+MC').memory).toBe(0);
    expect(run('3M+C7C').memory).toBe(3);
    expect(run('2+3M+').memory).toBe(3); // M+ adds the number on the screen, as on the real calculator
    expect(run('2+3=M+').memory).toBe(5);
    expect(run('(2+3)M+').memory).toBe(5);
  });

  it('4: ± changes the sign of the number being typed or of the result, not of the whole sum', () => {
    expect(shows('±')).toBe('-');
    expect(shows('5±')).toBe('-5');
    expect(shows('5±±')).toBe('5');
    expect(shows('5+3±')).toBe('5+-3');
    expect(shows('5−3±')).toBe('5−-3');
    expect(shows('5×3±')).toBe('5×-3');
    expect(shows('5×3±±')).toBe('5×3');
    expect(shows('5×3±=')).toBe('-15');
    expect(shows('2+3=±')).toBe('-5');
    expect(shows('2+3=±±')).toBe('5');
    expect(shows('5+')).toBe('5+');
    expect(shows('5+±')).toBe('5+');
    expect(shows('5+3±=')).toBe('2');
    expect(shows('5−3±=')).toBe('8');
    expect(screen('5+3±')).toBe('-3.');
  });

  it('5 and 7: = and the memory keys do nothing, and show no error, when the display is empty', () => {
    expect(run('=').error).toBe('');
    expect(run('M+').error).toBe('');
    expect(run('M−').error).toBe('');
    expect(run('=').expression).toBe('');
  });

  it('6: the memory is shown rounded like the display', () => {
    const memory = run('0.1M+C0.2M+').memory;
    expect(memory).not.toBe(0.3); // the stored number carries the usual float dust ...
    expect(formatNumber(memory)).toBe('0.3'); // ... the screen does not show it
  });

  it('8: a result chained into a sum keeps its full precision', () => {
    expect(shows('1÷3=×3=')).toBe('1');
    expect(shows('2÷3=×3=')).toBe('2');
    expect(shows('1÷3=')).toBe('0.333333333333'); // what the screen shows is still 12 digits
    expect(shows('1÷3=±×3=')).toBe('-1');
    expect(shows('1÷3=√')).toBe('0.57735026919');
  });

  it('after ERROR every key is ignored until C, which clears the sum but not the memory', () => {
    const wrong = run('5+×=');
    expect(wrong.error).not.toBe('');
    for (const key of ['3', '+', '=', '±', 'MR', '⌫', 'CE']) expect(pressKey(wrong, key)).toBe(wrong);
    expect(pressKey(wrong, 'C').error).toBe('');
    expect(shows('C3=', wrong)).toBe('3');
    expect(shows('5÷0=3=')).toBe('5÷0');
    expect(run('3M+5÷0=C').memory).toBe(3);
  });

  it('keeps a very small result exact when it is chained (no fraction limit)', () => {
    expect(shows('1÷100000000000÷100000000000=')).toBe('0.0000000000000000000001');
    expect(shows('1÷100000000000÷100000000000=×100000000000×100000000000=')).toBe('1');
    expect(shows('1÷3=×3=')).toBe('1');
  });

  it('numbers go far past 99,999,999: 12 digits typed, results to 15 digits, and ERROR beyond', () => {
    expect(screen('99999999+1=')).toBe('100,000,000.');
    expect(screen('999999999999')).toBe('999,999,999,999.');
    expect(screen('999999999999×1000=')).toBe('999,999,999,999,000.');
    expect(screen('999999999999×1000÷1000=')).toBe('999,999,999,999.');
    expect(displayOf(run('999999999999×1000000='))).toBe('ERROR');
    expect(run('999999999999×1000000=').error).toBe('The result is too large to show.');
    expect(displayOf(run('999999999999×999999999999='))).toBe('ERROR');
    expect(run('999999999999×1000=M+M+').error).toBe('Memory value is too large.');
    expect(run('999999999999×1000=M+').memory).toBe(999999999999000);
  });

  it('the screen puts a comma between every three digits of the whole part, as GregMat does', () => {
    expect(screen('999')).toBe('999.');
    expect(screen('1000')).toBe('1,000.');
    expect(screen('1234567')).toBe('1,234,567.');
    expect(screen('12345678')).toBe('12,345,678.');
    expect(screen('123456789012')).toBe('123,456,789,012.');
    expect(screen('99999999+1=')).toBe('100,000,000.');
    expect(screen('1234.5678')).toBe('1,234.5678');
    expect(screen('1234.')).toBe('1,234.');
    expect(screen('1234±')).toBe('-1,234.');
    expect(screen('999999999999×1000=')).toBe('999,999,999,999,000.');
    expect(screen('0.0001234')).toBe('0.0001234');
    expect(screen('1÷8000=')).toBe('0.000125');
    expect(shows('1234567')).toBe('1234567'); // the sum itself has none
    expect(transferText(run('1234567='))).toBe('1234567'); // and neither has what Transfer Display sends
    expect(transferText(run('1234.5±'))).toBe('-1234.5');
  });

  it('a number has at most 12 digits, one point and no leading zeros', () => {
    expect(shows('1234567890123')).toBe('123456789012');
    expect(shows('1234567890.123')).toBe('1234567890.12');
    expect(shows('12+1234567890123')).toBe('12+123456789012');
    expect(shows('0.123456789012')).toBe('0.12345678901'); // the leading 0 counts: the digits are what fills the screen
    expect(shows('1.2.3')).toBe('1.23');
    expect(shows('1..2')).toBe('1.2');
    expect(shows('007')).toBe('7');
    expect(shows('00')).toBe('0');
    expect(shows('0.05')).toBe('0.05');
    expect(shows('5+007')).toBe('5+7');
    expect(shows('2+3=007')).toBe('7');
    expect(shows('2+3=1.')).toBe('1.');
  });

  it('writes any number as plain decimal text at full precision', () => {
    for (const [value, text] of [
      [0, '0'],
      [0.5, '0.5'],
      [100, '100'],
      [123.456, '123.456'],
      [-2.5e3, '-2500'],
      [1e21, '1000000000000000000000'],
      [1.5e25, '15000000000000000000000000'],
      [1e-21, '0.000000000000000000001'],
      [-1e-7, '-0.0000001'],
      [1.234e-5, '0.00001234'],
    ] as const)
      expect(fullText(value)).toBe(text);
    for (const value of [1 / 3, Math.PI, 123456.789012345, 5e-324, 1.7976931348623157e308]) expect(Number(fullText(value))).toBe(value);
  });

  it('MR over a negative number being typed replaces the minus too, and keeps the sign of the memory', () => {
    const negative = run('3M−C'),
      positive = run('3M+C');
    expect(shows('±5MR=', negative)).toBe('-3');
    expect(shows('±5MR=', positive)).toBe('3');
    expect(shows('2×±5MR=', negative)).toBe('-6');
    expect(shows('2−5MR=', positive)).toBe('-1'); // a minus that subtracts stays
    expect(shows('2−5MR=', negative)).toBe('5');
  });

  it('MR inside a sum uses the full stored value, not the rounded display', () => {
    const third = run('1÷3=M+C');
    expect(shows('3×MR=', third)).toBe('1');
    expect(shows('MR+MR+MR=', third)).toBe('1');
    expect(shows('3×MR=', run('1÷3=M−C'))).toBe('-1');
  });

  it('the screen shows only one number, with its point, like the real calculator', () => {
    expect(displayOf(EMPTY)).toBe('0.');
    expect(screen('12')).toBe('12.');
    expect(screen('12+')).toBe('12.');
    expect(screen('12+3')).toBe('3.');
    expect(screen('12+3=')).toBe('15.');
    expect(screen('7÷2=')).toBe('3.5');
    expect(screen('5±')).toBe('-5.');
    expect(screen('5−3')).toBe('3.');
    expect(screen('(2+3)')).toBe('5.');
    expect(screen('(2+3)×')).toBe('5.');
    expect(screen('2×(')).toBe('2.');
    expect(screen('(')).toBe('0.');
    expect(screen('1.5')).toBe('1.5');
    expect(displayOf(run('7÷0='))).toBe('ERROR');
  });

  it('CE wipes the number on the screen and keeps the rest of the sum', () => {
    expect(shows('12+34CE')).toBe('12+');
    expect(shows('12+34CE5=')).toBe('17');
    expect(shows('5±CE')).toBe('');
    expect(shows('2+3=CE')).toBe('');
    expect(run('3M+2+3=CE').memory).toBe(3);
    expect(shows('12+CE')).toBe('12+');
  });

  it('the closing bracket works only while one is open', () => {
    expect(shows(')')).toBe('');
    expect(shows('(2+3))')).toBe('(2+3)');
    expect(shows('2+3=)')).toBe('5');
  });

  it('Transfer Display gives the number on the screen without its closing point', () => {
    expect(transferText(run('12'))).toBe('12');
    expect(transferText(run('7÷2='))).toBe('3.5');
    expect(transferText(run('5±'))).toBe('-5');
    expect(transferText(run('7÷0='))).toBe('');
  });

  it('a bracket too large for the screen is an ERROR when it closes, and nothing is transferred', () => {
    const big = run('(999999999999×1000×1000)');
    expect(displayOf(big)).toBe('ERROR');
    expect(big.error).toBe('The result is too large to show.');
    expect(transferText(big)).toBe('');
    expect(displayOf(run('(999999999999×1000)'))).toBe('999,999,999,999,000.');
    expect(displayOf(run('2×(999999999999×1000×1000)'))).toBe('ERROR');
  });

  it('a result reaches 15 whole digits in full, not rounded to 12', () => {
    expect(screen('999999999999×1000+999=')).toBe('999,999,999,999,999.');
    expect(transferText(run('999999999999×1000+999='))).toBe('999999999999999');
    expect(screen('999999999999×1000+1000=')).toBe('ERROR');
    expect(run('999999999999×1000+1000=').error).toBe('The result is too large to show.');
    expect(formatNumber(123456789012345)).toBe('123456789012345');
    expect(formatNumber(1 / 3)).toBe('0.333333333333');
  });

  it('a closed bracket is one number on the screen: ±, CE and the root key work on it', () => {
    expect(screen('(2+7)')).toBe('9.');
    expect(screen('(2+7)±')).toBe('-9.');
    expect(shows('(2+7)±=')).toBe('-9');
    expect(screen('(2+7)±±')).toBe('9.');
    expect(shows('5+(2+7)±=')).toBe('-4');
    expect(shows('(2+7)CE')).toBe('');
    expect(shows('5×(2+7)CE')).toBe('5×');
    expect(shows('5×(2+7)±CE')).toBe('5×');
    expect(screen('(2+7)√')).toBe('3.');
    expect(shows('(2+7)√=')).toBe('3');
    expect(shows('5×(2+7)√=')).toBe('15');
    expect(shows('(2+7)√√=')).toBe('1.73205080757');
    expect(run('(2+7)±√').error).toBe('Square root needs a nonnegative number.');
    expect(screen('(2+7)×')).toBe('9.');
  });

  it('a number inside a sum takes the root key too', () => {
    expect(screen('2+9√')).toBe('3.');
    expect(shows('2+9√=')).toBe('5');
    expect(shows('2×16√=')).toBe('8');
    expect(shows('2+9√±=')).toBe('-1');
    expect(shows('2×√9=')).toBe('6'); // after an operator the key still opens "√("
  });

  it('a very small result is rounded to what the screen holds, and the sum keeps every digit', () => {
    const tiny = run('1÷100000000000=÷100000000000=÷100000000000=÷100000000000=');
    expect(displayOf(tiny)).toBe('0.');
    expect(transferText(tiny)).toBe('0');
    expect(shows('×100000000000=×100000000000=×100000000000=×100000000000=', tiny)).toBe('1');
    expect(screen('1÷100000000=')).toBe('0.00000001');
    expect(screen('1234÷1000000000÷1000=')).toBe('0.000000001234');
    expect(displayOf(run('1÷3='))).toBe('0.333333333333');
    expect(displayOf(run('2÷3000000000='))).toBe('0.000000000666666667');
    expect(displayOf(run('0−2÷3000000000='))).toBe('-0.00000000066666667');
    for (const keys of ['1÷100000000000÷100000000000=', '9999÷7000000000000=', '0−1÷1000000000000000000=', '999999999999×1000+999='])
      expect(displayOf(run(keys)).length).toBeLessThanOrEqual(20);
  });
});
