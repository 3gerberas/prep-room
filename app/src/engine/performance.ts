import type { Tag } from '../content/types';
import { TOPICS } from '../content/labels';
import type { Observation } from './progress';

/** Correct out of every response counted (an unanswered question counts as wrong, as everywhere on the Performance tab). */
export interface Tally {
  correct: number;
  total: number;
  percent: number | null;
}
export const tally = (rows: Observation[]): Tally => {
  const correct = rows.filter(r => r.correct).length;
  return { correct, total: rows.length, percent: rows.length ? Math.round((correct / rows.length) * 100) : null };
};

/** A date as YYYY-MM-DD on this device's own calendar, so a late-evening session counts on the day it was done. */
export const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
/** Midnight of the Monday that starts the week holding `date`. */
export function weekStart(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** Accuracy for each of the last `weeks` weeks, oldest first; a week with no answers has a null percent. */
export function weekly(rows: Observation[], now = new Date(), weeks = 12): (Tally & { start: string })[] {
  const first = addDays(weekStart(now), -7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, i) => {
    const from = addDays(first, 7 * i),
      to = addDays(from, 7);
    return {
      start: localDay(from),
      ...tally(
        rows.filter(r => {
          const at = new Date(r.at);
          return at >= from && at < to;
        }),
      ),
    };
  });
}

/** The last `weeks` weeks as columns of seven days (Monday first): how many questions were answered each day. Days after today are marked. */
export function calendar(rows: Observation[], now = new Date(), weeks = 12): { day: string; count: number; future: boolean }[][] {
  const counts = new Map<string, number>(),
    today = localDay(now);
  for (const r of rows) {
    const day = localDay(new Date(r.at));
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const first = addDays(weekStart(now), -7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = localDay(addDays(first, 7 * w + d));
      return { day, count: counts.get(day) ?? 0, future: day > today };
    }),
  );
}

/** Accuracy per topic, weakest first (fewer answers last among equals). Topics with no answers, and questions with no topic, are left out. */
export function topicTallies(
  rows: Observation[],
  tags: Record<string, Pick<Tag, 'topic'>>,
): (Tally & { topic: string; subject: 'quant' | 'verbal' })[] {
  return (['quant', 'verbal'] as const)
    .flatMap(subject => TOPICS[subject].map(topic => ({ topic, subject, ...tally(rows.filter(r => tags[r.questionId]?.topic === topic)) })))
    .filter(t => t.total > 0)
    .sort((a, b) => a.percent! - b.percent! || b.total - a.total);
}

/** How many answers a figure needs before it is drawn at full strength; fewer are shown, but faintly, with their count. */
export const FEW = 5;
