import { cleanSessions, isSessions, type StudySession } from './studySessions';

/**
 * Card progress for one study sheet (Word List, Formal Words, Linking Words), scheduled as Anki's classic rules (SM-2) do.
 * A card not in `cards` is new. Saved like a session: in backups and in the Mac's sync file.
 * Version 1 (Know It / Not Yet, 2026-12-05) is read as a fresh start, as the user chose.
 */
export type CardState = {
  type: 'learn' | 'review' | 'relearn';
  due: number;
  ivl: number;
  ease: number;
  step: number;
  reps: number;
  lapses: number;
};
export type NewToday = { day: string; seen: Record<string, number>; more: Record<string, number> };
export interface CardProgress {
  schemaVersion: 2;
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  perDay: number;
  cards: Record<string, CardState>;
  today: NewToday;
  sessions?: StudySession[];
} // sessions: Previous Sessions (studySessions.ts); a record from before has none
type OldProgress = {
  schemaVersion: 1;
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  known: string[];
  notYet: string[];
};
export type Grade = 1 | 2 | 3 | 4; // Again, Hard, Good, Easy

const MAX_CARDS = 5000,
  MINUTE = 60_000,
  DAY = 86_400_000;
export const STEPS = [1, 10],
  RELEARN = [10],
  GRADUATE = 1,
  EASY_DAYS = 4,
  START_EASE = 2.5,
  MIN_EASE = 1.3,
  HARD = 1.2,
  EASY_BONUS = 1.3,
  MAX_DAYS = 36500,
  LEARN_AHEAD = 20 * MINUTE;
export const PER_DAY = [10, 20, 30];

const date = (v: unknown) => typeof v === 'string' && v.length <= 64 && Number.isFinite(Date.parse(v));
const key = (k: string) => k.length > 0 && k.length <= 300;
const keys = (v: unknown) =>
  Array.isArray(v) && v.length <= MAX_CARDS && v.every(k => typeof k === 'string' && key(k)) && new Set(v).size === v.length;
const record = (v: unknown, ok: (x: unknown) => boolean) =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.keys(v).length <= MAX_CARDS &&
  Object.entries(v).every(([k, x]) => key(k) && ok(x));
const count = (x: unknown) => Number.isSafeInteger(x) && (x as number) >= 0 && (x as number) <= MAX_CARDS;
const isState = (v: unknown) => {
  const c = v as CardState;
  return (
    !!c &&
    ['learn', 'review', 'relearn'].includes(c.type) &&
    Number.isSafeInteger(c.due) &&
    c.due >= 0 &&
    Number.isSafeInteger(c.ivl) &&
    c.ivl >= 0 &&
    c.ivl <= MAX_DAYS &&
    typeof c.ease === 'number' &&
    c.ease >= MIN_EASE &&
    c.ease <= 10 &&
    Number.isSafeInteger(c.step) &&
    c.step >= 0 &&
    c.step < 10 &&
    count(c.reps) &&
    Number.isSafeInteger(c.lapses) &&
    c.lapses >= 0
  );
};
const head = (p: { id: unknown; revision: unknown; createdAt: unknown; updatedAt: unknown }) =>
  typeof p.id === 'string' &&
  /^[a-z0-9-]+\/[a-z0-9-]+$/.test(p.id) &&
  p.id.length <= 100 &&
  Number.isSafeInteger(p.revision) &&
  (p.revision as number) >= 0 &&
  date(p.createdAt) &&
  date(p.updatedAt);

