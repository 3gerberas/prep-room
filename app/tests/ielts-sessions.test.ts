import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import {
  changed,
  cleanIeltsSession,
  createIeltsSession,
  isIeltsSession,
  PASSAGE_SECONDS,
  secondsLeft,
  submitted,
  WHOLE_SECONDS,
} from '../src/engine/ieltsSessions';
import { ieltsRow } from '../src/engine/sessions';
import { parseBackup } from '../src/engine/backup';
import { importBackup, makeBackup, snapshot } from '../src/storage/backups';
import { readIeltsSessions, writeIeltsSession } from '../src/storage/ieltsSessions';
import { adopt, CHANGED_ELSEWHERE } from '../src/storage/recovery';
import { localState } from '../src/storage/syncStore';
import { realLibrary } from './realLibrary';

const now = Date.parse('2026-11-20T10:00:00Z');
const fresh = (timed = false) =>
  createIeltsSession({ id: 'ielts-1', bookId: 'ielts-cambridge-21', test: 1, part: 1, first: 1, timed }, now);

describe('an IELTS session', () => {
  it('starts on its first question, untimed or with a 20-minute deadline', () => {
    expect(fresh()).toMatchObject({ revision: 0, current: 1, status: 'in_progress', durationSeconds: null, deadline: null, responses: {} });
    expect(fresh(true)).toMatchObject({ durationSeconds: PASSAGE_SECONDS, deadline: now + PASSAGE_SECONDS * 1000 });
  });
  it('is a whole test when its part is 0: from question 1, on a 60-minute clock or without one', () => {
    const whole = createIeltsSession({ id: 'w', bookId: 'ielts-cambridge-21', test: 1, part: 0, first: 1, timed: true }, now);
    expect(whole).toMatchObject({ part: 0, durationSeconds: WHOLE_SECONDS, deadline: now + WHOLE_SECONDS * 1000, current: 1 });
    expect(secondsLeft(whole, now + 45 * 60_000)).toBe(900);
    expect(isIeltsSession(whole)).toBe(true);
    expect(isIeltsSession(changed(whole, { highlights: { 105: [[0, 4]], 215: [[2, 9]] } }))).toBe(true); // highlights of the later passages
    const open = createIeltsSession({ id: 'u', bookId: 'ielts-cambridge-21', test: 1, part: 0, first: 1, timed: false }, now);
    expect(open).toMatchObject({ part: 0, durationSeconds: null, deadline: null });
    expect(secondsLeft(open, now + 99 * 60_000)).toBeNull();
  });
  it.skipIf(!realLibrary)('shows in My Sessions as the whole test, with its raw score out of 40 once submitted', () => {
    const whole = createIeltsSession({ id: 'w', bookId: 'ielts-cambridge-21', test: 1, part: 0, first: 1, timed: true }, now);
    expect(ieltsRow(whole)).toMatchObject({ detail: 'Whole test · 60 minutes', usable: true, done: false });
    expect(
      ieltsRow(createIeltsSession({ id: 'u', bookId: 'ielts-cambridge-21', test: 1, part: 0, first: 1, timed: false }, now)).detail,
    ).toBe('Whole test');
    const done = submitted(changed(whole, { responses: { 1: 'mining', 14: 'C' } }));
    expect(ieltsRow(done)).toMatchObject({ done: true, score: { correct: 2, total: 40 } });
  });
  it('counts its clock from the deadline, so time away still passes', () => {
    expect(secondsLeft(fresh(true), now + 10 * 60_000)).toBe(600);
    expect(secondsLeft(fresh(true), now + 30 * 60_000)).toBe(0);
    expect(secondsLeft(fresh(), now)).toBeNull();
  });
  it('moves one revision on each change and never changes once submitted', () => {
    const answered = changed(fresh(), { responses: { 1: 'mining' }, current: 2 }, now + 1000);
    expect(answered).toMatchObject({ revision: 1, current: 2, responses: { 1: 'mining' } });
    const done = submitted(answered, now + 2000);
    expect(done).toMatchObject({ status: 'submitted', revision: 2, submittedAt: new Date(now + 2000).toISOString() });
    expect(changed(done, { responses: { 1: 'other' } })).toBe(done);
    expect(submitted(done)).toBe(done);
  });
  it('is checked when read or imported, and only its own fields are kept', () => {
    const s = changed(fresh(), { highlights: { 0: [[0, 10]] }, marked: [3] });
    expect(isIeltsSession(s)).toBe(true);
    expect(isIeltsSession({ ...s, responses: { 1: 7 } })).toBe(false);
    expect(isIeltsSession({ ...s, highlights: { 0: [[5, 2]] } })).toBe(false);
    expect(isIeltsSession({ ...s, status: 'submitted' })).toBe(false); // a submitted session needs its time
    expect(cleanIeltsSession({ ...s, extra: '<script>' } as typeof s)).not.toHaveProperty('extra');
  });
});

