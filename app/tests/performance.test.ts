import { describe, expect, it } from 'vitest';
import { calendar, localDay, tally, topicTallies, weekly, weekStart } from '../src/engine/performance';
import type { Observation } from '../src/engine/progress';

/** One response on a local date and hour, correct or not, for a question id. */
const row = (questionId: string, at: Date, correct: boolean): Observation =>
  ({
    positionId: questionId,
    questionId,
    testId: 't',
    subject: 'quant',
    type: 'single_select',
    difficulty: 'easy',
    at: at.toISOString(),
    sourceId: 's',
    kind: 'practice',
    marked: false,
    status: correct ? 'correct' : 'incorrect',
    correct,
  }) as Observation;
const now = new Date(2026, 10, 18, 15); // Wednesday 18 November 2026, 3 pm local

describe('weeks', () => {
  it('start on Monday, on this device’s calendar', () => {
    expect(localDay(weekStart(now))).toBe('2026-11-16');
    expect(localDay(weekStart(new Date(2026, 10, 16, 0, 5)))).toBe('2026-11-16');
    expect(localDay(weekStart(new Date(2026, 10, 22, 23, 50)))).toBe('2026-11-16'); // Sunday late evening is still that week
  });
  it('give accuracy per week, oldest first, with empty weeks left empty', () => {
    const rows = [
      row('a', new Date(2026, 10, 17, 9), true),
      row('b', new Date(2026, 10, 17, 9), false),
      row('c', new Date(2026, 10, 3, 21), true),
    ];
    const w = weekly(rows, now, 4);
    expect(w.map(x => x.start)).toEqual(['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16']);
    expect(w.map(x => x.percent)).toEqual([null, 100, null, 50]);
    expect(w[3]).toMatchObject({ correct: 1, total: 2 });
  });
});

describe('the practice calendar', () => {
  it('has a column per week and a square per day, counting answers on the local day and marking the days still to come', () => {
    const rows = [
      row('a', new Date(2026, 10, 18, 23, 30), true),
      row('b', new Date(2026, 10, 18, 8), false),
      row('c', new Date(2026, 10, 9, 12), true),
    ];
    const c = calendar(rows, now, 2);
    expect(c).toHaveLength(2);
    expect(c.every(week => week.length === 7)).toBe(true);
    expect(c[0][0]).toEqual({ day: '2026-11-09', count: 1, future: false });
    expect(c[1][2]).toEqual({ day: '2026-11-18', count: 2, future: false });
    expect(c[1][3].future).toBe(true);
  });
});

describe('topics', () => {
  const tags = {
    a: { topic: 'geometry' },
    b: { topic: 'geometry' },
    c: { topic: 'algebra' },
    d: { topic: 'text-completion' },
    e: { topic: null },
  };
  it('are sorted weakest first, leaving out topics with no answers and questions with no topic', () => {
    const rows = [
      row('a', now, true),
      row('b', now, true),
      row('c', now, false),
      row('d', now, true),
      row('d', now, false),
      row('e', now, false),
    ];
    expect(topicTallies(rows, tags).map(t => [t.topic, t.subject, t.percent, t.total])).toEqual([
      ['algebra', 'quant', 0, 1],
      ['text-completion', 'verbal', 50, 2],
      ['geometry', 'quant', 100, 2],
    ]);
  });
  it('put the topic with more answers first when two are equally weak', () => {
    const rows = [row('c', now, false), row('d', now, false), row('d', now, false)];
    expect(topicTallies(rows, tags).map(t => t.topic)).toEqual(['text-completion', 'algebra']);
  });
  it('count an unanswered question as wrong, like the rest of the tab', () => {
    expect(tally([row('a', now, true), { ...row('b', now, false), status: 'unanswered' } as Observation])).toEqual({
      correct: 1,
      total: 2,
      percent: 50,
    });
    expect(tally([])).toEqual({ correct: 0, total: 0, percent: null });
  });
});