/** A saved record of either version: version 1 is still accepted (an older backup or sync file) and read as a fresh start. */
export function isCardProgress(v: unknown): v is CardProgress | OldProgress {
  const p = v as CardProgress,
    old = v as OldProgress;
  if (!p || !head(p)) return false;
  if (old.schemaVersion === 1) return keys(old.known) && keys(old.notYet);
  return (
    p.schemaVersion === 2 &&
    PER_DAY.includes(p.perDay) &&
    record(p.cards, isState) &&
    !!p.today &&
    /^(\d{4}-\d{2}-\d{2})?$/.test(p.today.day) && // '' before the first answer (New Cards a Day may be chosen first)
    record(p.today.seen, count) &&
    record(p.today.more, count) &&
    (p.sessions === undefined || isSessions(p.sessions))
  );
}
export function newProgress(id: string, now = Date.now()): CardProgress {
  const at = new Date(now).toISOString();
  return { schemaVersion: 2, id, revision: 0, createdAt: at, updatedAt: at, perDay: 20, cards: {}, today: { day: '', seen: {}, more: {} } };
}
/** Only the fields a record has, so a backup cannot bring in anything else; a version 1 record becomes a fresh one, keeping its revision so it still replaces the old copy. */
export function cleanCardProgress(p: CardProgress | OldProgress): CardProgress {
  if (p.schemaVersion === 1) return { ...newProgress(p.id), revision: p.revision, createdAt: p.createdAt, updatedAt: p.updatedAt };
  return {
    schemaVersion: 2,
    id: p.id,
    revision: p.revision,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    perDay: p.perDay,
    cards: Object.fromEntries(
      Object.entries(p.cards).map(([k, c]) => [
        k,
        { type: c.type, due: c.due, ivl: c.ivl, ease: c.ease, step: c.step, reps: c.reps, lapses: c.lapses },
      ]),
    ),
    today: { day: p.today.day, seen: { ...p.today.seen }, more: { ...p.today.more } },
    ...(p.sessions ? { sessions: cleanSessions(p.sessions) } : {}),
  };
}
const MAX_DECK = 40;
/** A short fingerprint of a text (FNV-1a), for a deck id that would be too long to keep. */
const fingerprint = (text: string) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
};
/** The id of the deck for the packs chosen: the headwords joined while that fits, else a short fingerprint of them (the id is a key in the record, which limits its length). */
export function packDeckId(prefix: string, heads: readonly string[]): string {
  if (!heads.length) return prefix;
  const joined = heads.join('+');
  return prefix.length + 1 + joined.length <= MAX_DECK ? `${prefix}:${joined}` : `${prefix}:~${fingerprint(joined)}`;
}
/** A record saved while a long choice of packs made a deck id over the limit, which made the whole record unreadable: the ids are shortened and the packs kept in their session. */
export function repairedProgress(v: unknown): unknown {
  const p = v as CardProgress;
  if (!p || typeof p !== 'object' || p.schemaVersion !== 2) return v;
  const long = (id: unknown): id is string => typeof id === 'string' && id.length > MAX_DECK && id.includes(':');
  const short = (id: string) => {
    const [prefix, joined] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
    return packDeckId(prefix, joined.split('+'));
  };
  const counts = (m: unknown) => {
    if (!m || typeof m !== 'object') return m;
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(m as Record<string, number>)) {
      const id = long(k) ? short(k) : k;
      out[id] = (out[id] ?? 0) + n;
    }
    return out;
  };
  const sessions = Array.isArray(p.sessions)
    ? p.sessions.map(s => (s && long(s.deck) ? { ...s, deck: short(s.deck), heads: s.deck.slice(s.deck.indexOf(':') + 1).split('+') } : s))
    : p.sessions;
  return {
    ...p,
    sessions,
    ...(p.today && typeof p.today === 'object' ? { today: { ...p.today, seen: counts(p.today.seen), more: counts(p.today.more) } } : {}),
  };
}
const bumped = (p: CardProgress, change: Partial<CardProgress>, now: number): CardProgress => ({
  ...p,
  ...change,
  revision: p.revision + 1,
  updatedAt: new Date(now).toISOString(),
});

