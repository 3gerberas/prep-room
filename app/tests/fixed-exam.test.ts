import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import type { Question, Response } from '../src/content/types';
import { bookScaledScores, standardConditions } from '../src/engine/bookScore';
import { importPlan, parseBackup, validateBackup } from '../src/engine/backup';
import {
  compatibleExam,
  createExam,
  describeTest,
  examAction,
  examResults,
  expireExam,
  flowStageIds,
  isExam,
  isWritingStage,
  sectionSeconds,
  testShape,
  type Exam,
} from '../src/engine/exam';
import { sessionRows } from '../src/engine/sessions';

const ID = 'ets-official-guide/test-1',
  ISSUE = `writing:${ID}/writing-issue`,
  ARGUMENT = `writing:${ID}/writing-argument`;
const SECTIONS = ['verbal-1', 'verbal-2', 'quant-1', 'quant-2'].map(n => `${ID}/${n}`);
const now = Date.parse('2026-11-08T09:00:00Z');
const start = (extra: Partial<Parameters<typeof createExam>[1]> = {}) =>
  createExam(library, { testId: ID, multiplier: 1, ...extra }, now, '11111111-1111-4111-8111-111111111111');

function correct(q: Question): Response {
  const key = library.answers[q.id];
  return q.type === 'numeric_entry'
    ? { kind: 'numeric', values: key.capturedValues! }
    : q.type === 'multi_blank'
      ? { kind: 'blanks', values: key.selections! }
      : { kind: 'choices', selected: key.choiceIds! };
}
let clock = now;
/** Run the current stage: start it if it has not begun, write an essay or answer the first `right` questions correctly, then finish it. */
function play(e: Exam, right = 25, text = 'My essay.'): Exam {
  const stage = e.stages[e.currentStage],
    id = stage.id;
  clock += 60_000;
  if (stage.status === 'pending') e = examAction(e, { type: 'start', stageId: id }, library, clock);
  if (isWritingStage(id)) e = examAction(e, { type: 'essay', stageId: id, text }, library, clock + 500);
  else
    for (const p of library.sections[id].positions.slice(0, right))
      e = examAction(
        e,
        { type: 'answer', positionId: p.id, response: correct(library.questions[p.questionId]), stageId: id },
        library,
        clock + 1000,
      );
  return examAction(e, { type: 'finish', stageId: id }, library, clock + 2000);
}
/** A saved record must survive being written out and read back as plain data. */
const roundTrips = (e: Exam) => isExam(JSON.parse(JSON.stringify(e)));
const finishAll = (e: Exam, right = 25) => {
  while (e.status === 'in_progress') e = play(e, right, `Essay ${e.currentStage}`);
  return e;
};

describe('creating the Official Guide full test', () => {
  it('has six stages in the book order, with the book times, and starts the first essay', () => {
    const e = start();
    expect(e.stages.map(s => s.id)).toEqual([ISSUE, ARGUMENT, ...SECTIONS]);
    expect(e.stages.map(s => s.durationSeconds / 60)).toEqual([30, 30, 35, 35, 40, 40]);
    expect([e.kind, e.fixed, e.routes, e.adaptive]).toEqual(['full_test', true, undefined, undefined]);
    expect(e.stages[0]).toMatchObject({ status: 'active', startedAt: now, deadline: now + 1800_000, essay: '' });
    expect(e.stages.slice(1).every(s => s.status === 'pending' && s.deadline === null)).toBe(true);
    expect(e.stages.slice(2).every(s => s.attempt && s.essay === undefined)).toBe(true);
    expect(roundTrips(e)).toBe(true);
    expect(compatibleExam(e, library)).toBe(true);
  });
  it('stretches every essay and section by the extended-time multiplier', () => {
    expect(start({ multiplier: 1.5 }).stages.map(s => s.durationSeconds / 60)).toEqual([45, 45, 52.5, 52.5, 60, 60]);
    expect(start({ multiplier: 2 }).stages.map(s => s.durationSeconds / 60)).toEqual([60, 60, 70, 70, 80, 80]);
  });
  it('can run with no clock, and can switch the practice tools on', () => {
    const e = start({ untimed: true, tools: true });
    expect(e.untimed && e.tools).toBe(true);
    expect(e.stages[0].deadline).toBeNull();
    expect(e.stages.map(s => s.durationSeconds / 60)).toEqual([30, 30, 35, 35, 40, 40]); // the book times stay as a reference
    expect(roundTrips(e)).toBe(true);
  });
  it('needs no routes, and is never adaptive even if asked', () => {
    expect(start({ adaptive: true }).adaptive).toBeUndefined();
    expect(() => createExam(library, { testId: 'test-1', multiplier: 1 }, now)).toThrow(/Invalid test setup/);
  });
  it('describes itself for the screen: two essays, four sections, 100 questions, 210 minutes', () => {
    expect(describeTest(library.tests[ID], library)).toEqual({
      essays: 2,
      essayPhrase: 'Two essays',
      sections: 4,
      questions: 100,
      minutes: 210,
    });
    expect(describeTest(library.tests['test-1'], library)).toEqual({
      essays: 1,
      essayPhrase: 'Writing',
      sections: 4,
      questions: 54,
      minutes: 118,
    });
    expect([testShape(library.tests[ID], library), testShape(library.tests['test-1'], library), testShape(undefined, library)]).toEqual([
      'Two essays and four sections',
      'Writing and four sections',
      'Writing and four sections',
    ]);
  });
});