describe('saving IELTS sessions', () => {
  it('keeps the newest copy, and refuses a save from a tab that loaded an older one', async () => {
    const f = new IDBFactory(),
      s = fresh();
    await writeIeltsSession(s, f);
    await writeIeltsSession(changed(s, { responses: { 1: 'mining' } }), f);
    expect((await readIeltsSessions(f))[0].responses).toEqual({ 1: 'mining' });
    const other = new IDBFactory();
    await writeIeltsSession(s, other);
    adopt('ielts', [s], other);
    await writeIeltsSession(changed(changed(s, { current: 3 }), { current: 4 }), other); // another tab moved it on
    adopt('ielts', [s], other);
    await expect(writeIeltsSession(changed(s, { current: 9 }), other)).rejects.toThrow(CHANGED_ELSEWHERE);
  });
  it('go into a backup and come back from it in a new browser; an older backup without them reads as none', async () => {
    const f = new IDBFactory(),
      s = submitted(changed(fresh(true), { responses: { 1: 'mining', 8: 'T' }, highlights: { 0: [[0, 10]] } }));
    await writeIeltsSession(s, f);
    const backup = await makeBackup(library, f);
    expect(backup.ielts).toEqual([s]);
    const elsewhere = new IDBFactory();
    expect((await importBackup(parseBackup(JSON.stringify(backup), library), library, elsewhere)).ielts).toBe(1);
    expect((await snapshot(elsewhere)).ielts).toEqual([s]);
    const { ielts: _, ...older } = backup;
    expect(parseBackup(JSON.stringify(older), library).ielts).toEqual([]);
    expect(() => parseBackup(JSON.stringify({ ...backup, ielts: [{ ...s, skill: 'speaking' }] }), library)).toThrow(
      'A saved IELTS session is malformed.',
    );
  });
});

describe('a Writing session', () => {
  const writing = (part: number, timed = true) =>
    createIeltsSession({ id: 'wr', bookId: 'ielts-cambridge-21', test: 1, skill: 'writing', part, first: part === 2 ? 2 : 1, timed }, now);
  it('has the clock of its part: 20 minutes for Task 1, 40 for Task 2, 60 for both, or none', () => {
    expect(writing(1)).toMatchObject({ skill: 'writing', durationSeconds: 20 * 60, essays: {}, current: 1 });
    expect(writing(2)).toMatchObject({ durationSeconds: 40 * 60, current: 2 });
    expect(writing(0)).toMatchObject({ durationSeconds: 60 * 60, deadline: now + 60 * 60_000 });
    expect(writing(0, false)).toMatchObject({ durationSeconds: null, deadline: null });
  });
  it('keeps what is written for each task, and a submitted one never changes', () => {
    const s = changed(writing(0), { essays: { 1: 'one', 2: 'two' }, current: 2 });
    expect(s.essays).toEqual({ 1: 'one', 2: 'two' });
    expect(isIeltsSession(s)).toBe(true);
    expect(changed(submitted(s), { essays: { 1: 'late' } }).essays).toEqual({ 1: 'one', 2: 'two' });
  });
  it('is refused when malformed: a task past 2, an essay for a task that is not there, or one that is too long', () => {
    const s = writing(1);
    expect(isIeltsSession({ ...s, part: 3 })).toBe(false);
    expect(isIeltsSession({ ...s, current: 3 })).toBe(false);
    expect(isIeltsSession({ ...s, essays: { 3: 'x' } })).toBe(false);
    expect(isIeltsSession({ ...s, essays: { 1: 'x'.repeat(100_001) } })).toBe(false);
    expect(cleanIeltsSession({ ...s, essays: { 1: 'x' }, extra: 1 } as never)).toEqual({ ...s, essays: { 1: 'x' } });
  });
  it.skipIf(!realLibrary)('shows in My Sessions without a score, and goes into a backup and back', async () => {
    const s = submitted(changed(writing(0), { essays: { 1: 'one' } }));
    expect(ieltsRow(s)).toMatchObject({
      title: 'Cambridge IELTS 21, Test 1 Writing',
      detail: 'Both tasks · timed',
      done: true,
      usable: true,
    });
    expect(ieltsRow(s)).not.toHaveProperty('score');
    expect(ieltsRow(writing(2, false)).detail).toBe('Task 2');
    const f = new IDBFactory();
    await writeIeltsSession(s, f);
    const backup = await makeBackup(library, f),
      elsewhere = new IDBFactory();
    await importBackup(parseBackup(JSON.stringify(backup), library), library, elsewhere);
    expect((await snapshot(elsewhere)).ielts).toEqual([s]);
  });
});

