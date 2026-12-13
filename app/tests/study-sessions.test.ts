import { describe, expect, it } from 'vitest';
import {
  answer,
  cleanCardProgress,
  isCardProgress,
  markerJobs,
  newProgress,
  packDeckId,
  quizFor,
  repairedProgress,
  undone,
  type CardProgress,
} from '../src/engine/study';
import { byDay, entries, thisWeek, unfinished, type Entry } from '../src/engine/studyHistory';
import { isSessions, loggedAnswer, loggedRound, MAX_REST, MAX_SESSIONS, PAUSE_SECONDS, sessionsOf } from '../src/engine/studySessions';

const t0 = Date.parse('2026-12-06T09:00:00'),
  info = { id: 'a1', name: 'Sublist 1', deck: '1' };
const first = () => loggedAnswer(answer(newProgress('writing-2/words'), 'abandon', '1', 3, t0), info, 3, false, t0);

describe('a Cards session', () => {
  it('starts at its first answer and grows with each one', () => {
    let p = first();
    p = loggedAnswer(answer(p, 'abstract', '1', 1, t0 + 20_000), info, 1, false, t0 + 20_000);
    p = loggedAnswer(answer(p, 'access', '1', 4, t0 + 50_000), info, 4, true, t0 + 50_000);
    expect(sessionsOf(p)).toHaveLength(1);
    expect(sessionsOf(p)[0]).toMatchObject({
      kind: 'cards',
      name: 'Sublist 1',
      deck: '1',
      grades: [1, 0, 1, 1],
      secs: 50,
      done: true,
      at: new Date(t0).toISOString(),
    });
  });
  it('counts a long pause as two minutes', () => {
    const p = loggedAnswer(answer(first(), 'abstract', '1', 3, t0 + 3_600_000), info, 3, false, t0 + 3_600_000);
    expect(sessionsOf(p)[0].secs).toBe(PAUSE_SECONDS);
  });
  it('is its own entry for another session id, newest first', () => {
    const p = loggedAnswer(first(), { ...info, id: 'b2' }, 2, false, t0 + 86_400_000);
    expect(sessionsOf(p).map(s => s.id)).toEqual(['b2', 'a1']);
  });
  it('keeps only the newest 60 of a sheet', () => {
    let p = first();
    for (let i = 0; i < MAX_SESSIONS + 5; i++) p = loggedAnswer(p, { ...info, id: `s${i}` }, 3, false, t0 + i * 1000);
    expect(sessionsOf(p)).toHaveLength(MAX_SESSIONS);
    expect(sessionsOf(p)[0].id).toBe(`s${MAX_SESSIONS + 4}`);
  });
  it('is undone with its answer', () => {
    const before = newProgress('writing-2/words'),
      now = answer(before, 'abandon', '1', 3, t0),
      p = loggedAnswer(now, info, 3, false, t0);
    expect(sessionsOf(undone(before, p))).toEqual([]);
  });
});