describe('running it', () => {
  it('moves from essay to essay to the four sections, keeping each next clock stopped until started, and ends complete', () => {
    let e = start();
    e = play(e, 0, 'Issue essay words here');
    expect(e.currentStage).toBe(1);
    expect(e.stages[1]).toMatchObject({ status: 'pending', deadline: null });
    e = finishAll(e);
    expect(e.status).toBe('completed');
    expect(e.stages.every(s => s.status === 'submitted')).toBe(true);
    expect(roundTrips(e)).toBe(true);
  });
  it('saves each essay on its own stage and refuses an essay on a section or after the clock', () => {
    let e = start();
    e = examAction(e, { type: 'essay', stageId: ISSUE, text: 'First' }, library, now + 1000);
    expect(e.stages[0].essay).toBe('First');
    expect(examAction(e, { type: 'essay', stageId: ISSUE, text: 'Late' }, library, now + 1800_001).stages[0].essay).toBe('First'); // the clock had run out, so the stage expired instead
    e = play(e, 0, 'First');
    e = examAction(e, { type: 'start', stageId: ARGUMENT }, library, clock + 3000);
    e = examAction(e, { type: 'essay', stageId: ARGUMENT, text: 'Second' }, library, clock + 4000);
    expect([e.stages[0].essay, e.stages[1].essay]).toEqual(['First', 'Second']);
    expect(examAction(e, { type: 'essay', stageId: SECTIONS[0], text: 'x' }, library, clock + 5000)).toBe(e);
  });
  it('expires an essay at its deadline and leaves the next stage waiting', () => {
    const e = expireExam(start(), library, now + 1800_000);
    expect(e.stages[0].status).toBe('expired');
    expect(e.currentStage).toBe(1);
    expect(e.stages[1]).toMatchObject({ status: 'pending', deadline: null });
  });
  it('lets only the current stage be acted on, so the sections cannot be answered early', () => {
    const e = start(),
      p = library.sections[SECTIONS[0]].positions[0];
    expect(
      examAction(
        e,
        { type: 'answer', stageId: SECTIONS[0], positionId: p.id, response: { kind: 'choices', selected: ['A'] } },
        library,
        now + 1000,
      ),
    ).toBe(e);
  });
  it('hides results until the whole test is complete', () => {
    const e = play(start(), 0);
    expect(() => examResults(e, library)).toThrow(/hidden/);
  });
});

