import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import type { Question, Response } from '../src/content/types';
import { validateBackup } from '../src/engine/backup';
import { createExam, examAction, examResults, expireExam, isExam, standardSeconds, type Exam } from '../src/engine/exam';

const now = Date.parse('2026-10-28T09:00:00Z');
const manual = { testId: 'test-1', routes: { quant: 'hard', verbal: 'easy' } as const, multiplier: 1 };
const adaptive = (testId = 'test-1', multiplier = 1) =>
  createExam(library, { testId, routes: { quant: 'medium', verbal: 'medium' }, adaptive: true, multiplier }, now);

function correct(q: Question): Response {
  const key = library.answers[q.id];
  if (q.type === 'numeric_entry') return { kind: 'numeric', values: key.capturedValues! };
  if (q.type === 'multi_blank') return { kind: 'blanks', values: key.selections! };
  return { kind: 'choices', selected: key.choiceIds! };
}
let clock = now;
/** Start the current stage, answer its first `right` questions correctly, then finish it or let it expire. */
function play(e: Exam, right: number, end: 'finish' | 'expire' = 'finish'): Exam {
  const id = e.stages[e.currentStage].id;
  clock += 60_000;
  if (id === 'writing') {
    e = examAction(e, { type: 'start', stageId: id }, library, clock);
    return examAction(e, { type: 'finish', stageId: id }, library, clock + 1000);
  }
  e = examAction(e, { type: 'start', stageId: id }, library, clock);
  for (const p of library.sections[id].positions.slice(0, right))
    e = examAction(
      e,
      { type: 'answer', positionId: p.id, response: correct(library.questions[p.questionId]), stageId: id },
      library,
      clock + 1000,
    );
  return end === 'finish'
    ? examAction(e, { type: 'finish', stageId: id }, library, clock + 2000)
    : expireExam(e, library, e.stages[e.currentStage].deadline! + 1);
}

describe('adaptive second sections', () => {
  for (const [right, route] of [
    [3, 'easy'],
    [7, 'medium'],
    [10, 'hard'],
  ] as const)
    it(`routes ${right} of 12 on Quant to the ${route} section and leaves Verbal alone`, () => {
      let e = adaptive();
      e = play(e, 0);
      e = play(e, right);
      expect(e.stages[3].id).toBe(`test-1/quant-second-${route}`);
      expect(e.routes!.quant).toBe(route);
      expect(e.adaptive).toEqual({ quant: { correct: right, total: 12, route } });
      expect(e.stages[4].id).toBe('test-1/verbal-second-medium');
      expect(e.stages[3].status).toBe('pending');
      expect(isExam(e)).toBe(true);
    });
  it('routes when the first section runs out of time, counting unanswered as wrong', () => {
    let e = adaptive();
    e = play(e, 0);
    e = play(e, 9, 'expire');
    expect(e.adaptive?.quant).toEqual({ correct: 9, total: 12, route: 'hard' });
    e = play(e, 0); // Verbal first, nothing answered
    expect(e.adaptive?.verbal).toEqual({ correct: 0, total: 12, route: 'easy' });
    expect(e.stages[4].id).toBe('test-1/verbal-second-easy');
  });
  it('follows the captured section order in a test that starts with Verbal', () => {
    let e = adaptive('test-3');
    e = play(e, 0);
    const first = library.sections[e.stages[1].id].subject;
    e = play(e, 12);
    expect(e.adaptive?.[first]?.route).toBe('hard');
    expect(Object.keys(e.adaptive!)).toEqual([first]);
  });
  it('sizes the routed section from the chosen time multiplier', () => {
    let e = adaptive('test-1', 1.5);
    e = play(e, 0);
    e = play(e, 12);
    expect(e.stages[3].durationSeconds).toBe(standardSeconds(library.sections['test-1/quant-second-hard']) * 1.5);
  });
  for (const testId of ['test-1', 'test-2', 'test-3'])
    it(`completes ${testId} with 54 scored questions and a valid record`, () => {
      let e = adaptive(testId);
      for (let i = 0; i < 5; i++) e = play(e, i === 0 ? 0 : 12);
      expect(e.status).toBe('completed');
      expect(isExam(e)).toBe(true);
      expect(examResults(e, library).reduce((n, r) => n + r.total, 0)).toBe(54);
      expect(Object.values(e.adaptive!).every(r => r.route === 'hard')).toBe(true);
    });
  it('keeps manual routes untouched', () => {
    let e = createExam(library, manual, now);
    e = play(e, 0);
    e = play(e, 12);
    expect(e.adaptive).toBeUndefined();
    expect(e.stages[3].id).toBe('test-1/quant-second-hard');
  });
  it('rejects a saved routing record that disagrees with the saved route', () => {
    let e = adaptive();
    e = play(e, 0);
    e = play(e, 12);
    expect(isExam({ ...e, adaptive: { quant: { correct: 12, total: 12, route: 'easy' } } })).toBe(false);
    expect(isExam({ ...e, adaptive: { quant: { correct: 13, total: 12, route: 'hard' } } })).toBe(false);
  });
  it('survives a backup export and restore', () => {
    let e = adaptive();
    e = play(e, 0);
    e = play(e, 7);
    const backup = validateBackup(
      {
        format: 'gre-studio-backup',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        datasetVersion: library.version,
        attempts: [],
        exams: [e],
        drills: [],
      },
      library,
    );
    expect(backup.exams[0].adaptive).toEqual({ quant: { correct: 7, total: 12, route: 'medium' } });
    expect(backup.exams[0].stages[3].id).toBe(e.stages[3].id);
  });
});
