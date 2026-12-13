import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import {
  compatibleExam,
  createExam,
  elapsedSeconds,
  examAction,
  examResults,
  expireExam,
  formatTime,
  isExam,
  remainingSeconds,
  standardSeconds,
  wordCount,
  type Exam,
} from '../src/engine/exam';
import { calculate } from '../src/engine/calculator';
import { IDBFactory } from 'fake-indexeddb';
import { ExamSaveQueue, openExamDatabase, readExams, writeExam } from '../src/storage/exams';
import type { SaveState } from '../src/storage/attempts';
import { realLibrary } from './realLibrary';

const now = Date.parse('2026-10-28T09:00:00Z');
const config = { testId: 'test-1', routes: { quant: 'hard', verbal: 'easy' } as const, multiplier: 1 };
const make = () => createExam(library, config, now);
describe('exam flow and clocks', () => {
  it.skipIf(!realLibrary)('uses verified timings without altering canonical null durations', () => {
    expect(standardSeconds(library.sections['test-1/quant-first'])).toBe(1260);
    expect(standardSeconds(library.sections['test-1/quant-second-hard'])).toBe(1560);
    expect(standardSeconds(library.sections['test-1/verbal-first'])).toBe(1080);
    expect(standardSeconds(library.sections['test-1/verbal-second-hard'])).toBe(1380);
    expect(Object.values(library.sections).every(s => s.durationSeconds === null)).toBe(true);
  });
  for (const testId of ['test-1', 'test-2', 'test-3'])
    for (const quant of ['easy', 'medium', 'hard'] as const)
      for (const verbal of ['easy', 'medium', 'hard'] as const) {
        it.skipIf(!realLibrary)(`completes ${testId} ${quant}/${verbal} in captured order`, () => {
          let e = createExam(library, { ...config, testId, routes: { quant, verbal } }, now);
          expect(e.stages[0].id).toBe('writing');
          expect(e.stages.slice(1).map(s => s.id)).toEqual(
            library.tests[testId].flow
              .slice(1)
              .map(s =>
                s.kind === 'section' ? s.sectionId : s.kind === 'adaptive_section' ? s.routes[s.subject === 'quant' ? quant : verbal] : '',
              ),
          );
          expect(e.stages.map(s => s.durationSeconds).reduce((a, b) => a + b)).toBe(118 * 60);
          for (let i = 0; i < 5; i++) {
            const id = e.stages[i].id;
            if (i > 0) e = examAction(e, { type: 'start', stageId: id }, library, now + i * 10000);
            if (id === 'writing') e = examAction(e, { type: 'essay', text: 'A reasoned essay.', stageId: id }, library, now + 1000);
            else
              for (const p of library.sections[id].positions) {
                const q = library.questions[p.questionId],
                  key = library.answers[q.id];
                const response =
                  q.type === 'numeric_entry'
                    ? { kind: 'numeric' as const, values: key.capturedValues! }
                    : q.type === 'multi_blank'
                      ? { kind: 'blanks' as const, values: key.selections! }
                      : { kind: 'choices' as const, selected: key.choiceIds! };
                e = examAction(e, { type: 'answer', positionId: p.id, response, stageId: id }, library, now + i * 10000 + 1000);
              }
            e = examAction(e, { type: 'finish', stageId: id }, library, now + i * 10000 + 2000);
            if (i < 4) {
              expect(() => examResults(e, library)).toThrow('hidden');
              expect(e.stages[i + 1].deadline).toBeNull();
            }
          }
          const results = examResults(e, library);
          expect(e.status).toBe('completed');
          expect(results.reduce((n, r) => n + r.correct, 0)).toBe(54);
          expect(isExam(JSON.parse(JSON.stringify(e)))).toBe(true);
          expect(examAction(e, { type: 'finish', stageId: e.stages[4].id }, library, now + 100000)).toBe(e);
        });
      }
  it.skipIf(!realLibrary)(
    'restores the same deadline and essay, expires only the active stage, and starts the next clock explicitly',
    () => {
      const first = make();
      expect(remainingSeconds(first.stages[0], now - 500)).toBe(1800);
      const draft = examAction(first, { type: 'essay', stageId: 'writing', text: 'My preserved argument.' }, library, now + 1000);
      const restored: Exam = JSON.parse(JSON.stringify(draft));
      expect(remainingSeconds(restored.stages[0], now + 60000)).toBe(1740);
      const expired = expireExam(restored, library, now + 86400000);
      expect(expired.stages[0].status).toBe('expired');
      expect(expired.stages[0].essay).toBe('My preserved argument.');
      expect(expired.stages[0].endedAt).toBe(now + 1800000);
      expect(elapsedSeconds(expired.stages[0])).toBe(1800);
      expect(expired.currentStage).toBe(1);
      expect(expired.stages[1].status).toBe('pending');
      expect(expired.stages[1].deadline).toBeNull();
      expect(expireExam(expired, library, now + 172800000)).toBe(expired);
      const started = examAction(expired, { type: 'start', stageId: expired.stages[1].id }, library, now + 172800000);
      expect(started.stages[1].deadline).toBe(now + 172800000 + 1260000);
    },
  );
  it.skipIf(!realLibrary)('rejects late input, closed-stage actions, out-of-section answers and navigation', () => {
    let e = createExam(library, { ...config, sectionId: 'test-1/quant-first', customMinutes: 1 }, now);
    const id = e.stages[0].id,
      p = library.sections[id].positions[0];
    expect(examAction(e, { type: 'navigate', stageId: id, index: 12 }, library, now + 1)).toBe(e);
    expect(
      examAction(
        e,
        { type: 'answer', stageId: id, positionId: 'outside', response: { kind: 'choices', selected: ['choice-1'] } },
        library,
        now + 1,
      ),
    ).toBe(e);
    e = examAction(
      e,
      { type: 'answer', stageId: id, positionId: p.id, response: { kind: 'choices', selected: ['choice-4'] } },
      library,
      now + 59999,
    );
    const expired = examAction(
      e,
      { type: 'answer', stageId: id, positionId: p.id, response: { kind: 'choices', selected: ['choice-1'] } },
      library,
      now + 60000,
    );
    expect(expired.status).toBe('completed');
    expect(expired.stages[0].status).toBe('expired');
    expect(expired.stages[0].attempt!.responses[p.id]).toEqual({ kind: 'choices', selected: ['choice-4'] });
    expect(examAction(expired, { type: 'navigate', stageId: id, index: 2 }, library, now + 60001)).toBe(expired);
    let full = make();
    full = examAction(full, { type: 'finish', stageId: 'writing' }, library, now + 100);
    expect(examAction(full, { type: 'finish', stageId: 'writing' }, library, now + 101)).toBe(full);
    expect(examAction(full, { type: 'essay', stageId: 'writing', text: 'late' }, library, now + 101)).toBe(full);
  });
  it.skipIf(!realLibrary)('persists marks, position IDs, routes, accommodation times and completed status', () => {
    let e = createExam(library, { ...config, sectionId: 'test-3/verbal-second-hard', testId: 'test-3', multiplier: 1.5 }, now);
    const stageId = e.stages[0].id;
    const p = library.sections[stageId].positions[13];
    e = examAction(e, { type: 'navigate', stageId, index: 13 }, library, now + 100);
    e = examAction(e, { type: 'mark', stageId, positionId: p.id }, library, now + 200);
    expect(e.stages[0].durationSeconds).toBe(1380 * 1.5);
    expect(e.stages[0].attempt!.currentPositionId).toBe(p.id);
    expect(e.stages[0].attempt!.marked).toEqual([p.id]);
    expect(compatibleExam(e, library)).toBe(true);
    expect(compatibleExam({ ...e, datasetVersion: 'old' }, library)).toBe(false);
    expect(isExam({ ...e, stages: [{ ...e.stages[0], deadline: NaN }] })).toBe(false);
  });
  it.skipIf(!realLibrary)('rejects invalid setup, counts essay words and formats elapsed time', () => {
    expect(() => createExam(library, { ...config, sectionId: 'test-2/quant-first' }, now)).toThrow('belong');
    expect(() => createExam(library, { ...config, customMinutes: 1 }, now)).toThrow('Custom');
    expect(wordCount(' \n ')).toBe(0);
    expect(wordCount('one\n two\tthree')).toBe(3);
    expect(formatTime(61)).toBe('01:01');
    expect(formatTime(0)).toBe('00:00');
  });
});