/** A study day starts at 4 a.m. on the device's clock, as in Anki, so a late evening's reviews still count for that day. */
export function dayStart(now: number): number {
  const d = new Date(now);
  d.setHours(4, 0, 0, 0);
  if (d.getTime() > now) d.setDate(d.getDate() - 1);
  return d.getTime();
}
const addDays = (at: number, days: number) => {
  const d = new Date(at);
  d.setDate(d.getDate() + days);
  return d.getTime();
};
const dayName = (now: number) => {
  const d = new Date(dayStart(now));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const todayOf = (p: CardProgress, now: number): NewToday =>
  p.today.day === dayName(now) ? p.today : { day: dayName(now), seen: {}, more: {} };

/** Where a card goes after Again, Hard, Good or Easy (Anki's classic scheduler, without its random spread of days). */
export function scheduled(card: CardState | undefined, grade: Grade, now: number): CardState {
  const reviewIn = (ivl: number, ease: number, lapses: number, reps: number): CardState => ({
    type: 'review',
    due: addDays(dayStart(now), ivl),
    ivl,
    ease,
    step: 0,
    reps,
    lapses,
  });
  const c: CardState = card ?? { type: 'learn', due: now, ivl: 0, ease: START_EASE, step: 0, reps: 0, lapses: 0 },
    reps = c.reps + 1;
  if (c.type !== 'review') {
    const steps = c.type === 'relearn' ? RELEARN : STEPS,
      inMinutes = (m: number, step: number): CardState => ({ ...c, due: now + Math.round(m * MINUTE), step, reps });
    if (grade === 1) return inMinutes(steps[0], 0);
    if (grade === 2)
      return inMinutes(
        c.step === 0 && steps.length > 1 ? (steps[0] + steps[1]) / 2 : c.step === 0 ? steps[0] * 1.5 : steps[c.step],
        c.step,
      );
    if (grade === 3 && c.step + 1 < steps.length) return inMinutes(steps[c.step + 1], c.step + 1);
    const ivl = c.type === 'relearn' ? Math.max(1, c.ivl) + (grade === 4 ? 1 : 0) : grade === 4 ? EASY_DAYS : GRADUATE;
    return reviewIn(ivl, c.ease, c.lapses, reps);
  }
  if (grade === 1)
    return {
      type: 'relearn',
      due: now + RELEARN[0] * MINUTE,
      ivl: 1,
      ease: Math.max(MIN_EASE, c.ease - 0.2),
      step: 0,
      reps,
      lapses: c.lapses + 1,
    };
  const late = Math.max(0, Math.round((dayStart(now) - c.due) / DAY)); // a card answered days after it was due grows by them too, as in Anki
  const hard = Math.min(MAX_DAYS, Math.max(c.ivl + 1, Math.round(c.ivl * HARD))),
    good = Math.min(MAX_DAYS, Math.max(hard + 1, Math.round((c.ivl + late / 2) * c.ease)));
  const easy = Math.min(MAX_DAYS, Math.max(good + 1, Math.round((c.ivl + late) * c.ease * EASY_BONUS)));
  return grade === 2
    ? reviewIn(hard, Math.max(MIN_EASE, c.ease - 0.15), c.lapses, reps)
    : grade === 3
      ? reviewIn(good, c.ease, c.lapses, reps)
      : reviewIn(easy, c.ease + 0.15, c.lapses, reps);
}
/** When a card comes back, as the answer buttons say it: "1m", "10m", "4d", "1.5mo", "2y". */
export function comesBack(card: CardState, now: number): string {
  if (card.type === 'review') {
    const d = card.ivl;
    return d < 30 ? `${d}d` : d < 365 ? `${+(d / 30).toFixed(1)}mo` : `${+(d / 365).toFixed(1)}y`;
  }
  return `${Math.max(1, Math.round((card.due - now) / MINUTE))}m`;
}

/** The card is answered: its new place, and one new card used from today's allowance if it was new. */
export function answer(p: CardProgress, cardKey: string, deck: string, grade: Grade, now = Date.now()): CardProgress {
  const today = todayOf(p, now),
    fresh = !p.cards[cardKey];
  return bumped(
    p,
    {
      cards: { ...p.cards, [cardKey]: scheduled(p.cards[cardKey], grade, now) },
      today: fresh ? { ...today, seen: { ...today.seen, [deck]: (today.seen[deck] ?? 0) + 1 } } : today,
    },
    now,
  );
}
/** Study 10 More New Cards: today's allowance for this deck grows by `n`. */
export function moreNew(p: CardProgress, deck: string, n: number, now = Date.now()): CardProgress {
  const today = todayOf(p, now);
  return bumped(p, { today: { ...today, more: { ...today.more, [deck]: (today.more[deck] ?? 0) + n } } }, now);
}
export const withPerDay = (p: CardProgress, perDay: number, now = Date.now()) => bumped(p, { perDay }, now);
/** Undo: the record as it was before the last answer, saved as a newer revision so it replaces the answer everywhere. */
export const undone = (before: CardProgress, current: CardProgress, now = Date.now()): CardProgress => ({
  ...before,
  revision: current.revision + 1,
  updatedAt: new Date(now).toISOString(),
});

export type Counts = { fresh: number; learning: number; due: number };
const newLeft = (p: CardProgress, deck: string, now: number) => {
  const t = todayOf(p, now);
  return Math.max(0, p.perDay + (t.more[deck] ?? 0) - (t.seen[deck] ?? 0));
};
/** A deck's counts for today, as Anki's: new cards still allowed today, learning cards due within 20 minutes, learned cards due today. */
export function counts(p: CardProgress, deckKeys: readonly string[], deck: string, now = Date.now()): Counts {
  let fresh = 0,
    learning = 0,
    due = 0;
  for (const k of deckKeys) {
    const c = p.cards[k];
    if (!c) fresh++;
    else if (c.type === 'review') due += c.due <= now ? 1 : 0;
    else learning += c.due <= now + LEARN_AHEAD ? 1 : 0;
  }
  return { fresh: Math.min(fresh, newLeft(p, deck, now)), learning, due };
}
/** The next card: a learning card that is due, then a learned card due today, then a new card in the file's order, then a learning card up to 20 minutes early. */
export function nextCard(p: CardProgress, deckKeys: readonly string[], deck: string, now = Date.now()): string | null {
  const learning = deckKeys.filter(k => p.cards[k] && p.cards[k].type !== 'review').sort((a, b) => p.cards[a].due - p.cards[b].due);
  return (
    learning.find(k => p.cards[k].due <= now) ??
    deckKeys.find(k => p.cards[k]?.type === 'review' && p.cards[k].due <= now) ??
    (newLeft(p, deck, now) > 0 ? deckKeys.find(k => !p.cards[k]) : undefined) ??
    learning.find(k => p.cards[k].due <= now + LEARN_AHEAD) ??
    null
  );
}
/** How many of these cards come up tomorrow (learned cards due by the end of the next study day), new cards apart. */
export const dueTomorrow = (p: CardProgress, deckKeys: readonly string[], now = Date.now()) =>
  deckKeys.filter(k => p.cards[k] && p.cards[k].due < addDays(dayStart(now), 2)).length;
/** A card's place, for the ticks in the Read lists: learned (left learning), learning, or new. */
export const stage = (p: CardProgress, cardKey: string): 'learned' | 'learning' | 'new' =>
  !p.cards[cardKey] ? 'new' : p.cards[cardKey].type === 'review' ? 'learned' : 'learning';

export function shuffled<T>(list: readonly T[], random = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export type Level = 0 | 1 | 2;
export type Job = { meaning: string; level: Level };
/** Each marker of the Discourse Marker Table with every job it does there ("also" does three), in the table's order. */
export function markerJobs(table: readonly { meaning: string; levels: readonly (readonly string[])[] }[]): Map<string, Job[]> {
  const jobs = new Map<string, Job[]>();
  for (const row of table)
    row.levels.forEach((words, level) =>
      words.forEach(w => jobs.set(w, [...(jobs.get(w) ?? []), { meaning: row.meaning, level: level as Level }])),
    );
  return jobs;
}
export type QuizQuestion = { marker: string; job: Job; options: string[] };
const asked = (marker: string, job: Job, meanings: readonly string[], random: () => number): QuizQuestion => ({
  marker,
  job,
  options: shuffled(
    [
      job.meaning,
      ...shuffled(
        meanings.filter(m => m !== job.meaning),
        random,
      ).slice(0, 3),
    ],
    random,
  ),
});
/** The questions for these markers, in this order (a quiz gone on with); a marker that no longer has one job is left out. */
export const quizFor = (
  jobs: Map<string, Job[]>,
  meanings: readonly string[],
  markers: readonly string[],
  random = Math.random,
): QuizQuestion[] => markers.flatMap(m => (jobs.get(m)?.length === 1 ? [asked(m, jobs.get(m)![0], meanings, random)] : []));
/** A quiz of `size` markers that do one job only, each with its job and three other jobs to choose from. */
export function quiz(jobs: Map<string, Job[]>, meanings: readonly string[], size = 10, random = Math.random): QuizQuestion[] {
  const single = [...jobs].filter(([, js]) => js.length === 1);
  return shuffled(single, random)
    .slice(0, size)
    .map(([marker, [job]]) => asked(marker, job, meanings, random));
}

/** A card's name for a Formal Words pair: the file's own number, with "b" for the second row of a number used twice (37). */
/** The saved key of a Linking Words card: the marker as the file printed it before the 2026-12-05 formatting ("not only... but also"), so earlier progress still finds its card. */
export const markerKey = (marker: string) => marker.replace(' … ', '... ');

export function pairKeys(pairs: readonly { n: number }[]): string[] {
  const seen = new Set<number>();
  return pairs.map(p => {
    const key = seen.has(p.n) ? `${p.n}b` : String(p.n);
    seen.add(p.n);
    return key;
  });
}