describe('a Write round or quiz', () => {
  const round = {
    id: 'w1',
    kind: 'write' as const,
    name: 'Sublist 1',
    right: 8,
    total: 10,
    done: true,
    missed: [
      { key: 'seek:past tense:seek', text: 'sought' },
      { key: 'x', text: 'undertook' },
    ],
  };
  it('is one entry with its score and what was missed, as a new revision', () => {
    const p = loggedRound(newProgress('writing-2/words'), round, t0);
    expect(p.revision).toBe(1);
    expect(sessionsOf(p)[0]).toMatchObject({ kind: 'write', right: 8, total: 10, missed: round.missed });
  });
  it('is written once, however many times the end is reported', () => {
    const p = loggedRound(loggedRound(newProgress('writing-2/words'), round, t0), round, t0 + 1);
    expect(sessionsOf(p)).toHaveLength(1);
  });
  it('is listed half-way, with the keys still to ask, and keeps its start and its place as it goes on', () => {
    const half = { ...round, right: 1, total: 2, done: false, rest: ['k3', 'k4'] };
    let p = loggedRound(newProgress('writing-2/words'), half, t0);
    p = loggedAnswer(p, { id: 'c', name: 'Sublist 1', deck: '1' }, 3, false, t0 + 500); // a Cards session made after it, so it is first in the list
    p = loggedRound(p, { ...half, right: 2, total: 3, rest: ['k4'] }, t0 + 1000);
    const w = sessionsOf(p).find(s => s.id === 'w1')!;
    expect(w).toMatchObject({ done: false, right: 2, total: 3, rest: ['k4'], at: new Date(t0).toISOString() });
    expect(sessionsOf(p).map(s => s.id)).toEqual(['c', 'w1']);
    expect(unfinished({ ...w, sheet: 'words' })).toBe(true);
    expect(isCardProgress(p)).toBe(true);
  });
  it('is finished once nothing is left to ask, even if the last answer was not moved on from', () => {
    const w = sessionsOf(loggedRound(newProgress('writing-2/words'), { ...round, done: false, rest: [] }, t0))[0];
    expect(w.done).toBe(true);
    expect(w.rest).toBeUndefined();
  });
  it('keeps at most MAX_REST keys to go on with, and refuses more', () => {
    const rest = Array.from({ length: MAX_REST + 20 }, (_, i) => `k${i}`);
    expect(sessionsOf(loggedRound(newProgress('writing-2/words'), { ...round, done: false, rest }, t0))[0].rest).toHaveLength(MAX_REST);
    const good = sessionsOf(loggedRound(newProgress('writing-2/words'), { ...round, done: false, rest: ['k'] }, t0))[0];
    expect(isSessions([{ ...good, rest }])).toBe(false);
    expect(isSessions([{ ...good, done: 'no' }])).toBe(false);
  });
  it('a Cards session is unfinished until nothing is left to study', () => {
    const left = { ...sessionsOf(first())[0], sheet: 'words' as const };
    expect(unfinished(left)).toBe(true);
    expect(unfinished({ ...left, done: true })).toBe(false);
  });
});

describe('a quiz gone on with', () => {
  const jobs = markerJobs([
    { meaning: 'Addition', levels: [['also'], ['moreover'], []] },
    { meaning: 'Contrast', levels: [['but'], ['however', 'also'], []] },
  ]);
  it('asks for the markers left, in order, each with its job among the choices; one that no longer has one job is left out', () => {
    const qs = quizFor(jobs, ['Addition', 'Contrast', 'Time'], ['but', 'moreover', 'also', 'gone']);
    expect(qs.map(q => q.marker)).toEqual(['but', 'moreover']); // "also" does two jobs; "gone" is not in the table
    expect(qs[0].options).toContain('Contrast');
  });
});

describe('the saved record', () => {
  it('still loads without sessions (an older backup or sync file), and with them', () => {
    expect(isCardProgress(newProgress('writing-2/words'))).toBe(true);
    expect(isCardProgress(first())).toBe(true);
    expect(cleanCardProgress(first()).sessions).toHaveLength(1);
    expect('sessions' in cleanCardProgress(newProgress('writing-2/words'))).toBe(false);
  });
  it('refuses a bad session', () => {
    const good = sessionsOf(first())[0];
    for (const bad of [
      { ...good, kind: 'game' },
      { ...good, grades: [1, 2, 3] },
      { ...good, at: 'later' },
      { ...good, secs: -1 },
      { ...good, name: '' },
    ])
      expect(isCardProgress({ ...first(), sessions: [bad] })).toBe(false);
    expect(isSessions([good, good])).toBe(false); // one id twice
    expect(
      isCardProgress({ ...first(), sessions: [{ id: 'w', kind: 'write', at: good.at, name: 'x', right: 5, total: 3, missed: [] }] }),
    ).toBe(false); // more right than asked
  });
  it('keeps only the fields a session has', () => {
    const p = cleanCardProgress({ ...first(), sessions: [{ ...sessionsOf(first())[0], extra: 'x' } as never] });
    expect(Object.keys(p.sessions![0]).sort()).toEqual(['at', 'deck', 'done', 'end', 'grades', 'id', 'kind', 'name', 'secs']);
  });
});

