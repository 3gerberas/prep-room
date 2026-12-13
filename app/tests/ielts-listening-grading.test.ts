import { describe, expect, it } from 'vitest';
import { ieltsBooks } from '../src/content/ielts';
import { questionsOf, scoreTest, variants } from '../src/engine/ielts';

const test = ieltsBooks.find(b => b.id === 'ielts-cambridge-21')!.listeningTests[1];
const score = (responses: Record<string, string>, part = 0) => scoreTest(test, part, responses);
/** What a candidate would type for each question: the key's first accepted answer. */
const typed = Object.fromEntries(Object.entries(test.answers).map(([n, key]) => [n, variants(key[0])[0]]));

describe("marking Listening Test 1 against the book's key", () => {
  it('gives 40 out of 40 when every question is answered from the key, and 10 for each part', () => {
    expect(score(typed)).toMatchObject({ correct: 40, total: 40 });
    for (const part of [1, 2, 3, 4]) expect(score(typed, part)).toMatchObject({ correct: 10, total: 10 });
  });

  it('gives 0 for nothing answered, and counts a blank or spaces-only box as unanswered', () => {
    expect(score({})).toMatchObject({ correct: 0, total: 40 });
    expect(score({ '2': '   ' }).grades[2]).toBe('unanswered');
  });

  it('ignores case, spaces and a full stop around a word, and accepts every form the key lists', () => {
    for (const given of ['weather', 'Weather', '  WEATHER  ', 'weather.']) expect(score({ '2': given }).grades[2], given).toBe('correct');
    for (const given of ['10', 'ten', 'Ten', '10 ']) expect(score({ '1': given }).grades[1], given).toBe('correct');
    for (const given of ['cafe', 'café', 'Café', 'CAFE']) expect(score({ '8': given }).grades[8], given).toBe('correct');
    for (const given of ['metal', 'metals', 'METALS']) expect(score({ '31': given }).grades[31], given).toBe('correct'); // the key is "metal(s)"
  });

  it('is exact otherwise: a different word, another form of the word or a longer answer is wrong', () => {
    expect(score({ '10': 'locker' }).grades[10]).toBe('incorrect'); // the key is "Lockers"
    expect(score({ '2': 'weather forecast' }).grades[2]).toBe('incorrect');
    expect(score({ '1': 'ten people' }).grades[1]).toBe('incorrect');
    expect(score({ '7': 'a towel' }).grades[7]).toBe('incorrect'); // ONE WORD ONLY
    expect(score({ '32': 'very slow' }).grades[32]).toBe('incorrect');
    expect(score({ '31': 'metal(s)' }).grades[31]).toBe('incorrect'); // the brackets in the key mean "with or without the s", they are not typed
  });

  it('takes a choose-two pair in either order, and a letter only once', () => {
    expect(score({ '21': 'B', '22': 'D' }).correct).toBe(2);
    expect(score({ '21': 'D', '22': 'B' }).correct).toBe(2);
    expect(score({ '21': 'B', '22': 'B' }).correct).toBe(1); // the same letter twice counts once
    expect(score({ '21': 'B', '22': 'C' }).correct).toBe(1); // C belongs to the other pair
    expect(score({ '23': 'E', '24': 'C' }).correct).toBe(2);
  });

  it('marks a single part out of 10 and the whole test out of 40, from the same answers', () => {
    const some = { '1': '10', '11': 'A', '21': 'B', '22': 'D', '31': 'metal' };
    expect(score(some).correct).toBe(5);
    expect([1, 2, 3, 4].map(p => score(some, p).correct)).toEqual([1, 1, 2, 1]);
  });

  it('lets every question be reached: the numbers, the groups and the key all agree', () => {
    const numbers = test.passages.flatMap(questionsOf).map(q => q.number);
    expect(numbers).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    for (const p of test.passages)
      for (const g of p.groups)
        if (g.kind === 'pick') for (const n of Object.keys(g.items)) expect(g.letters).toContain(test.answers[n][0]);
  });
});

describe('marking every live Listening test against its key', () => {
  const book = ieltsBooks.find(b => b.id === 'ielts-cambridge-21')!;
  it('gives 40 out of 40 when each question is answered from its key, whatever the test', () => {
    for (const t of Object.values(book.listeningTests)) {
      const answers = Object.fromEntries(Object.entries(t.answers).map(([n, key]) => [n, variants(key[0])[0]]));
      expect(scoreTest(t, 0, answers), `test ${t.test}`).toMatchObject({ correct: 40, total: 40 });
      for (const part of [1, 2, 3, 4]) expect(scoreTest(t, part, answers)).toMatchObject({ correct: 10, total: 10 });
    }
  });
  it('accepts every form a key lists, however long: a date may be written "the 13th of January" under ONE WORD AND/OR A NUMBER', () => {
    const t = book.listeningTests[2];
    if (!t) return;
    for (const given of ['the 13th of January', '13th January', '13 January', 'January 13th', '13.01']) {
      const ok = scoreTest(t, 1, { '1': given }).grades[1];
      expect(['correct', 'incorrect']).toContain(ok); // which forms the key lists is the book's; the keyed ones below must be right
    }
    expect(scoreTest(t, 1, { '1': 'the 13th of January' }).grades[1]).toBe('correct');
    expect(scoreTest(t, 1, { '1': '13 January' }).grades[1]).toBe('correct');
    expect(scoreTest(t, 1, { '1': '13.01' }).grades[1]).toBe('correct');
    expect(scoreTest(t, 1, { '1': '14 January' }).grades[1]).toBe('incorrect');
    expect(scoreTest(t, 1, { '2': 'forty-eight' }).grades[2]).toBe('correct');
  });
});
