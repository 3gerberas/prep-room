/**
 * Previous Sessions of IELTS Study (the user, 2026-12-06): a short log kept inside each sheet's card-progress record, so backups and sync carry it
 * with no new store. A Cards session starts at its first answer and grows with each one (leaving early loses nothing); a Write round or Quiz is
 * written when it ends. Only sessions with an answer are kept, the newest MAX_SESSIONS of a sheet.
 */
export type SessionKind = 'cards' | 'write' | 'quiz';
export type Missed = { key: string; text: string };
export interface StudySession {
  id: string;
  kind: SessionKind;
  at: string;
  name: string; // name: the deck or round ("Sublist 1", "All Sublists", "Formal Words")
  heads?: string[]; // Cards on Word List: the packs studied, kept here because a long choice of packs has only a short deck id
  deck?: string; // Cards: the deck; Write on Formal Words: the side written ("formal" or "informal")
  end?: string;
  secs?: number;
  grades?: number[];
  done?: boolean; // Cards: last answer, time spent (a pause of over 2 minutes counts 2), Again/Hard/Good/Easy counts, queue empty
  right?: number;
  total?: number;
  missed?: Missed[]; // Write and Quiz: questions answered so far (total), right among them, and what was missed
  rest?: string[]; // Write and Quiz left half-way (`done` false): the keys still to ask, the first MAX_REST, so Continue can go on
}
/** What a round carries when it is continued: the answers already given. */
export type Carry = { id: string; right: number; total: number; missed: Missed[] };
type Logged = { revision: number; updatedAt: string; sessions?: StudySession[] };

export const MAX_SESSIONS = 60,
  MAX_MISSED = 30,
  MAX_REST = 100,
  PAUSE_SECONDS = 120;
const text = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max;
const date = (v: unknown) => typeof v === 'string' && v.length <= 64 && Number.isFinite(Date.parse(v));
const count = (v: unknown, max = 5000) => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max;

function isSession(v: unknown): boolean {
  const s = v as StudySession;
  if (
    !s ||
    typeof s !== 'object' ||
    !text(s.id, 40) ||
    !['cards', 'write', 'quiz'].includes(s.kind) ||
    !date(s.at) ||
    !text(s.name, 60) ||
    (s.deck !== undefined && !text(s.deck, 40)) ||
    (s.heads !== undefined && !(Array.isArray(s.heads) && s.heads.length <= 1000 && s.heads.every(h => text(h, 40))))
  )
    return false;
  if (s.kind === 'cards')
    return (
      date(s.end) &&
      count(s.secs, 1_000_000) &&
      Array.isArray(s.grades) &&
      s.grades.length === 4 &&
      s.grades.every(n => count(n)) &&
      typeof s.done === 'boolean'
    );
  if (s.done !== undefined && typeof s.done !== 'boolean') return false;
  if (s.rest !== undefined && !(Array.isArray(s.rest) && s.rest.length <= MAX_REST && s.rest.every(k => text(k, 300)))) return false;
  return (
    count(s.total) &&
    count(s.right) &&
    s.right! <= s.total! &&
    Array.isArray(s.missed) &&
    s.missed.length <= MAX_MISSED &&
    s.missed.every(m => !!m && text(m.key, 300) && text(m.text, 120))
  );
}
export const isSessions = (v: unknown): v is StudySession[] =>
  Array.isArray(v) && v.length <= MAX_SESSIONS && v.every(isSession) && new Set(v.map(s => s.id)).size === v.length;

/** Only the fields a session has, so a backup cannot bring in anything else. */
export const cleanSessions = (list: readonly StudySession[]): StudySession[] =>
  list.map(s =>
    s.kind === 'cards'
      ? {
          id: s.id,
          kind: s.kind,
          at: s.at,
          name: s.name,
          ...(s.deck ? { deck: s.deck } : {}),
          ...(s.heads ? { heads: [...s.heads] } : {}),
          end: s.end,
          secs: s.secs,
          grades: [...s.grades!],
          done: s.done,
        }
      : {
          id: s.id,
          kind: s.kind,
          at: s.at,
          name: s.name,
          ...(s.deck ? { deck: s.deck } : {}),
          right: s.right,
          total: s.total,
          missed: s.missed!.map(m => ({ key: m.key, text: m.text })),
          ...(s.done === undefined ? {} : { done: s.done }),
          ...(s.rest ? { rest: [...s.rest] } : {}),
        },
  );

const stamped = <T extends Logged>(p: T, sessions: StudySession[], now: number): T => ({
  ...p,
  sessions: sessions.slice(0, MAX_SESSIONS),
  revision: p.revision + 1,
  updatedAt: new Date(now).toISOString(),
});
/** A short id for a new session. */
export const newSessionId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
/** The record's sessions, newest first. */
export const sessionsOf = (p: Logged): readonly StudySession[] => p.sessions ?? [];

/**
 * A card was answered in the session `id`: its entry is made or grown. The answer itself has already been saved as a new revision, so this
 * only adds the entry to that same record, without a revision of its own.
 */
export function loggedAnswer<T extends Logged>(
  p: T,
  info: { id: string; name: string; deck: string; heads?: string[] },
  grade: 1 | 2 | 3 | 4,
  done: boolean,
  now = Date.now(),
): T {
  const list = [...sessionsOf(p)],
    at = list.findIndex(s => s.id === info.id),
    old = list[at];
  const gap = old ? Math.min(PAUSE_SECONDS, Math.max(0, Math.round((now - Date.parse(old.end!)) / 1000))) : 0;
  const grades = [...(old?.grades ?? [0, 0, 0, 0])];
  grades[grade - 1]++;
  const next: StudySession = {
    id: info.id,
    kind: 'cards',
    at: old?.at ?? new Date(now).toISOString(),
    name: info.name,
    deck: info.deck,
    ...(info.heads?.length ? { heads: info.heads } : {}),
    end: new Date(now).toISOString(),
    secs: (old?.secs ?? 0) + gap,
    grades,
    done,
  };
  if (old) list[at] = next;
  else list.unshift(next);
  return { ...p, sessions: list.slice(0, MAX_SESSIONS) };
}

/**
 * A Write round or the quiz went on or ended: its one entry is made or brought up to date (it keeps its start, and its place in the list). Saved as a
 * revision of its own. Half-way (`done` false) it keeps the keys still to ask, so the entry can be continued; with nothing left to ask it is done.
 */
export function loggedRound<T extends Logged>(
  p: T,
  round: {
    id: string;
    kind: 'write' | 'quiz';
    name: string;
    deck?: string;
    right: number;
    total: number;
    missed: Missed[];
    done: boolean;
    rest?: string[];
  },
  now = Date.now(),
): T {
  const list = [...sessionsOf(p)],
    at = list.findIndex(s => s.id === round.id),
    over = round.done || !round.rest?.length;
  const entry: StudySession = {
    id: round.id,
    kind: round.kind,
    at: list[at]?.at ?? new Date(now).toISOString(),
    name: round.name,
    ...(round.deck ? { deck: round.deck } : {}),
    right: round.right,
    total: round.total,
    missed: round.missed.slice(0, MAX_MISSED).map(m => ({ key: m.key.slice(0, 300), text: m.text.slice(0, 120) })),
    done: over,
    ...(over ? {} : { rest: round.rest!.slice(0, MAX_REST) }),
  };
  if (at >= 0) list[at] = entry;
  else list.unshift(entry);
  return stamped(p, list, now);
}
