import type { IeltsBook, IeltsGroup, ReadingTest } from '../content/ielts';
import type { IeltsSession } from './ieltsSessions';
import { scoreTest, rangeOf } from './ielts';

/**
 * IELTS progress for one scored skill (Listening or Reading; Writing and Speaking have no score), over both books together: where you stand, your
 * whole tests over time, where the marks go (by part and by kind of question, with the change), and which tests are done. Raw scores only.
 */
export type ScoredSkill = 'listening' | 'reading';
/** A finished whole test: its book ("C21"), test, time, raw score and the book's range it reached (-1 when that book prints none). */
export interface WholeTest {
  id: string;
  bookId: string;
  book: string;
  test: number;
  at: string;
  correct: number;
  total: number;
  range: number;
  ranges?: [number, number][];
  rangeText?: string[];
}
export interface Standing {
  latest: WholeTest;
  first: number;
  best: number;
  change: number;
  count: number;
}
export interface PartAverage {
  part: number;
  correct: number;
  total: number;
  attempts: number;
}
/** A kind of question: its share right over everything, and (with enough attempts) the share in the latest three attempts and in the ones before. */
export interface KindTally {
  kind: IeltsGroup['kind'];
  name: string;
  correct: number;
  total: number;
  percent: number;
  recent?: number;
  before?: number;
}
/** A Listening part or Reading passage whose latest attempt missed questions: what to retry. */
export interface RetryRow {
  bookId: string;
  book: string;
  test: number;
  skill: ScoredSkill;
  part: number;
  correct: number;
  total: number;
  missed: number;
  at: string;
  whole: boolean;
}
/** One test of a book: the newest whole-test score, if any, and the parts practised on their own. */
export interface TestDone {
  bookId: string;
  test: number;
  correct?: number;
  total?: number;
  parts: number[];
}

export const KIND_NAMES: Record<IeltsGroup['kind'], string> = {
  notes: 'Note and Summary Completion',
  table: 'Table Completion',
  tfng: 'True / False / Not Given',
  ynng: 'Yes / No / Not Given',
  pick: 'Matching',
  choice: 'Multiple Choice',
  choose: 'Choose Two',
};
/** How many of the latest attempts count as recent when a kind's share is compared with before. */
export const RECENT = 3;

const bookShort = (book: IeltsBook) => `C${/\d+$/.exec(book.label)?.[0] ?? book.label}`;
const testFor = (book: IeltsBook, skill: ScoredSkill, n: number): ReadingTest | undefined =>
  skill === 'listening' ? book.listeningTests[n] : book.readingTests[n];
const timeOf = (s: IeltsSession) => s.submittedAt ?? s.updatedAt;
const pct = (correct: number, total: number) => (total ? Math.round((correct / total) * 100) : 0);

/** Every finished session of a skill with its book and test, oldest first; one whose book or test is not in the app (an older library) is left out. */
function attempts(books: IeltsBook[], sessions: IeltsSession[], skill: ScoredSkill) {
  return sessions
    .filter(s => s.status === 'submitted' && s.skill === skill)
    .flatMap(s => {
      const book = books.find(b => b.id === s.bookId),
        test = book && testFor(book, skill, s.test);
      return book && test ? [{ s, book, test }] : [];
    })
    .sort((a, b) => timeOf(a.s).localeCompare(timeOf(b.s)));
}

export function wholeTests(books: IeltsBook[], sessions: IeltsSession[], skill: ScoredSkill): WholeTest[] {
  return attempts(books, sessions, skill)
    .filter(a => a.s.part === 0)
    .map(({ s, book, test }) => {
      const { correct, total } = scoreTest(test, 0, s.responses);
      return {
        id: s.id,
        bookId: book.id,
        book: bookShort(book),
        test: s.test,
        at: timeOf(s),
        correct,
        total,
        range: rangeOf(test.guidance, correct),
        ranges: test.guidance,
        rangeText: test.guidanceText,
      };
    });
}

export function standing(tests: WholeTest[]): Standing | null {
  if (!tests.length) return null;
  const latest = tests[tests.length - 1];
  return {
    latest,
    first: tests[0].correct,
    best: Math.max(...tests.map(t => t.correct)),
    change: latest.correct - tests[0].correct,
    count: tests.length,
  };
}