describe('scores', () => {
  it('counts every correct answer as 50 of 50 per subject, and reads the book table: 170 and 170', () => {
    const e = finishAll(start());
    expect(examResults(e, library).map(r => [r.correct, r.total])).toEqual([
      [25, 25],
      [25, 25],
      [25, 25],
      [25, 25],
    ]);
    expect(bookScaledScores(e, library)).toEqual({
      verbal: { raw: 50, outOf: 50, scaled: 170 },
      quant: { raw: 50, outOf: 50, scaled: 170 },
    });
  });
  it('uses the table row for the raw count of each subject, taken from the book data', () => {
    const e = finishAll(start(), 10),
      s = bookScaledScores(e, library)!,
      table = library.scoreTables[ID];
    expect([s.verbal.raw, s.quant.raw]).toEqual([20, 20]);
    expect([s.verbal.scaled, s.quant.scaled]).toEqual([table['20'].verbal, table['20'].quant]);
    expect(s.verbal.scaled).toBeGreaterThanOrEqual(130);
  });
  it('gives no scaled score for a test with no table, an unfinished test, or a section run', () => {
    expect(bookScaledScores(start(), library)).toBeNull();
    const done = finishAll(start());
    expect(bookScaledScores({ ...done, testId: 'test-1' }, library)).toBeNull();
    expect(bookScaledScores(createExam(library, { testId: ID, sectionId: SECTIONS[0], multiplier: 1 }, now), library)).toBeNull();
  });
  it('says whether the test was taken at standard time', () => {
    expect(standardConditions(start())).toBe(true);
    expect(standardConditions(start({ multiplier: 1.5 }))).toBe(false);
    expect(standardConditions(start({ untimed: true }))).toBe(false);
    expect(standardConditions(start({ tools: true }))).toBe(false); // the practice tools are not part of the book's conditions
  });
});

describe('one timed section of a fixed test', () => {
  it('runs for the book time of that section, and can be set to custom minutes', () => {
    const e = createExam(library, { testId: ID, sectionId: SECTIONS[0], multiplier: 1 }, now);
    expect([e.kind, e.fixed, e.stages.length, e.stages[0].durationSeconds / 60]).toEqual(['timed_section', true, 1, 35]);
    expect(createExam(library, { testId: ID, sectionId: SECTIONS[2], multiplier: 1 }, now).stages[0].durationSeconds / 60).toBe(40);
    expect(
      createExam(library, { testId: ID, sectionId: SECTIONS[2], multiplier: 1, customMinutes: 15 }, now).stages[0].durationSeconds / 60,
    ).toBe(15);
    expect(roundTrips(e)).toBe(true);
  });
  it('gives each section its time, and GregMat sections keep the test-pace time', () => {
    expect(SECTIONS.map(id => sectionSeconds(library, library.sections[id]) / 60)).toEqual([35, 35, 40, 40]);
    expect(sectionSeconds(library, library.sections['test-1/quant-first'])).toBe(21 * 60);
  });
  it('refuses a section from another test', () => {
    expect(() => createExam(library, { testId: ID, sectionId: 'test-1/quant-first', multiplier: 1 }, now)).toThrow(/belong/);
  });
});

