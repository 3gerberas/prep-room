import type { Attempt, Library, Response } from '../content/types';
import { isAttempt } from './attempts';
import { cleanHighlights } from './highlights';
import { flowStageIds, isExam, isWritingStage, type Exam } from './exam';
import { isEssay, type Essay } from './essays';
import { cleanIeltsSession, isIeltsSession, type IeltsSession } from './ieltsSessions';
import { isDrill, positionMap, validResponse, type Drill } from './progress';
import { cleanCardProgress, isCardProgress, type CardProgress } from './study';
import { isCurrent, matchesVersion, versionOfPositions, versionOfTest } from './versions';

export interface Backup {
  format: 'gre-studio-backup';
  schemaVersion: 1;
  exportedAt: string;
  datasetVersion: string;
  attempts: Attempt[];
  exams: Exam[];
  drills: Drill[];
  /** Practice essays. A backup made before essays existed has none; it is read as an empty list. */
  essays: Essay[];
  /** IELTS sessions. A backup made before they existed has none; it is read as an empty list. */
  ielts: IeltsSession[];
  /** Study card progress. A backup made before it existed has none; it is read as an empty list. */
  study: CardProgress[];
}
export const MAX_BACKUP_BYTES = 20_000_000;
const date = (v: unknown): v is string => typeof v === 'string' && v.length <= 64 && Number.isFinite(Date.parse(v));
// eslint-disable-next-line no-control-regex -- control characters are exactly what an id must not hold
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 500 && !/[\x00-\x1f]/.test(v);
function requireValue(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}

