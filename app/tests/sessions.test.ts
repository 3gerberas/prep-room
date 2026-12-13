import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { createAttempt, transition } from '../src/engine/attempts';
import { createExam } from '../src/engine/exam';
import { createDrill } from '../src/engine/progress';
import { sessionRows, testState } from '../src/engine/sessions';
import { realLibrary } from './realLibrary';

const sectionId = 'test-1/quant-first';
const uid = (n: number) => `00000000-0000-0000-0000-00000000000${n}` as const;
const routes = { quant: 'medium', verbal: 'medium' } as const;

describe('sessionRows', () => {
  it.skipIf(!realLibrary)('combines practice, timed and retry sessions, newest first', () => {
    const practice = createAttempt(sectionId, library.version, uid(1), '2026-01-01T00:00:00.000Z');
    const exam = createExam(library, { testId: 'test-1', routes, multiplier: 1 }, Date.parse('2026-01-03T00:00:00Z'), uid(2));
    const drill = createDrill(
      library.sections[sectionId].positions.slice(0, 3).map(p => p.id),
      library,
    );
    const rows = sessionRows(
      { attempts: [practice], exams: [exam], drills: [{ ...drill, updatedAt: '2026-01-02T00:00:00.000Z' }] },
      library,
    );
    expect(rows.map(r => r.kind)).toEqual(['full_test', 'retry', 'practice']);
    expect(rows.every(r => !r.done && r.usable)).toBe(true);
  });
  it.skipIf(!realLibrary)('scores a submitted practice session and leaves open ones unscored', () => {
    const open = createAttempt(sectionId, library.version, uid(3));
    const done = transition(createAttempt(sectionId, library.version, uid(4)), { type: 'submit' });
    const rows = sessionRows({ attempts: [open, done], exams: [], drills: [] }, library);
    const byId = (id: string) => rows.find(r => r.id === id)!;
    expect(byId(uid(3)).done).toBe(false);
    expect(byId(uid(3)).score).toBeUndefined();
    expect(byId(uid(4)).done).toBe(true);
    expect(byId(uid(4)).score).toEqual({ correct: 0, total: 12 });
  });
  it('keeps sessions from another library but marks them unusable', () => {
    const [row] = sessionRows({ attempts: [createAttempt(sectionId, 'older-version', uid(5))], exams: [], drills: [] }, library);
    expect(row.usable).toBe(false);
    expect(row.score).toBeUndefined();
  });
});

describe('testState', () => {
  const none = { attempts: [], exams: [] };
  it.skipIf(!realLibrary)('is Not Started with nothing, then counts the sections done, In Progress while one is open', () => {
    expect(testState('test-1', none, library)).toEqual({ kind: 'new', text: 'Not Started' });
    const done = transition(createAttempt(sectionId, library.version, uid(1)), { type: 'submit' });
    expect(testState('test-1', { attempts: [done], exams: [] }, library)).toEqual({ kind: 'done', text: '1 Section Done' });
    expect(testState('test-1', { attempts: [done, createAttempt(sectionId, library.version, uid(2))], exams: [] }, library).kind).toBe(
      'going',
    );
    expect(testState('test-2', { attempts: [done], exams: [] }, library).kind).toBe('new'); // another test's section counts for its own test only
  });
  it.skipIf(!realLibrary)('a full test: In Progress while open, then its raw score', () => {
    const exam = createExam(library, { testId: 'test-1', routes, multiplier: 1 }, Date.parse('2026-01-03T00:00:00Z'), uid(3));
    expect(testState('test-1', { attempts: [], exams: [exam] }, library)).toEqual({ kind: 'going', text: 'In Progress' });
    const state = testState('test-1', { attempts: [], exams: [{ ...exam, status: 'completed' }] }, library);
    expect(state.kind).toBe('done');
    expect(state.text).toMatch(/^Last: \d+ \/ \d+$/);
  });
});