/** Marks per part (Listening Part 1 to 4, Reading Passage 1 to 3), from whole tests and parts practised alike. */
export function partAverages(books: IeltsBook[], sessions: IeltsSession[], skill: ScoredSkill): PartAverage[] {
  const sums = new Map<number, PartAverage>();
  for (const { s, test } of attempts(books, sessions, skill))
    for (const share of scoreTest(test, s.part, s.responses).shares) {
      const sum = sums.get(share.number) ?? { part: share.number, correct: 0, total: 0, attempts: 0 };
      sum.correct += share.correct;
      sum.total += share.total;
      sum.attempts++;
      sums.set(share.number, sum);
    }
  return [...sums.values()].sort((a, b) => a.part - b.part);
}

/** The share right by kind of question, weakest first; an unanswered question counts as wrong. With more than RECENT attempts at a kind, its latest RECENT are compared with the ones before. */
export function kindAccuracy(books: IeltsBook[], sessions: IeltsSession[], skill: ScoredSkill): KindTally[] {
  const byKind = new Map<IeltsGroup['kind'], { correct: number; total: number }[]>();
  for (const { s, test } of attempts(books, sessions, skill)) {
    const { grades } = scoreTest(test, s.part, s.responses),
      mine = new Map<IeltsGroup['kind'], { correct: number; total: number }>();
    for (const p of test.passages.filter(p => s.part === 0 || p.number === s.part))
      for (const g of p.groups) {
        const sum = mine.get(g.kind) ?? { correct: 0, total: 0 };
        for (let n = g.from; n <= g.to; n++) {
          sum.total++;
          if (grades[n] === 'correct') sum.correct++;
        }
        mine.set(g.kind, sum);
      }
    for (const [kind, sum] of mine) byKind.set(kind, [...(byKind.get(kind) ?? []), sum]);
  }
  const add = (rows: { correct: number; total: number }[]) =>
    rows.reduce((a, r) => ({ correct: a.correct + r.correct, total: a.total + r.total }), { correct: 0, total: 0 });
  return [...byKind]
    .map(([kind, rows]) => {
      const all = add(rows),
        tally: KindTally = { kind, name: KIND_NAMES[kind], ...all, percent: pct(all.correct, all.total) };
      if (rows.length > RECENT) {
        const recent = add(rows.slice(-RECENT)),
          before = add(rows.slice(0, -RECENT));
        tally.recent = pct(recent.correct, recent.total);
        tally.before = pct(before.correct, before.total);
      }
      return tally;
    })
    .sort((a, b) => a.percent - b.percent);
}

/** Each test of a book: the newest whole-test score, and the parts practised on their own. */
export function testsDone(book: IeltsBook, sessions: IeltsSession[], skill: ScoredSkill): TestDone[] {
  const mine = attempts([book], sessions, skill);
  return book.tests.map(({ number }) => {
    const here = mine.filter(a => a.s.test === number),
      whole = here.filter(a => a.s.part === 0).pop();
    const parts = [...new Set(here.filter(a => a.s.part > 0).map(a => a.s.part))].sort();
    if (!whole) return { bookId: book.id, test: number, parts };
    const { correct, total } = scoreTest(whole.test, 0, whole.s.responses);
    return { bookId: book.id, test: number, correct, total, parts };
  });
}

/**
 * The parts (Listening) or passages (Reading) to retry: for each one, its latest finished attempt, from a whole test or a part practised alone, and those with
 * a question missed (an unanswered one counts as missed), weakest share first, then the most missed.
 */
export function toRetry(books: IeltsBook[], sessions: IeltsSession[], skill: ScoredSkill): RetryRow[] {
  const latest = new Map<string, RetryRow>();
  for (const { s, book, test } of attempts(books, sessions, skill))
    for (const share of scoreTest(test, s.part, s.responses).shares)
      latest.set(`${book.id}/${s.test}/${share.number}`, {
        bookId: book.id,
        book: book.label,
        test: s.test,
        skill,
        part: share.number,
        correct: share.correct,
        total: share.total,
        missed: share.total - share.correct,
        at: timeOf(s),
        whole: s.part === 0,
      });
  return [...latest.values()]
    .filter(r => r.missed > 0)
    .sort(
      (a, b) =>
        a.correct / a.total - b.correct / b.total ||
        b.missed - a.missed ||
        a.bookId.localeCompare(b.bookId) ||
        a.test - b.test ||
        a.part - b.part,
    );
}