export function validateBackup(input: unknown, data: Library): Backup {
  const b = input as Backup;
  requireValue(b && b.format === 'gre-studio-backup' && b.schemaVersion === 1, 'Unsupported backup format or version.');
  requireValue(date(b.exportedAt) && id(b.datasetVersion), 'The backup metadata is invalid.');
  for (const family of ['attempts', 'exams', 'drills'] as const) {
    requireValue(Array.isArray(b[family]) && b[family].length <= 10000, `Invalid ${family} list.`);
    requireValue(new Set(b[family].map(r => r?.id)).size === b[family].length, `Duplicate IDs in ${family}.`);
  }
  const essays: unknown = b.essays ?? [];
  requireValue(Array.isArray(essays) && essays.length <= 10000, 'Invalid essays list.');
  requireValue(new Set((essays as Essay[]).map(e => e?.id)).size === essays.length, 'Duplicate IDs in essays.');
  const ielts: unknown = b.ielts ?? [];
  requireValue(Array.isArray(ielts) && ielts.length <= 10000, 'Invalid IELTS sessions list.');
  requireValue(new Set((ielts as IeltsSession[]).map(s => s?.id)).size === ielts.length, 'Duplicate IDs in IELTS sessions.');
  for (const s of ielts as IeltsSession[]) requireValue(isIeltsSession(s), 'A saved IELTS session is malformed.');
  const study: unknown = b.study ?? [];
  requireValue(Array.isArray(study) && study.length <= 1000 && study.every(isCardProgress), 'Saved study card progress is malformed.');
  requireValue(new Set((study as CardProgress[]).map(p => p.id)).size === study.length, 'Duplicate IDs in study card progress.');
  const positions = positionMap(data);
  function record(r: { id: string; datasetVersion: string; createdAt: string; updatedAt: string; revision: number; submittedAt?: string }) {
    requireValue(
      id(r.id) &&
        id(r.datasetVersion) &&
        date(r.createdAt) &&
        date(r.updatedAt) &&
        Number.isSafeInteger(r.revision) &&
        r.revision >= 0 &&
        (r.submittedAt === undefined || date(r.submittedAt)),
      'A session has invalid identifiers, timestamps, or revision.',
    );
  }
  function responses(values: Record<string, Response>, allowed?: string[]) {
    requireValue(Object.keys(values).length <= 342, 'Too many responses in a session.');
    for (const [pid, response] of Object.entries(values)) {
      requireValue(id(pid) && validResponse(response), 'A response is malformed.');
      if (!allowed) continue;
      requireValue(allowed.includes(pid), 'A response references a question outside its session.');
      const q = data.questions[positions.get(pid)!.position.questionId];
      if (q.type === 'numeric_entry')
        requireValue(
          response.kind === 'numeric' && response.values.length === (q.entryFormat === 'fraction' ? 2 : 1),
          'Numeric entry fields do not match the question.',
        );
      else if (q.type === 'multi_blank' || q.type === 'synonym_pairs')
        requireValue(
          response.kind === 'blanks' &&
            Object.entries(response.values).every(([bid, cid]) =>
              q.blanks.some(blank => blank.id === bid && (cid === '' || blank.choices.some(c => c.id === cid))),
            ),
          'Blank choices do not match the question.',
        );
      else
        requireValue(
          response.kind === 'choices' &&
            (q.type === 'multiple_select' || response.selected.length <= 1) &&
            response.selected.every(cid => q.choices.some(c => c.id === cid)),
          'Selected choices do not match the question.',
        );
    }
  }
  function attempt(a: Attempt) {
    requireValue(isAttempt(a), 'An untimed or section session is malformed.');
    record(a);
    requireValue(
      id(a.sectionId) && a.currentIndex < 342 && new Set(a.marked).size === a.marked.length && a.marked.length <= 342 && a.marked.every(id),
      'Session navigation or marks are invalid.',
    );
    let allowed: string[] | undefined;
    if (isCurrent(data, a, a.sectionId)) {
      const s = data.sections[a.sectionId];
      requireValue(s && a.currentIndex < s.positions.length, 'Session section or position is missing from this library.');
      allowed = s.positions.map(p => p.id);
      requireValue(
        a.marked.every(pid => allowed!.includes(pid)) && (a.currentPositionId == null || a.currentPositionId === allowed[a.currentIndex]),
        'Session position or marks do not match its section.',
      );
    } else requireValue(a.currentPositionId == null || id(a.currentPositionId), 'Invalid saved position.');
    if (allowed && a.highlights)
      requireValue(
        Object.keys(a.highlights).every(pid => allowed!.includes(pid)),
        'A highlight references a question outside its session.',
      );
    responses(a.responses, allowed);
  }
  for (const a of b.attempts) attempt(a);
  for (const e of b.exams) {
    requireValue(isExam(e), 'A timed session has inconsistent stages or status.');
    record(e);
    requireValue(id(e.testId), 'Invalid test identifier.');
    for (const s of e.stages) {
      requireValue(
        id(s.id) &&
          s.durationSeconds <= 21600 &&
          (s.startedAt === null || Number.isFinite(new Date(s.startedAt).getTime())) &&
          (s.deadline === null || Math.abs(s.deadline - s.startedAt! - s.durationSeconds * 1000) < 1),
        'A stage has an invalid deadline or duration.',
      );
      if (s.attempt) attempt(s.attempt);
      if (s.essay !== undefined)
        requireValue(typeof s.essay === 'string' && s.essay.length <= 1_000_000, 'The essay is too large or malformed.');
    }
    if (matchesVersion(data, e.datasetVersion, versionOfTest(data, e.testId))) {
      const test = data.tests[e.testId];
      requireValue(test, 'The test is missing from this library.');
      requireValue(!e.fixed || test.format === 'fixed', 'A fixed test was saved for a test that is not fixed.');
      const expected = e.kind === 'full_test' ? flowStageIds(test, e.routes) : [e.stages[0].id];
      requireValue(
        e.stages.every((s, i) => s.id === expected[i] && (isWritingStage(s.id) || test.sectionIds.includes(s.id))),
        'The test routes do not match the saved flow.',
      );
    }
  }
  for (const d of b.drills) {
    requireValue(isDrill(d), 'A retry session is malformed.');
    record(d);
    requireValue(
      d.title.length <= 200 && d.positionIds.every(id) && new Set(d.marked).size === d.marked.length,
      'Retry metadata is invalid.',
    );
    const drillCurrent = matchesVersion(data, d.datasetVersion, versionOfPositions(data, d.positionIds));
    if (drillCurrent)
      requireValue(
        d.positionIds.every(p => positions.has(p)),
        'A retry references unavailable questions.',
      );
    responses(d.responses, drillCurrent ? d.positionIds : undefined);
  }
  for (const e of essays as Essay[]) {
    requireValue(
      isEssay(e) && date(e.createdAt) && date(e.updatedAt) && (e.finishedAt === undefined || date(e.finishedAt)),
      'A saved essay is malformed.',
    );
    requireValue(
      e.durationSeconds === null || Math.abs(e.deadline! - e.startedAt! - e.durationSeconds * 1000) < 1,
      'An essay has an inconsistent clock.',
    );
  }
  // Retain only the supported fields; imported data cannot smuggle app content or scripts.
  const cleanResponse = (r: Response): Response =>
    r.kind === 'choices'
      ? { kind: r.kind, selected: [...r.selected] }
      : r.kind === 'numeric'
        ? { kind: r.kind, values: [...r.values] }
        : { kind: r.kind, values: { ...r.values } };
  const cleanResponses = (r: Record<string, Response>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cleanResponse(v)]));
  const cleanAttempt = (a: Attempt): Attempt => ({
    schemaVersion: 1,
    id: a.id,
    datasetVersion: a.datasetVersion,
    sectionId: a.sectionId,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    revision: a.revision,
    currentIndex: a.currentIndex,
    currentPositionId: a.currentPositionId ?? null,
    responses: cleanResponses(a.responses),
    marked: [...a.marked],
    ...(a.highlights ? { highlights: cleanHighlights(a.highlights) } : {}),
    status: a.status,
    ...(a.submittedAt ? { submittedAt: a.submittedAt } : {}),
  });
  const cleanEssay = (e: Essay): Essay => ({
    schemaVersion: 1,
    id: e.id,
    revision: e.revision,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    promptId: e.promptId,
    task: e.task,
    origin: e.origin,
    promptText: e.promptText,
    text: e.text,
    status: e.status,
    durationSeconds: e.durationSeconds,
    startedAt: e.startedAt,
    deadline: e.deadline,
    ...(e.finishedAt ? { finishedAt: e.finishedAt } : {}),
  });
  return {
    format: b.format,
    schemaVersion: 1,
    exportedAt: b.exportedAt,
    datasetVersion: b.datasetVersion,
    attempts: b.attempts.map(cleanAttempt),
    exams: b.exams.map(e => ({
      schemaVersion: 1,
      id: e.id,
      datasetVersion: e.datasetVersion,
      testId: e.testId,
      kind: e.kind,
      ...(e.fixed ? { fixed: true as const } : { routes: { ...e.routes! } }),
      ...(e.untimed ? { untimed: true as const } : {}),
      ...(e.tools ? { tools: true as const } : {}),
      ...(e.adaptive
        ? {
            adaptive: Object.fromEntries(
              Object.entries(e.adaptive).map(([k, r]) => [k, { correct: r.correct, total: r.total, route: r.route }]),
            ),
          }
        : {}),
      multiplier: e.multiplier,
      currentStage: e.currentStage,
      status: e.status,
      revision: e.revision,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      stages: e.stages.map(s => ({
        id: s.id,
        durationSeconds: s.durationSeconds,
        status: s.status,
        startedAt: s.startedAt,
        deadline: s.deadline,
        endedAt: s.endedAt,
        ...(s.attempt ? { attempt: cleanAttempt(s.attempt) } : {}),
        ...(s.essay !== undefined ? { essay: s.essay } : {}),
      })),
    })),
    drills: b.drills.map(d => ({
      schemaVersion: 1,
      id: d.id,
      datasetVersion: d.datasetVersion,
      title: d.title,
      positionIds: [...d.positionIds],
      responses: cleanResponses(d.responses),
      marked: [...d.marked],
      ...(d.highlights ? { highlights: cleanHighlights(d.highlights) } : {}),
      currentIndex: d.currentIndex,
      revision: d.revision,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      status: d.status,
      ...(d.plan ? { plan: { subject: d.plan.subject, tier: d.plan.tier, topic: d.plan.topic } } : {}),
      ...(d.origin
        ? {
            origin: {
              kind: d.origin.kind,
              choice: d.origin.choice,
              ...(d.origin.shuffled !== undefined ? { shuffled: d.origin.shuffled } : {}),
              ...(d.origin.sectionId !== undefined ? { sectionId: d.origin.sectionId } : {}),
            },
          }
        : {}),
      ...(d.clock ? { clock: { durationSeconds: d.clock.durationSeconds, startedAt: d.clock.startedAt, deadline: d.clock.deadline } } : {}),
      ...(d.submittedAt ? { submittedAt: d.submittedAt } : {}),
    })),
    essays: (essays as Essay[]).map(cleanEssay),
    ielts: (ielts as IeltsSession[]).map(cleanIeltsSession),
    study: (study as CardProgress[]).map(cleanCardProgress),
  };
}
export function parseBackup(text: string, data: Library): Backup {
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) throw Error('Backup exceeds the 20 MB limit.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text, (key, value) => {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw Error('Unsafe object key.');
      return value;
    });
  } catch {
    throw Error('The file is not a valid, safe JSON backup.');
  }
  return validateBackup(parsed, data);
}
export function importPlan(
  backup: Backup,
  existing: Pick<Backup, 'attempts' | 'exams' | 'drills'> & Partial<Pick<Backup, 'essays' | 'ielts' | 'study'>>,
  data: Library | string,
) {
  const current = (r: Attempt | Exam | Drill | Essay | IeltsSession | CardProgress) =>
    'promptText' in r || 'bookId' in r || 'cards' in r
      ? true
      : typeof data === 'string'
        ? r.datasetVersion === data
        : 'sectionId' in r
          ? isCurrent(data, r, r.sectionId)
          : 'testId' in r
            ? matchesVersion(data, r.datasetVersion, versionOfTest(data, r.testId))
            : matchesVersion(data, r.datasetVersion, versionOfPositions(data, r.positionIds));
  return (['attempts', 'exams', 'drills', 'essays', 'ielts', 'study'] as const).map(family => {
    const mine: (Attempt | Exam | Drill | Essay | IeltsSession | CardProgress)[] = backup[family] ?? [],
      ids = new Set((existing[family] ?? []).map(r => r.id));
    return {
      family,
      total: mine.length,
      add: mine.filter(r => !ids.has(r.id)).length,
      conflicts: mine.filter(r => ids.has(r.id)).length,
      mismatches: mine.filter(r => !current(r)).length,
    };
  });
}
