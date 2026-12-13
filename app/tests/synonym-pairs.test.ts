import { describe, expect, it } from 'vitest';
import { pairWords } from '../src/components/SynonymPairs';

describe('choosing a partner for a word', () => {
  it('pairs both ways', () => {
    expect(pairWords({}, 'a', 'b')).toEqual({ a: 'b', b: 'a' });
  });
  it('frees the old partner when the word changes partner', () => {
    expect(pairWords({ a: 'b', b: 'a' }, 'a', 'c')).toEqual({ a: 'c', b: '', c: 'a' });
  });
  it('takes a partner from the pair it already belongs to', () => {
    expect(pairWords({ a: 'b', b: 'a' }, 'c', 'a')).toEqual({ a: 'c', b: '', c: 'a' });
  });
  it('lets a word be marked No partner, and frees its old partner', () => {
    expect(pairWords({ a: 'b', b: 'a' }, 'a', 'none')).toEqual({ a: 'none', b: '' });
  });
  it('clearing a word frees its partner and leaves it empty', () => {
    expect(pairWords({ a: 'b', b: 'a' }, 'a', '')).toEqual({ a: '', b: '' });
  });
  it('does not change anything else, and never changes the answers it was given', () => {
    const before = { a: 'b', b: 'a', c: 'none', d: '' };
    const copy = { ...before };
    expect(pairWords(before, 'd', 'e')).toEqual({ a: 'b', b: 'a', c: 'none', d: 'e', e: 'd' });
    expect(before).toEqual(copy);
  });
  it('picking the partner again from the other side keeps the pair', () => {
    expect(pairWords({ a: 'b', b: 'a' }, 'b', 'a')).toEqual({ a: 'b', b: 'a' });
  });
  it('leaves a No partner word alone when another word pairs with a different word', () => {
    expect(pairWords({ c: 'none' }, 'a', 'b')).toEqual({ c: 'none', a: 'b', b: 'a' });
  });
});

/** The rules as they were written inside the old pop-up menu code, kept here to prove the move to the new dropdown changed nothing. */
function earlierRules(responseValues: Record<string, string>, blankId: string, v: string) {
  const values = { ...responseValues, [blankId]: v };
  const previous = responseValues[blankId];
  if (previous && previous !== 'none' && values[previous] === blankId) values[previous] = '';
  if (v && v !== 'none') {
    for (const [id, partner] of Object.entries(values)) if (id !== blankId && partner === v) values[id] = '';
    const displaced = values[v];
    if (displaced && displaced !== 'none' && displaced !== blankId) values[displaced] = '';
    values[v] = blankId;
  }
  return values;
}

describe('same results as the earlier pop-up menu code', () => {
  it('for thousands of random choices among six words', () => {
    const words = ['a', 'b', 'c', 'd', 'e', 'f'];
    let seed = 12345;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    for (let run = 0; run < 300; run++) {
      let now: Record<string, string> = {};
      for (let step = 0; step < 30; step++) {
        const word = words[random(6)],
          options = ['', 'none', ...words.filter(w => w !== word)],
          choice = options[random(options.length)];
        const expected = earlierRules(now, word, choice);
        expect(pairWords(now, word, choice)).toEqual(expected);
        now = expected;
      }
    }
  });
});