describe('the Previous Sessions page', () => {
  const at = (iso: string) => ({
    id: iso,
    kind: 'cards' as const,
    at: new Date(iso).toISOString(),
    name: 'Sublist 1',
    end: iso,
    secs: 60,
    grades: [1, 1, 3, 1],
    done: true,
  });
  const records = (sessions: ReturnType<typeof at>[]) => ({
    words: { ...newProgress('writing-2/words'), sessions },
    formal: newProgress('writing-2/formal'),
    linking: newProgress('writing-2/linking'),
  });
  const now = Date.parse('2026-12-06T12:00:00'); // a Sunday
  it('lists every sheet newest first, and groups by study day with Today and Yesterday named', () => {
    const list = entries(
      records([at('2026-12-04T19:00:00'), at('2026-12-06T09:42:00'), at('2026-12-05T20:05:00'), at('2026-12-06T01:00:00')]),
    );
    expect(list.map(e => e.at)).toEqual(
      list
        .map(e => e.at)
        .sort()
        .reverse(),
    );
    const days = byDay(list, now);
    expect(days.map(d => d.name)).toEqual(['Today', 'Yesterday', 'Fri, Dec 4']);
    expect(days[1].list).toHaveLength(2); // 1 a.m. on the 6th still belongs to the 5th's study day
  });
  it('sums this week, Monday to Sunday, from a Monday start', () => {
    const w = thisWeek(
      entries(records([at('2026-11-30T10:00:00'), at('2026-12-02T10:00:00'), at('2026-12-06T09:00:00'), at('2026-11-29T10:00:00')])),
      now,
    );
    expect(w.days.map(d => d.studied)).toEqual([true, false, true, false, false, false, true]);
    expect(w.days[6].today).toBe(true);
    expect(w).toMatchObject({ studied: 3, cards: 18, writes: 0, quizzes: 0 }); // the 29th is last week
  });
  it('is empty with no sessions', () => {
    const list: Entry[] = entries(records([]));
    expect(list).toEqual([]);
    expect(thisWeek(list, now).studied).toBe(0);
  });
});

describe('a long choice of packs', () => {
  const heads = ['abandon', 'academy', 'access', 'adapt', 'adjust', 'alter', 'analyse', 'assess', 'assume', 'benefit'];
  const logged = (deck: string, h?: string[]) =>
    loggedAnswer(
      answer(newProgress('writing-2/words'), 'k:abandon:verb:abandon', deck, 3),
      { id: 's1', name: '10 Packs', deck, heads: h },
      3,
      false,
    );

  it('gets a short deck id that keeps the record readable, with the packs kept in the session', () => {
    const deck = packDeckId('kr', heads);
    expect(deck.length).toBeLessThanOrEqual(40);
    expect(packDeckId('kr', ['abandon', 'academy'])).toBe('kr:abandon+academy');
    const p = logged(deck, heads);
    expect(isCardProgress(p)).toBe(true);
    expect(cleanCardProgress(p).sessions![0].heads).toEqual(heads);
  });
  it('repairs a record saved with a long deck id', () => {
    const long = `kr:${heads.join('+')}`,
      bad = logged(long);
    expect(isCardProgress(bad)).toBe(false);
    const fixed = repairedProgress(bad);
    expect(isCardProgress(fixed)).toBe(true);
    const s = (fixed as CardProgress).sessions![0];
    expect(s.deck).toBe(packDeckId('kr', heads));
    expect(s.heads).toEqual(heads);
    expect(Object.keys((fixed as CardProgress).today.seen)).toEqual([s.deck]);
  });
});
