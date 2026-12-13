import type { Attempt, Library, Region, Response, Section, Span, TestDefinition } from '../content/types';
import { createAttempt, isAttempt, transition } from './attempts';
import { sectionResults } from './grading';
import { routeFor, type Difficulty } from './routing';
import { matchesVersion, versionOfTest } from './versions';

export type { Difficulty };
export type Subject = 'quant' | 'verbal';
/** What a first section scored and which second section it led to. */
export interface Routed {
  correct: number;
  total: number;
  route: Difficulty;
}
export type Routes = Record<'quant' | 'verbal', Difficulty>;
export interface ExamStage {
  id: string;
  durationSeconds: number;
  status: 'pending' | 'active' | 'submitted' | 'expired';
  startedAt: number | null;
  deadline: number | null;
  endedAt: number | null;
  attempt?: Attempt;
  essay?: string;
}
export interface Exam {
  schemaVersion: 1;
  id: string;
  datasetVersion: string;
  testId: string;
  kind: 'full_test' | 'timed_section';
  /** The second sections chosen for an adaptive-shaped test. A fixed test (a book's practice test) has none. */
  routes?: Routes;
  /** The test is a fixed one: its stages and times come from its definition, in order, with no routing. Absent means a GregMat-shaped test. */
  fixed?: true;
  /** Present on adaptive full tests; each subject is filled in when its first section ends. */
  adaptive?: Partial<Record<Subject, Routed>>;
  /** A full test with no clock: stages have no deadline and never expire. Absent means timed. */
  untimed?: true;
  /** Practice tools (keyword underline and highlighter) were switched on for this test. Absent means off. */
  tools?: true;
  multiplier: number;
  stages: ExamStage[];
  currentStage: number;
  status: 'in_progress' | 'completed';
  revision: number;
  createdAt: string;
  updatedAt: string;
}
export const ETS_TIMING_SOURCE = 'https://www.ets.org/gre/test-takers/general-test/prepare/test-structure.html';
export function standardSeconds(section: Section): number {
  return (section.subject === 'quant' ? (section.stage === 1 ? 21 : 26) : section.stage === 1 ? 18 : 23) * 60;
}
/** An essay stage of a fixed test is named for its prompt; GregMat's single essay stage is just "writing". */
export const isWritingStage = (id: string) => id === 'writing' || id.startsWith('writing:');
const writingStageId = (promptId?: string) => (promptId ? `writing:${promptId}` : 'writing');
/** The writing prompt a stage asks for, when the stage names one. */
export const promptOfStage = (id: string) => (id.startsWith('writing:') ? id.slice('writing:'.length) : undefined);
/** The stage ids of a full test in order. An adaptive step takes the section its subject's route leads to. */
export function flowStageIds(test: TestDefinition, routes?: Routes): string[] {
  return test.flow.map(step =>
    step.kind === 'writing' ? writingStageId(step.promptId) : step.kind === 'section' ? step.sectionId : step.routes[routes![step.subject]],
  );
}
/** The time a test gives one stage (an essay or a section), or undefined when it sets none, as GregMat's tests do not. */
function stepSeconds(test: TestDefinition, stageId: string): number | undefined {
  for (const step of test.flow)
    if (step.kind !== 'adaptive_section' && (step.kind === 'writing' ? writingStageId(step.promptId) : step.sectionId) === stageId)
      return step.durationSeconds;
}
/** How long a section runs on its own: the time its test gives it, or else the app's test-pace time. */
export function sectionSeconds(data: Library, section: Section): number {
  const test = Object.values(data.tests).find(t => t.sectionIds.includes(section.id));
  return (test && stepSeconds(test, section.id)) ?? standardSeconds(section);
}
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
/** What a full test is made of, for the words on screen: essays, sections, questions and minutes at standard time. */
export function describeTest(test: TestDefinition, data: Library) {
  const sections = test.flow.flatMap(step =>
    step.kind === 'section' ? [data.sections[step.sectionId]] : step.kind === 'adaptive_section' ? [data.sections[step.routes.medium]] : [],
  );
  const essays = test.flow.filter(step => step.kind === 'writing').length;
  const essayPhrase =
    test.format !== 'fixed'
      ? 'Writing'
      : `${NUMBER_WORDS[essays] ?? essays} ${essays === 1 ? 'essay' : 'essays'}`.replace(/^./, c => c.toUpperCase());
  return {
    essays,
    essayPhrase,
    sections: sections.length,
    questions: sections.reduce((n, s) => n + s.positions.length, 0),
    minutes: Math.round((test.durationSeconds ?? 118 * 60) / 60),
  };
}
/** What a full test is made of, in words: "Writing and four sections", "Two essays and four sections". */
export function testShape(test: TestDefinition | undefined, data: Library): string {
  if (!test) return 'Writing and four sections';
  const { essayPhrase, sections } = describeTest(test, data);
  return `${essayPhrase} and ${NUMBER_WORDS[sections] ?? sections} sections`;
}
export function createExam(
  data: Library,
  config: {
    testId: string;
    sectionId?: string;
    routes?: Routes;
    adaptive?: boolean;
    untimed?: boolean;
    tools?: boolean;
    multiplier: number;
    customMinutes?: number;
  },
  now = Date.now(),
  id = crypto.randomUUID(),
): Exam {
  const test = data.tests[config.testId],
    version = versionOfTest(data, config.testId)!;
  const fixed = test?.format === 'fixed';
  if (
    !test ||
    ![1, 1.5, 2].includes(config.multiplier) ||
    (!fixed && !['quant', 'verbal'].every(s => ['easy', 'medium', 'hard'].includes(config.routes?.[s as keyof Routes] as string)))
  )
    throw Error('Invalid test setup.');
  if (
    config.customMinutes !== undefined &&
    (!config.sectionId || !Number.isFinite(config.customMinutes) || config.customMinutes < 1 || config.customMinutes > 180)
  )
    throw Error('Custom sections must be between 1 and 180 minutes.');
  let ids: string[];
  if (config.sectionId) {
    if (!test.sectionIds.includes(config.sectionId)) throw Error('Section does not belong to this test.');
    ids = [config.sectionId];
  } else {
    ids = flowStageIds(test, config.routes);
    const gregmatQuestions = () => ids.filter(id => !isWritingStage(id)).reduce((n, id) => n + data.sections[id].positions.length, 0);
    const whole = fixed
      ? new Set(ids).size === ids.length && ids.every(id => isWritingStage(id) || !!data.sections[id])
      : ids.length === 5 && ids[0] === 'writing' && new Set(ids).size === 5 && gregmatQuestions() === 54;
    if (!whole) throw Error('The full-test flow is incomplete.');
  }
  /** The time a stage has at standard pace: the test's own time for it, or GregMat's essay and test-pace times. */
  const standard = (stageId: string) =>
    stepSeconds(test, stageId) ?? (isWritingStage(stageId) ? 1800 : standardSeconds(data.sections[stageId]));
  const untimed = !!config.untimed && !config.sectionId,
    iso = new Date(now).toISOString();
  const stages: ExamStage[] = ids.map((stageId, i) => {
    const seconds = config.customMinutes ? config.customMinutes * 60 : standard(stageId) * (untimed ? 1 : config.multiplier); // untimed keeps the test-pace length as a reference only
    return {
      id: stageId,
      durationSeconds: seconds,
      status: i === 0 ? 'active' : 'pending',
      startedAt: i === 0 ? now : null,
      deadline: i === 0 && !untimed ? now + seconds * 1000 : null,
      endedAt: null,
      ...(isWritingStage(stageId)
        ? { essay: '' }
        : {
            attempt: {
              ...createAttempt(stageId, version, `${id}:${stageId}`, iso),
              currentPositionId: data.sections[stageId].positions[0].id,
            },
          }),
    };
  });
  return {
    schemaVersion: 1,
    id,
    datasetVersion: version,
    testId: test.id,
    kind: config.sectionId ? 'timed_section' : 'full_test',
    ...(fixed ? { fixed: true as const } : { routes: { ...config.routes! } }),
    ...(config.adaptive && !config.sectionId && !fixed ? { adaptive: {} } : {}),
    ...(untimed ? { untimed: true as const } : {}),
    ...(config.tools ? { tools: true as const } : {}),
    multiplier: config.multiplier,
    stages,
    currentStage: 0,
    status: 'in_progress',
    revision: 0,
    createdAt: iso,
    updatedAt: iso,
  };
}
export function remainingSeconds(stage: ExamStage, now = Date.now()): number {
  return stage.status === 'pending'
    ? stage.durationSeconds
    : stage.status === 'active' && stage.deadline !== null
      ? Math.min(stage.durationSeconds, Math.max(0, Math.ceil((stage.deadline - now) / 1000)))
      : 0;
}
export function elapsedSeconds(stage: ExamStage, now = Date.now()): number {
  if (stage.startedAt === null) return 0;
  const seconds = Math.max(0, ((stage.endedAt ?? now) - stage.startedAt) / 1000);
  return stage.deadline === null ? seconds : Math.min(stage.durationSeconds, seconds); // an untimed stage has no cap
}
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)
    .toString()
    .padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
}
export const wordCount = (text: string) => (text.trim() ? text.trim().split(/\s+/u).length : 0);
export type ExamAction = { stageId: string } & (
  | { type: 'start' }
  | { type: 'finish' }
  | { type: 'expire' }
  | { type: 'essay'; text: string }
  | { type: 'answer'; positionId: string; response: Response }
  | { type: 'mark'; positionId: string }
  | { type: 'highlight'; positionId: string; region: Region; spans: Span[] }
  | { type: 'navigate'; index: number }
);

