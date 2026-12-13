import { describe, expect, it } from 'vitest';
import { ieltsBooks } from '../src/content/ielts';
import { createIeltsSession, submitted, type IeltsSession } from '../src/engine/ieltsSessions';
import { kindAccuracy, partAverages, standing, testsDone, toRetry, wholeTests } from '../src/engine/ieltsProgress';
import { variants } from '../src/engine/ielts';

const c21 = ieltsBooks.find(b => b.id === 'ielts-cambridge-21')!,
  c20 = ieltsBooks.find(b => b.id === 'ielts-cambridge-20')!,
  books = [c21, c20];
const t0 = Date.parse('2026-11-10T10:00:00Z'),
  day = 86_400_000;
const session = (
  id: string,
  book: string,
  skill: 'listening' | 'reading' | 'writing',
  test: number,
  part: number,
  responses: Record<string, string>,
  at: number,
  done = true,
): IeltsSession => {
  const s = { ...createIeltsSession({ id, bookId: book, test, skill, part, first: 1, timed: false }, at), responses };
  return done ? submitted(s, at) : s;
};
/** The key's answers to the given questions of a Listening test (all 40 when none are given). */
const right = (book = c21, test = 1, only?: number[]) =>
  Object.fromEntries(
    Object.entries(book.listeningTests[test].answers)
      .filter(([n]) => !only || only.includes(+n))
      .map(([n, a]) => [n, variants(a[0])[0]]),
  );
const first = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('IELTS progress: where you stand and the whole tests over time', () => {
  const rows = [
    session('b', 'ielts-cambridge-21', 'listening', 2, 0, right(c21, 2, first(27)), t0 + 4 * day),
    session('a', 'ielts-cambridge-21', 'listening', 1, 0, right(c21, 1, first(22)), t0),
    session('c', 'ielts-cambridge-20', 'listening', 1, 0, right(c20, 1), t0 + 8 * day),
    session('p', 'ielts-cambridge-21', 'listening', 3, 2, {}, t0 + 9 * day), // a part, not a whole test
    session('u', 'ielts-cambridge-21', 'listening', 4, 0, {}, t0 + 10 * day, false), // not finished
    session('r', 'ielts-cambridge-21', 'reading', 1, 0, {}, t0 + 2 * day), // the other skill
  ];
  it('lists finished whole tests of both books, oldest first, with each test’s own range (none in Cambridge 20)', () => {
    const tests = wholeTests(books, rows, 'listening');
    expect(tests.map(t => [t.id, t.book, t.test, t.correct])).toEqual([
      ['a', 'C21', 1, 22],
      ['b', 'C21', 2, 27],
      ['c', 'C20', 1, 40],
    ]);
    expect(tests[0].range).toBe(1); // 22 is in the middle range of C21 Test 1 (20–28)
    expect(tests[2].range).toBe(-1); // Cambridge 20 prints no ranges
  });
  it('says where you stand: the latest, the first, the best and the change', () => {
    expect(standing(wholeTests(books, rows, 'listening'))).toMatchObject({ first: 22, best: 40, change: 18, latest: { id: 'c' } });
    expect(standing([])).toBeNull();
  });
});

describe('IELTS progress: where the marks go', () => {
  it('adds up the marks of each part over whole tests and parts practised alike', () => {
    const rows = [
      session('a', 'ielts-cambridge-21', 'listening', 1, 0, right(c21, 1, first(11)), t0),
      session('p', 'ielts-cambridge-21', 'listening', 2, 1, {}, t0 + day),
    ];
    expect(partAverages(books, rows, 'listening').map(p => [p.part, p.correct, p.total, p.attempts])).toEqual([
      [1, 10, 20, 2],
      [2, 1, 10, 1],
      [3, 0, 10, 1],
      [4, 0, 10, 1],
    ]);
  });
  it('gives each kind of question its share, weakest first, and compares the latest three attempts with the ones before', () => {
    const part1 = (id: string, at: number, answered: boolean) =>
      session(id, 'ielts-cambridge-21', 'listening', 1, 1, answered ? right(c21, 1, first(10)) : {}, at); // table 1–6, notes 7–10
    const kinds = kindAccuracy(
      books,
      [part1('1', t0, false), part1('2', t0 + day, true), part1('3', t0 + 2 * day, true), part1('4', t0 + 3 * day, true)],
      'listening',
    );
    expect(kinds.find(k => k.kind === 'table')).toMatchObject({ correct: 18, total: 24, percent: 75, recent: 100, before: 0 });
    expect(kinds.map(k => k.percent)).toEqual([...kinds.map(k => k.percent)].sort((a, b) => a - b));
    expect(kindAccuracy(books, [part1('2', t0, true)], 'listening').every(k => k.recent === undefined)).toBe(true); // too few attempts to compare
  });
});