describe('timed storage', () => {
  it.skipIf(!realLibrary)('recovers essay/deadlines and ignores stale revisions', async () => {
    const f = new IDBFactory(),
      e = make();
    const edited = examAction(e, { type: 'essay', stageId: 'writing', text: 'Saved draft.' }, library, now + 10);
    await writeExam(edited, f);
    await writeExam(e, f);
    expect(await readExams(f)).toEqual([edited]);
  });
  it('preserves unreadable sessions and surfaces an error', async () => {
    const f = new IDBFactory(),
      db = await openExamDatabase(f);
    await new Promise<void>(resolve => {
      const tx = db.transaction('exams', 'readwrite');
      tx.objectStore('exams').put({ id: 'broken' });
      tx.oncomplete = () => resolve();
    });
    db.close();
    await expect(readExams(f)).rejects.toThrow('preserved');
  });
  it.skipIf(!realLibrary)('retains a failed essay and retries the latest revision', async () => {
    let fail = true;
    const saved: Exam[] = [],
      states: SaveState[] = [];
    const queue = new ExamSaveQueue(
      async e => {
        if (fail) throw Error('Storage failed');
        saved.push(e);
      },
      s => states.push(s),
    );
    const e = make();
    queue.enqueue(e);
    await Promise.resolve();
    await Promise.resolve();
    expect(states.at(-1)?.status).toBe('error');
    expect(queue.pending).toBe(true);
    const updated = examAction(e, { type: 'essay', stageId: 'writing', text: 'Latest draft' }, library, now + 1);
    queue.enqueue(updated);
    fail = false;
    queue.retry();
    await Promise.resolve();
    await Promise.resolve();
    expect(saved).toEqual([updated]);
    expect(queue.pending).toBe(false);
  });
});
describe('calculator', () => {
  it('handles arithmetic, parentheses, roots and unary signs', () => {
    expect(calculate('2 + 3 × (4 − 1)')).toBe(11);
    expect(calculate('sqrt(81) ÷ 3')).toBe(3);
    expect(calculate('-.5 + (+2)')).toBe(1.5);
    expect(calculate('-(0)')).toBe(0);
  });
  it('rejects executable text, malformed expressions and invalid arithmetic', () => {
    for (const value of ['alert(1)', '1/0', 'sqrt(-1)', '(1+2', '1..2', '', '1 2', '2**3', 'NaN', 'Infinity'])
      expect(() => calculate(value), value).toThrow();
  });
});