describe('sync', () => {
  it('carries IELTS sessions', async () => {
    const f = new IDBFactory(),
      s = fresh();
    await writeIeltsSession(s, f);
    expect((await localState(f)).records.ielts).toEqual([s]);
  });
});

describe('Listening and Full Test sessions in a backup', () => {
  const section = (id: string, skill: 'listening' | 'reading' | 'writing') => ({
    ...createIeltsSession({ id, bookId: 'ielts-cambridge-21', test: 2, skill, part: 0, first: 1, timed: skill !== 'listening' }, now),
    sitting: { id: 'full-1', gap: 'straight' as const },
  });
  it('keep a Listening part and a Full Test section with its sitting, and come back from the file in a new browser', async () => {
    const f = new IDBFactory(),
      part = submitted(
        changed(
          createIeltsSession(
            { id: 'l1', bookId: 'ielts-cambridge-20', test: 3, skill: 'listening', part: 2, first: 11, timed: false },
            now,
          ),
          { responses: { 11: 'a' } },
        ),
      );
    const rows = [part, submitted(section('s1', 'listening')), section('s2', 'reading')];
    for (const s of rows) await writeIeltsSession(s, f);
    const backup = await makeBackup(library, f),
      elsewhere = new IDBFactory();
    expect(backup.ielts.map(s => s.id).sort()).toEqual(['l1', 's1', 's2']);
    expect((await importBackup(parseBackup(JSON.stringify(backup), library), library, elsewhere)).ielts).toBe(3);
    const back = (await snapshot(elsewhere)).ielts;
    expect(back.find(s => s.id === 's1')!.sitting).toEqual({ id: 'full-1', gap: 'straight' });
    expect(back.find(s => s.id === 'l1')).toEqual(part);
    expect(back.find(s => s.id === 's2')!.status).toBe('in_progress');
  });
  it('show in My Sessions as a section of the Full Test, and an ordinary session does not', () => {
    expect(ieltsRow(section('s1', 'listening')).detail).toBe('Full Test · Whole recording');
    expect(ieltsRow(section('s2', 'reading')).detail).toBe('Full Test · Whole test · 60 minutes');
    expect(
      ieltsRow(
        createIeltsSession({ id: 'p', bookId: 'ielts-cambridge-21', test: 1, skill: 'listening', part: 0, first: 1, timed: false }, now),
      ).detail,
    ).toBe('Whole recording');
  });
  it('are refused when the sitting is malformed or on a part that is not the whole test', () => {
    const s = section('s1', 'listening');
    expect(isIeltsSession({ ...s, sitting: { id: '', gap: 'ready' } })).toBe(false);
    expect(isIeltsSession({ ...s, sitting: { id: 'x', gap: 'later' } })).toBe(false);
    expect(isIeltsSession({ ...s, part: 2 })).toBe(false);
  });
});
