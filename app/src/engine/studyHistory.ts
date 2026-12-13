/** What the Previous Sessions page shows, worked out from the sessions of the three card sheets: the entries newest first, by study day, and this week. */
import { dayStart } from './study';
import { sessionsOf, type StudySession } from './studySessions';

export type Sheet = 'words' | 'formal' | 'linking' | 'trends' | 'numbers' | 'maps';
export type Entry = StudySession & { sheet: Sheet };
export const SHEET_NAMES: Record<Sheet, string> = {
  words: 'Word List',
  formal: 'Formal Words',
  linking: 'Linking Words',
  trends: 'Trend Words',
  numbers: 'Numbers and Dates',
  maps: 'Describing Maps',
};
/** The sheets of Writing Task 1; the others are Task 2's. */
export const TASK1: readonly Sheet[] = ['trends', 'numbers', 'maps'];

/** Every session of every sheet, newest first. */
export const entries = (records: Partial<Record<Sheet, { sessions?: StudySession[]; revision: number; updatedAt: string }>>): Entry[] =>
  (Object.keys(SHEET_NAMES) as Sheet[])
    .flatMap(sheet => (records[sheet] ? sessionsOf(records[sheet]!).map(s => ({ ...s, sheet })) : []))
    .sort((a, b) => b.at.localeCompare(a.at));

/** "Word List · Sublist 1"; a sheet with one deck is just its name. */
export const titleOf = (e: Entry) =>
  e.sheet === 'words' || e.sheet === 'maps' ? `${SHEET_NAMES[e.sheet]} · ${e.name}` : SHEET_NAMES[e.sheet];

/** A session that can be gone on with: a Cards session left before nothing was left to study, a Write round or Quiz left half-way. */
export const unfinished = (e: Entry) => (e.kind === 'cards' ? !e.done : e.done === false);
export const cardsIn = (e: Entry) => (e.grades ?? []).reduce((a, b) => a + b, 0);
/** Minutes spent, at least one once a card was answered. */
export const minutesOf = (e: Entry) => Math.max(1, Math.round((e.secs ?? 0) / 60));

const dayKey = (at: number) => dayStart(at);
/** The sessions of each study day (a day starts at 4 a.m., as in the cards), newest day first, with its name: Today, Yesterday or "Fri, Dec 4". */
export function byDay(list: readonly Entry[], now = Date.now()): { day: number; name: string; date: string; list: Entry[] }[] {
  const days = new Map<number, Entry[]>();
  for (const e of list) {
    const d = dayKey(Date.parse(e.at));
    days.set(d, [...(days.get(d) ?? []), e]);
  }
  const today = dayKey(now),
    yesterday = dayKey(today - 1);
  const long = (d: number) => new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return [...days]
    .sort((a, b) => b[0] - a[0])
    .map(([day, rows]) => ({
      day,
      list: rows,
      name: day === today ? 'Today' : day === yesterday ? 'Yesterday' : long(day),
      date: day === today || day === yesterday ? long(day) : '',
    }));
}

export type WeekDay = { letter: string; name: string; cards: number; studied: boolean; today: boolean };
/** This week, Monday to Sunday: a dot for each study day with the cards answered on it, and the totals. */
export function thisWeek(list: readonly Entry[], now = Date.now()) {
  const today = dayKey(now),
    at = new Date(today),
    monday = new Date(at);
  monday.setDate(at.getDate() - ((at.getDay() + 6) % 7));
  monday.setHours(4, 0, 0, 0);
  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const rows = list.filter(e => dayKey(Date.parse(e.at)) === d.getTime());
    return {
      letter: 'MTWTFSS'[i],
      name: d.toLocaleDateString('en-US', { weekday: 'short' }),
      cards: rows.reduce((n, e) => n + cardsIn(e), 0),
      studied: rows.length > 0,
      today: d.getTime() === today,
    };
  });
  const week = list.filter(e => {
    const d = dayKey(Date.parse(e.at));
    return d >= monday.getTime() && d <= today;
  });
  return {
    days,
    studied: days.filter(d => d.studied).length,
    cards: days.reduce((n, d) => n + d.cards, 0),
    writes: week.filter(e => e.kind === 'write').length,
    quizzes: week.filter(e => e.kind === 'quiz').length,
  };
}
