import { MAX_ESSAY_CHARACTERS } from './essays';

/** A saved IELTS session: Reading (one passage on its own, or `part` 0, the whole test), Writing (one task, `part` 1 or 2, or `part` 0, both tasks) or Listening (one part, 1 to 4, or `part` 0, the whole recording), timed or untimed. A Listening session has no deadline: the recording is its clock. */
export interface IeltsSession {
  schemaVersion: 1;
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  bookId: string;
  test: number;
  skill: 'reading' | 'writing' | 'listening';
  /** The passage, task or part practised, or 0 for the whole test (both tasks). */ part: number;
  /** null when untimed; a timed session runs to `deadline` (a time in ms), and keeps running while the page is closed. */
  durationSeconds: number | null;
  deadline: number | null;
  responses: Record<string, string>;
  marked: number[];
  /** Highlighted spans, by passage paragraph, and by question group from 10000 (`IeltsReading`). */ highlights: Record<
    string,
    [number, number][]
  >;
  /** Writing: what has been written, by task number ("1", "2"). A Reading session has none. */ essays?: Record<string, string>;
  /** Reading: the question looked at; Writing: the task looked at. */
  current: number;
  status: 'in_progress' | 'submitted';
  submittedAt?: string;
  /** A section of a Full Test (Listening, Reading and Writing back to back): the Full Test's id, and whether each next section waits for Start or begins at once. */
  sitting?: { id: string; gap: 'ready' | 'straight' };
}
export const PASSAGE_SECONDS = 20 * 60,
  WHOLE_SECONDS = 60 * 60;
/** The clock of a Writing session by part: Task 1 has 20 minutes, Task 2 has 40, both tasks 60. */
export const WRITING_SECONDS: Record<number, number> = { 0: 60 * 60, 1: 20 * 60, 2: 40 * 60 };
/** The longest typed answer and the most underlines in one paragraph a session keeps; the screen stops at these, so nothing it allows is refused when read back. */
export const MAX_ANSWER = 200,
  MAX_SPANS = 200;

export function createIeltsSession(
  input: {
    id: string;
    bookId: string;
    test: number;
    part: number;
    first: number;
    timed: boolean;
    skill?: 'reading' | 'writing' | 'listening';
  },
  now = Date.now(),
): IeltsSession {
  const skill = input.skill ?? 'reading',
    at = new Date(now).toISOString(),
    seconds = skill === 'writing' ? WRITING_SECONDS[input.part] : input.part === 0 ? WHOLE_SECONDS : PASSAGE_SECONDS; // a passage has 20 minutes, the whole test 60
  return {
    schemaVersion: 1,
    id: input.id,
    revision: 0,
    createdAt: at,
    updatedAt: at,
    bookId: input.bookId,
    test: input.test,
    skill,
    part: input.part,
    durationSeconds: input.timed ? seconds : null,
    deadline: input.timed ? now + seconds * 1000 : null,
    responses: {},
    marked: [],
    highlights: {},
    ...(skill === 'writing' ? { essays: {} } : {}),
    current: input.first,
    status: 'in_progress',
  };
}

/** A Listening test whose recording has begun now has a deadline: the recording and the check time. The recording cannot be restarted, so a test found unfinished after that is ended, not offered again. */
export function began(s: IeltsSession, seconds: number, now = Date.now()): IeltsSession {
  if (s.status === 'submitted' || s.deadline !== null) return s;
  return {
    ...s,
    durationSeconds: seconds,
    deadline: now + seconds * 1000,
    revision: s.revision + 1,
    updatedAt: new Date(now).toISOString(),
  };
}
/** The session after a change: one revision on, stamped now. A submitted session never changes. */
export function changed(
  s: IeltsSession,
  change: Partial<Pick<IeltsSession, 'responses' | 'marked' | 'highlights' | 'essays' | 'current'>>,
  now = Date.now(),
): IeltsSession {
  if (s.status === 'submitted') return s;
  return { ...s, ...change, revision: s.revision + 1, updatedAt: new Date(now).toISOString() };
}
export function submitted(s: IeltsSession, now = Date.now()): IeltsSession {
  if (s.status === 'submitted') return s;
  const at = new Date(now).toISOString();
  return { ...s, status: 'submitted', submittedAt: at, revision: s.revision + 1, updatedAt: at };
}
/** Seconds left on a timed session's clock, from its deadline; null when untimed. */
export const secondsLeft = (s: IeltsSession, now = Date.now()) =>
  s.deadline === null ? null : Math.max(0, Math.ceil((s.deadline - now) / 1000));

