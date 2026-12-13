import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ieltsBooks, ready, SKILLS } from '../src/content/ielts';
import { rangeOf } from '../src/engine/ielts';
import { contentFile } from './realLibrary';

const book = ieltsBooks.find(b => b.id === 'ielts-cambridge-19')!;
const keyFile = JSON.parse(readFileSync(contentFile('ielts-cambridge-19/answer-key.json'), 'utf8')) as {
  tests: Record<
    string,
    Record<'listening' | 'reading', { answers: Record<string, string[]>; guidance: [number, number][]; eitherOrder: number[][] }>
  >;
};

describe('Cambridge IELTS 19', () => {
  it('is the third book and opens every skill, with the book’s own answer key', () => {
    expect(book.label).toBe('Cambridge IELTS 19');
    expect(book.answerKey).toBe(true);
    expect(SKILLS.map(([s]) => ready(book, s))).toEqual([true, true, true, true]);
  });
  it('has Listening and Reading answers equal to its key file, and the book’s score ranges for each test and skill', () => {
    for (const n of [1, 2, 3, 4])
      for (const skill of ['listening', 'reading'] as const) {
        const test = (skill === 'listening' ? book.listeningTests : book.readingTests)[n],
          key = keyFile.tests[String(n)][skill],
          ranges = test.guidance!;
        expect(test.answers).toEqual(key.answers);
        expect(ranges).toEqual(key.guidance);
        expect(ranges[0][0]).toBe(0);
        expect(ranges[2][1]).toBe(40);
        expect(ranges.map((r, i) => i === 0 || r[0] === ranges[i - 1][1] + 1)).toEqual([true, true, true]);
        expect([0, 40].map(c => rangeOf(ranges, c))).toEqual([0, 2]);
      }
  });
  it('has the two-answer pairs of its key in either order, and every question 1 to 40 in a group', () => {
    expect(keyFile.tests['1'].listening.eitherOrder).toEqual([
      [21, 22],
      [23, 24],
    ]);
    for (const n of [1, 2, 3, 4])
      for (const skill of ['listening', 'reading'] as const) {
        const test = (skill === 'listening' ? book.listeningTests : book.readingTests)[n];
        const covered = test.passages.flatMap(p => p.groups.flatMap(g => Array.from({ length: g.to - g.from + 1 }, (_, i) => g.from + i)));
        expect(covered).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
      }
  });
  it('has sixteen Listening recordings and an intro for every test, and a map for Test 1 Part 2', () => {
    for (const n of [1, 2, 3, 4]) {
      const a = book.listeningAudio[n];
      expect(a.parts.map(p => p.part)).toEqual([1, 2, 3, 4]);
      expect(a.intro.seconds).toBeGreaterThan(20);
      expect(a.parts.every(p => p.seconds > 300)).toBe(true);
    }
    const map = book.listeningTests[1].passages[1].groups.find(g => g.kind === 'pick' && g.figure);
    expect(map).toBeTruthy();
  });
  it('has the book’s Writing samples with their bands, and four Speaking cards of 4, 1 and 6 questions', () => {
    expect([1, 2, 3, 4].map(n => book.writingTests[n].tasks.map(t => t.sample?.band))).toEqual([
      ['6.5', '6'],
      ['6.5', '6'],
      ['6.5', '7'],
      ['5', '6'],
    ]);
    for (const n of [1, 2, 3, 4]) {
      const s = book.speakingTests[n];
      expect(s.part1.questions).toHaveLength(4);
      expect(s.part2.say.length).toBeGreaterThanOrEqual(3);
      expect(s.part3.flatMap(t => t.questions)).toHaveLength(6);
    }
  });
});