/** After a first section ends, swap that subject's not-yet-started second section for the one its score leads to. */
function routeSecondSection(
  exam: Exam,
  stages: ExamStage[],
  finished: ExamStage,
  data: Library,
): Pick<Exam, 'stages' | 'routes' | 'adaptive'> | null {
  const first = data.sections[finished.id];
  if (!exam.adaptive || !first || first.stage !== 1 || !finished.attempt) return null;
  const slot = stages.findIndex(
    s =>
      s.status === 'pending' && !isWritingStage(s.id) && data.sections[s.id].subject === first.subject && data.sections[s.id].stage === 2,
  );
  const step = data.tests[exam.testId].flow.find(f => f.kind === 'adaptive_section' && f.subject === first.subject);
  if (slot < 0 || step?.kind !== 'adaptive_section') return null;
  const { correct, total } = sectionResults(first, finished.attempt, data),
    route = routeFor(correct, total),
    target = data.sections[step.routes[route]];
  const next: ExamStage = {
    id: target.id,
    durationSeconds: standardSeconds(target) * exam.multiplier,
    status: 'pending',
    startedAt: null,
    deadline: null,
    endedAt: null,
    attempt: {
      ...createAttempt(
        target.id,
        exam.datasetVersion,
        `${exam.id}:${target.id}` as ReturnType<typeof crypto.randomUUID>,
        new Date(finished.endedAt!).toISOString(),
      ),
      currentPositionId: target.positions[0].id,
    },
  };
  return {
    stages: stages.map((s, i) => (i === slot ? next : s)),
    routes: { ...exam.routes!, [first.subject]: route },
    adaptive: { ...exam.adaptive, [first.subject]: { correct, total, route } },
  };
}
function completeStage(exam: Exam, reason: 'submitted' | 'expired', now: number, data: Library): Exam {
  const index = exam.currentStage,
    stage = exam.stages[index];
  if (exam.status !== 'in_progress' || stage.status !== 'active') return exam;
  const endedAt = exam.untimed ? now : reason === 'expired' ? stage.deadline! : Math.min(now, stage.deadline!);
  const finished: ExamStage = {
    ...stage,
    status: reason,
    endedAt,
    ...(stage.attempt ? { attempt: transition(stage.attempt, { type: 'submit' }, new Date(endedAt).toISOString()) } : {}),
  };
  const stages = exam.stages.map((s, i) => (i === index ? finished : s));
  const final = index === stages.length - 1;
  return {
    ...exam,
    stages,
    ...routeSecondSection(exam, stages, finished, data),
    status: final ? 'completed' : 'in_progress',
    currentStage: final ? index : index + 1,
    revision: exam.revision + 1,
    updatedAt: new Date(now).toISOString(),
  };
}
export function expireExam(exam: Exam, data: Library, now = Date.now()): Exam {
  const stage = exam.stages[exam.currentStage];
  return exam.status === 'in_progress' && stage.status === 'active' && stage.deadline !== null && now >= stage.deadline
    ? completeStage(exam, 'expired', now, data)
    : exam;
}
export function examAction(exam: Exam, action: ExamAction, data: Library, now = Date.now()): Exam {
  const expired = expireExam(exam, data, now);
  if (expired !== exam) return expired; // Never apply an answer that arrives at or after the deadline.
  if (exam.status !== 'in_progress') return exam;
  const stage = exam.stages[exam.currentStage];
  if (action.stageId !== stage.id) return exam;
  if (action.type === 'start') {
    if (stage.status !== 'pending') return exam;
    return update({ ...stage, status: 'active', startedAt: now, deadline: exam.untimed ? null : now + stage.durationSeconds * 1000 });
  }
  if (stage.status !== 'active') return exam;
  if (action.type === 'finish') return completeStage(exam, 'submitted', now, data);
  if (action.type === 'expire') return exam;
  if (action.type === 'highlight' && !exam.tools) return exam;
  if (action.type === 'essay') return isWritingStage(stage.id) ? update({ ...stage, essay: action.text }) : exam;
  if (!stage.attempt) return exam;
  const section = data.sections[stage.id];
  if (action.type === 'navigate' && (!Number.isInteger(action.index) || action.index < 0 || action.index >= section.positions.length))
    return exam;
  if (
    (action.type === 'answer' || action.type === 'mark' || action.type === 'highlight') &&
    !section.positions.some(p => p.id === action.positionId)
  )
    return exam;
  const attempt = transition(stage.attempt, action, new Date(now).toISOString());
  return update({ ...stage, attempt: { ...attempt, currentPositionId: section.positions[attempt.currentIndex].id } });
  function update(next: ExamStage): Exam {
    return {
      ...exam,
      revision: exam.revision + 1,
      updatedAt: new Date(now).toISOString(),
      stages: exam.stages.map((s, i) => (i === exam.currentStage ? next : s)),
    };
  }
}
export function examResults(exam: Exam, data: Library) {
  if (exam.status !== 'completed') throw Error('Results stay hidden until the test is complete.');
  return exam.stages
    .filter(s => s.attempt)
    .map(s => ({ stage: s, section: data.sections[s.id], ...sectionResults(data.sections[s.id], s.attempt!, data) }));
}
/** A stage that has started: it needs a start time, and either a consistent deadline or, in an untimed test, none. */
function startedStageInvalid(e: Exam, s: ExamStage, finished: boolean): boolean {
  if (s.startedAt === null) return true;
  if (e.untimed)
    return s.deadline !== null || (finished ? s.status === 'expired' || s.endedAt === null || s.endedAt < s.startedAt : s.endedAt !== null);
  return (
    s.deadline === null ||
    s.deadline <= s.startedAt ||
    (finished ? s.endedAt === null || s.endedAt < s.startedAt || s.endedAt > s.deadline : s.endedAt !== null)
  );
}
function validRouting(e: Exam): boolean {
  if (e.adaptive === undefined) return true;
  if (e.kind !== 'full_test' || !e.adaptive || typeof e.adaptive !== 'object' || Array.isArray(e.adaptive)) return false;
  return Object.entries(e.adaptive).every(
    ([subject, r]) =>
      (subject === 'quant' || subject === 'verbal') &&
      !!r &&
      Number.isInteger(r.correct) &&
      Number.isInteger(r.total) &&
      r.total > 0 &&
      r.correct >= 0 &&
      r.correct <= r.total &&
      routeFor(r.correct, r.total) === r.route &&
      e.routes?.[subject] === r.route,
  );
}
export function isExam(value: unknown): value is Exam {
  if (!value || typeof value !== 'object') return false;
  const e = value as Exam;
  return (
    e.schemaVersion === 1 &&
    typeof e.id === 'string' &&
    typeof e.datasetVersion === 'string' &&
    typeof e.testId === 'string' &&
    ['full_test', 'timed_section'].includes(e.kind) &&
    ['in_progress', 'completed'].includes(e.status) &&
    [1, 1.5, 2].includes(e.multiplier) &&
    (e.fixed === undefined
      ? !!e.routes && ['easy', 'medium', 'hard'].includes(e.routes.quant) && ['easy', 'medium', 'hard'].includes(e.routes.verbal)
      : e.fixed === true && e.routes === undefined && e.adaptive === undefined) &&
    Number.isInteger(e.revision) &&
    e.revision >= 0 &&
    typeof e.createdAt === 'string' &&
    typeof e.updatedAt === 'string' &&
    Array.isArray(e.stages) &&
    (e.kind === 'full_test' ? (e.fixed ? e.stages.length >= 2 && e.stages.length <= 12 : e.stages.length === 5) : e.stages.length === 1) &&
    Number.isInteger(e.currentStage) &&
    e.currentStage >= 0 &&
    e.currentStage < e.stages.length &&
    e.stages.every(
      s =>
        typeof s.id === 'string' &&
        Number.isFinite(s.durationSeconds) &&
        s.durationSeconds > 0 &&
        ['pending', 'active', 'submitted', 'expired'].includes(s.status) &&
        [s.startedAt, s.deadline, s.endedAt].every(t => t === null || Number.isFinite(t)) &&
        (s.status !== 'active' || (s.startedAt !== null && (e.untimed ? s.deadline === null : s.deadline !== null))) &&
        (isWritingStage(s.id) ? typeof s.essay === 'string' && s.attempt === undefined : isAttempt(s.attempt)),
    ) &&
    (e.kind === 'timed_section'
      ? !isWritingStage(e.stages[0].id)
      : e.fixed
        ? e.stages.every((s, i) => !isWritingStage(s.id) || e.stages.slice(0, i).every(p => isWritingStage(p.id)))
        : e.stages[0].id === 'writing' && e.stages.slice(1).every(s => s.id !== 'writing')) &&
    validRouting(e) &&
    (e.untimed === undefined || (e.untimed === true && e.kind === 'full_test')) &&
    (e.tools === undefined || e.tools === true) &&
    new Set(e.stages.map(s => s.id)).size === e.stages.length &&
    e.stages.every((s, i) => {
      const finished = s.status === 'submitted' || s.status === 'expired';
      if (
        e.status === 'completed'
          ? !finished
          : i < e.currentStage
            ? !finished
            : i > e.currentStage
              ? s.status !== 'pending'
              : s.status !== 'active' && s.status !== 'pending'
      )
        return false;
      if (s.status === 'pending' ? s.startedAt !== null || s.deadline !== null || s.endedAt !== null : startedStageInvalid(e, s, finished))
        return false;
      return (
        !s.attempt ||
        (s.attempt.sectionId === s.id &&
          s.attempt.datasetVersion === e.datasetVersion &&
          (finished ? s.attempt.status === 'submitted' : s.attempt.status === 'in_progress'))
      );
    }) &&
    (e.status !== 'completed' || e.currentStage === e.stages.length - 1)
  );
}
export function compatibleExam(exam: Exam, data: Library): boolean {
  const test = data.tests[exam.testId];
  return (
    matchesVersion(data, exam.datasetVersion, versionOfTest(data, exam.testId)) &&
    !!test &&
    (exam.kind !== 'full_test' || flowStageIds(test, exam.routes).join('\n') === exam.stages.map(s => s.id).join('\n')) &&
    exam.stages.every(s =>
      isWritingStage(s.id)
        ? s.id === 'writing' || !!data.writingPrompts[promptOfStage(s.id)!]
        : data.tests[exam.testId].sectionIds.includes(s.id) && !!s.attempt && s.attempt.currentIndex < data.sections[s.id].positions.length,
    )
  );
}