const date = (v: unknown) => typeof v === 'string' && v.length <= 64 && Number.isFinite(Date.parse(v));
const count = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
/** Whether a stored or imported value is a well-formed IELTS session. */
export function isIeltsSession(v: unknown): v is IeltsSession {
  const s = v as IeltsSession;
  return (
    !!s &&
    s.schemaVersion === 1 &&
    typeof s.id === 'string' &&
    s.id.length > 0 &&
    s.id.length <= 500 &&
    count(s.revision) &&
    date(s.createdAt) &&
    date(s.updatedAt) &&
    typeof s.bookId === 'string' &&
    s.bookId.length <= 100 &&
    count(s.test) &&
    (s.skill === 'reading' ||
      (s.skill === 'listening' && s.part <= 4) ||
      (s.skill === 'writing' && s.part <= 2 && s.current >= 1 && s.current <= 2)) &&
    count(s.part) &&
    count(s.current) &&
    (s.essays === undefined ||
      (!!s.essays &&
        typeof s.essays === 'object' &&
        Object.entries(s.essays).every(
          ([k, text]) => /^[12]$/.test(k) && typeof text === 'string' && text.length <= MAX_ESSAY_CHARACTERS,
        ))) &&
    (s.durationSeconds === null ? s.deadline === null : count(s.durationSeconds) && count(s.deadline)) &&
    !!s.responses &&
    typeof s.responses === 'object' &&
    Object.entries(s.responses).every(([k, a]) => /^\d+$/.test(k) && typeof a === 'string' && a.length <= MAX_ANSWER) &&
    Array.isArray(s.marked) &&
    s.marked.every(count) &&
    !!s.highlights &&
    typeof s.highlights === 'object' &&
    Object.entries(s.highlights).every(
      ([k, spans]) =>
        /^\d+$/.test(k) &&
        Array.isArray(spans) &&
        spans.length <= MAX_SPANS &&
        spans.every(p => Array.isArray(p) && p.length === 2 && count(p[0]) && count(p[1]) && p[0] < p[1]),
    ) &&
    (s.status === 'in_progress' || (s.status === 'submitted' && date(s.submittedAt))) &&
    (s.sitting === undefined ||
      (!!s.sitting &&
        typeof s.sitting.id === 'string' &&
        s.sitting.id.length > 0 &&
        s.sitting.id.length <= 500 &&
        (s.sitting.gap === 'ready' || s.sitting.gap === 'straight') &&
        s.part === 0))
  );
}
/** Only the supported fields, so an imported backup cannot carry anything else into the app. */
export const cleanIeltsSession = (s: IeltsSession): IeltsSession => ({
  schemaVersion: 1,
  id: s.id,
  revision: s.revision,
  createdAt: s.createdAt,
  updatedAt: s.updatedAt,
  bookId: s.bookId,
  test: s.test,
  skill: s.skill,
  part: s.part,
  durationSeconds: s.durationSeconds,
  deadline: s.deadline,
  responses: { ...s.responses },
  marked: [...s.marked],
  ...(s.essays ? { essays: { ...s.essays } } : {}),
  highlights: Object.fromEntries(Object.entries(s.highlights).map(([k, spans]) => [k, spans.map(([a, b]) => [a, b] as [number, number])])),
  current: s.current,
  status: s.status,
  ...(s.submittedAt ? { submittedAt: s.submittedAt } : {}),
  ...(s.sitting ? { sitting: { id: s.sitting.id, gap: s.sitting.gap } } : {}),
});
