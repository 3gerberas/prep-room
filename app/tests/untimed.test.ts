import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import type { Question, Response } from '../src/content/types';
import { validateBackup } from '../src/engine/backup';
import { createExam, elapsedSeconds, examAction, examResults, expireExam, isExam, standardSeconds, type Exam } from '../src/engine/exam';
import { sessionRows } from '../src/engine/sessions';

const now = Date.parse('2026-10-28T09:00:00Z'),
  DAY = 86_400_000;
const make = (over: object = {}) =>
  createExam(
    library,
    { testId: 'test-1', routes: { quant: 'medium', verbal: 'medium' }, adaptive: true, untimed: true, multiplier: 1, ...over },
    now,
    '00000000-0000-0000-0000-0000000000a1',
  );
const correct = (q: Question): Response => {
  const k = library.answers[q.id];
  return q.type === 'numeric_entry'
    ? { kind: 'numeric', values: k.capturedValues! }
    : q.type === 'multi_blank'
      ? { kind: 'blanks', values: k.selections! }
      : { kind: 'choices', selected: k.choiceIds! };
};
/** Play the current stage at `at`, answering the first `right` questions correctly, and finish it later. */
function play(e: Exam, right: number, at: number, took = 3_600_000): Exam {
  const id = e.stages[e.currentStage].id;
  if (e.stages[e.currentStage].status === 'pending') e = examAction(e, { type: 'start', stageId: id }, library, at);
  if (id !== 'writing')
    for (const p of library.sections[id].positions.slice(0, right))
      e = examAction(
        e,
        { type: 'answer', positionId: p.id, response: correct(library.questions[p.questionId]), stageId: id },
        library,
        at + 1000,
      );
  return examAction(e, { type: 'finish', stageId: id }, library, at + took);
}

describe('creating an untimed full test', () => {
  it('has no deadlines, an active first stage, and test-pace lengths kept only as a reference', () => {
    const e = make();
    expect(e.untimed).toBe(true);
    expect(e.stages.every(s => s.deadline === null)).toBe(true);
    expect(e.stages[0]).toMatchObject({ status: 'active', startedAt: now, endedAt: null });
    expect(e.stages.map(s => s.durationSeconds).reduce((a, b) => a + b)).toBe(118 * 60);
    expect(isExam(e)).toBe(true);
  });
  it('ignores a time multiplier, and is never untimed for a single section', () => {
    expect(
      make({ multiplier: 2 })
        .stages.map(s => s.durationSeconds)
        .reduce((a, b) => a + b),
    ).toBe(118 * 60);
    const section = createExam(
      library,
      { testId: 'test-1', sectionId: 'test-1/quant-first', routes: { quant: 'medium', verbal: 'medium' }, untimed: true, multiplier: 1 },
      now,
    );
    expect(section.untimed).toBeUndefined();
    expect(section.stages[0].deadline).toBe(now + standardSeconds(library.sections['test-1/quant-first']) * 1000);
  });
  it('leaves a timed test exactly as before', () => {
    const e = make({ untimed: false });
    expect(e.untimed).toBeUndefined();
    expect(e.stages[0].deadline).not.toBeNull();
  });
});

describe('taking as long as you like', () => {
  it('never expires, however much time passes', () => {
    const e = make();
    expect(expireExam(e, library, now + 365 * DAY)).toBe(e);
  });
  it('still takes answers days later and finishes a stage at the moment you finish it', () => {
    let e = make();
    e = examAction(e, { type: 'essay', text: 'Still thinking.', stageId: 'writing' }, library, now + 3 * DAY);
    expect(e.stages[0].essay).toBe('Still thinking.');
    e = examAction(e, { type: 'finish', stageId: 'writing' }, library, now + 3 * DAY + 60_000);
    expect(e.stages[0]).toMatchObject({ status: 'submitted', endedAt: now + 3 * DAY + 60_000, deadline: null });
    expect(e.currentStage).toBe(1);
  });
  it('reports the real time a stage took, not a capped one', () => {
    const e = play(make(), 0, now, 3 * 3_600_000);
    expect(elapsedSeconds(e.stages[0])).toBe(3 * 3600);
    expect(elapsedSeconds(e.stages[0])).toBeGreaterThan(e.stages[0].durationSeconds);
  });
  it('starts the next section with no clock', () => {
    let e = play(make(), 0, now);
    e = examAction(e, { type: 'start', stageId: e.stages[1].id }, library, now + 2 * DAY);
    expect(e.stages[1]).toMatchObject({ status: 'active', startedAt: now + 2 * DAY, deadline: null });
    expect(isExam(e)).toBe(true);
  });
});

describe('a whole untimed test', () => {
  it('routes the second sections, scores 54 questions and stays valid at every step', () => {
    let e = make(),
      at = now;
    for (let i = 0; i < 5; i++) {
      e = play(e, i === 0 ? 0 : 12, at);
      at += DAY;
      expect(isExam(e)).toBe(true);
    }
    expect(e.status).toBe('completed');
    expect(Object.values(e.adaptive!).every(r => r.route === 'hard')).toBe(true);
    expect(examResults(e, library).reduce((n, r) => n + r.total, 0)).toBe(54);
    expect(e.stages.every(s => s.status === 'submitted' && s.deadline === null)).toBe(true);
  });
});

describe('saved untimed tests', () => {
  it('reject a record that mixes a clock into an untimed test', () => {
    const e = make();
    expect(isExam({ ...e, stages: e.stages.map((s, i) => (i === 0 ? { ...s, deadline: now + 1000 } : s)) })).toBe(false);
    expect(
      isExam({
        ...play(make(), 0, now),
        stages: play(make(), 0, now).stages.map((s, i) => (i === 0 ? { ...s, status: 'expired' as const } : s)),
      }),
    ).toBe(false);
    expect(isExam({ ...e, untimed: 'yes' as never })).toBe(false);
    expect(
      isExam({
        ...createExam(
          library,
          { testId: 'test-1', sectionId: 'test-1/quant-first', routes: { quant: 'medium', verbal: 'medium' }, multiplier: 1 },
          now,
        ),
        untimed: true as const,
      }),
    ).toBe(false);
  });
  it('survive a backup and restore, and show as untimed in My sessions', () => {
    const e = play(make(), 3, now);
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
    expect(backup.exams[0].untimed).toBe(true);
    expect(backup.exams[0].stages.every(s => s.deadline === null)).toBe(true);
    expect(sessionRows({ attempts: [], exams: [e], drills: [] }, library)[0].detail).toMatch(/untimed/);
  });
});