describe('IELTS progress: tests done', () => {
  it('gives each test of a book its newest whole-test score and the parts practised on their own; Writing is not counted', () => {
    const rows = [
      session('a', 'ielts-cambridge-21', 'listening', 1, 0, {}, t0),
      session('b', 'ielts-cambridge-21', 'listening', 1, 0, right(c21, 1, [1, 2, 3]), t0 + day),
      session('p', 'ielts-cambridge-21', 'listening', 4, 2, {}, t0),
      session('q', 'ielts-cambridge-21', 'listening', 4, 1, {}, t0),
      session('w', 'ielts-cambridge-21', 'writing', 2, 1, {}, t0),
    ];
    expect(testsDone(c21, rows, 'listening')).toEqual([
      { bookId: 'ielts-cambridge-21', test: 1, correct: 3, total: 40, parts: [] },
      { bookId: 'ielts-cambridge-21', test: 2, parts: [] },
      { bookId: 'ielts-cambridge-21', test: 3, parts: [] },
      { bookId: 'ielts-cambridge-21', test: 4, parts: [1, 2] },
    ]);
  });
});

describe('IELTS progress: parts and passages to retry', () => {
  it('lists each part by its latest attempt, weakest first, and drops one whose latest attempt missed nothing', () => {
    const rows = [
      session('w', 'ielts-cambridge-21', 'listening', 1, 0, right(c21, 1, first(30)), t0), // whole test: Parts 1 to 3 right, Part 4 missed
      session('p2', 'ielts-cambridge-21', 'listening', 2, 2, right(c21, 2, [11, 12, 13, 14, 15, 16]), t0 + day), // Part 2 alone: 6 of 10
      session(
        'p2b',
        'ielts-cambridge-21',
        'listening',
        2,
        2,
        right(
          c21,
          2,
          first(20).filter(n => n > 10),
        ),
        t0 + 2 * day,
      ), // retried: all 10, so it leaves the list
      session('pu', 'ielts-cambridge-21', 'listening', 3, 3, {}, t0 + 3 * day, false), // not finished: not counted
      session('rd', 'ielts-cambridge-21', 'reading', 1, 1, {}, t0 + 4 * day), // the other skill
    ];
    const list = toRetry(books, rows, 'listening');
    expect(list.map(r => [r.test, r.part, r.correct, r.total, r.missed, r.whole])).toEqual([[1, 4, 0, 10, 10, true]]);
    expect(list[0]).toMatchObject({ bookId: 'ielts-cambridge-21', book: 'Cambridge IELTS 21', skill: 'listening' });
    expect(toRetry(books, rows, 'reading').map(r => [r.test, r.part, r.missed > 0])).toEqual([[1, 1, true]]);
  });
  it('puts the weakest share first, then the most missed, and counts an unanswered question as missed', () => {
    const rows = [
      session('a', 'ielts-cambridge-21', 'listening', 1, 1, right(c21, 1, first(5)), t0), // 5 of 10
      session('b', 'ielts-cambridge-21', 'listening', 1, 2, right(c21, 1, [11, 12, 13, 14, 15, 16, 17]), t0), // 7 of 10
      session('c', 'ielts-cambridge-20', 'listening', 1, 3, right(c20, 1, [21]), t0), // 1 of 10
    ];
    expect(toRetry(books, rows, 'listening').map(r => [r.bookId, r.part, r.correct])).toEqual([
      ['ielts-cambridge-20', 3, 1],
      ['ielts-cambridge-21', 1, 5],
      ['ielts-cambridge-21', 2, 7],
    ]);
  });
  it('is empty when nothing has been finished', () => {
    expect(toRetry(books, [], 'reading')).toEqual([]);
  });
});