describe('saved records of a fixed test', () => {
  it('are rejected when the order or the flags are wrong', () => {
    const e = start(),
      wrong = (change: (x: any) => void) => {
        const x = JSON.parse(JSON.stringify(e));
        change(x);
        return isExam(x);
      };
    expect(wrong(() => undefined)).toBe(true);
    expect(
      wrong(x => {
        x.routes = { quant: 'easy', verbal: 'easy' };
      }),
    ).toBe(false); // a fixed test has no routes
    expect(
      wrong(x => {
        x.adaptive = {};
      }),
    ).toBe(false);
    expect(
      wrong(x => {
        x.stages = [x.stages[2], x.stages[1], x.stages[0], ...x.stages.slice(3)];
      }),
    ).toBe(false); // an essay may not follow a section
    expect(
      wrong(x => {
        x.stages[1].id = x.stages[0].id;
      }),
    ).toBe(false); // two stages with one id
    expect(
      wrong(x => {
        delete x.stages[0].essay;
      }),
    ).toBe(false);
    expect(
      wrong(x => {
        x.stages.length = 1;
      }),
    ).toBe(false);
  });
  it('do not weaken the GregMat rules: a GregMat record still needs routes and five stages', () => {
    const g = createExam(
        library,
        { testId: 'test-1', routes: { quant: 'easy', verbal: 'easy' }, multiplier: 1 },
        now,
        '22222222-2222-4222-8222-222222222222',
      ),
      copy = () => JSON.parse(JSON.stringify(g));
    expect(isExam(copy())).toBe(true);
    const noRoutes = copy();
    delete noRoutes.routes;
    expect(isExam(noRoutes)).toBe(false);
    const six = copy();
    six.stages.push({ ...six.stages[4], id: 'extra' });
    expect(isExam(six)).toBe(false);
    const flagged = copy();
    flagged.fixed = true;
    delete flagged.routes;
    const text = JSON.stringify({
      format: 'gre-studio-backup',
      schemaVersion: 1,
      exportedAt: g.updatedAt,
      datasetVersion: library.version,
      attempts: [],
      exams: [flagged],
      drills: [],
    });
    expect(() => parseBackup(text, library)).toThrow(/not fixed/); // a five-stage record cannot pass itself off as a fixed test
  });
  it('are compatible only while their stages still match the test: a reordered or renamed stage is refused', () => {
    const e = start();
    const reorder = { ...e, stages: [e.stages[1], e.stages[0], ...e.stages.slice(2)] };
    expect(compatibleExam(reorder, library)).toBe(false);
    expect(compatibleExam({ ...e, stages: e.stages.slice(0, 5) }, library)).toBe(false);
    const gregmat = createExam(
      library,
      { testId: 'test-1', routes: { quant: 'hard', verbal: 'easy' }, multiplier: 1 },
      now,
      '33333333-3333-4333-8333-333333333333',
    );
    expect(compatibleExam(gregmat, library)).toBe(true);
  });
  it('are compatible only while the prompts and sections still exist', () => {
    const e = start();
    expect(compatibleExam(e, library)).toBe(true);
    expect(compatibleExam({ ...e, stages: e.stages.map((s, i) => (i === 0 ? { ...s, id: 'writing:gone' } : s)) }, library)).toBe(false);
  });
  it('survive a backup round trip, and a changed stage order is refused', () => {
    const e = finishAll(start());
    const text = JSON.stringify({
      format: 'gre-studio-backup',
      schemaVersion: 1,
      exportedAt: e.updatedAt,
      datasetVersion: library.version,
      attempts: [],
      exams: [e],
      drills: [],
    });
    const back = parseBackup(text, library);
    expect(back.exams[0]).toEqual(e);
    expect(back.exams[0].fixed).toBe(true);
    expect('routes' in back.exams[0]).toBe(false);
    expect(importPlan(back, { attempts: [], exams: [], drills: [] }, library)[1].mismatches).toBe(0);
    const swapped = JSON.parse(text);
    [swapped.exams[0].stages[2], swapped.exams[0].stages[3]] = [swapped.exams[0].stages[3], swapped.exams[0].stages[2]];
    expect(() => parseBackup(JSON.stringify(swapped), library)).toThrow();
    expect(() => validateBackup(JSON.parse(text), library)).not.toThrow();
  });
  it('name a timed section of the book by its place, so two sections can be told apart', () => {
    const names = [SECTIONS[0], SECTIONS[1]].map(
      id =>
        sessionRows(
          { attempts: [], exams: [createExam(library, { testId: ID, sectionId: id, multiplier: 1 }, now)], drills: [] },
          library,
        )[0].detail,
    );
    expect(names).toEqual(['Verbal 1', 'Verbal 2']);
  });
  it('show in My Sessions with the right words, and the test title', () => {
    const rows = sessionRows({ attempts: [], exams: [finishAll(start())], drills: [] }, library);
    expect(rows[0]).toMatchObject({
      kind: 'full_test',
      title: 'ETS Official Guide Practice Test 1',
      detail: 'Two essays and four sections',
      done: true,
      usable: true,
      score: { correct: 100, total: 100 },
    });
    const open = sessionRows({ attempts: [], exams: [start()], drills: [] }, library)[0];
    expect(open.detail).toBe('Stage 1 of 6');
  });
});
