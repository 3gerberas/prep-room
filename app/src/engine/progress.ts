import type { Attempt, GradeStatus, Highlights, Library, Region, Response, Span } from '../content/types';
import type { Exam } from './exam';
import { compatibleExam } from './exam';
import { grade } from './grading';
import { validHighlights, validSpans, withSpans } from './highlights';
import { isCurrent, matchesVersion, versionOfPositions } from './versions';

/** What a practice set was built from. Absent on retry sets. */
export interface SetPlan {
  subject: 'quant' | 'verbal';
  tier: 'easy' | 'medium' | 'hard' | 'unrated' | 'mixed';
  topic: string | null;
}
/** What a set was made from, so its name can follow current wording. kind 'random' is a random pick from a source choice (with the plan); 'section' is one section. */
export interface DrillOrigin {
  kind: 'random' | 'section';
  choice: string;
  shuffled?: boolean;
  sectionId?: string;
}
/** A set's countdown: one deadline for the whole set, in milliseconds since the epoch. */
export interface DrillClock {
  durationSeconds: number;
  startedAt: number;
  deadline: number;
}
export interface Drill {
  plan?: SetPlan;
  origin?: DrillOrigin;
  clock?: DrillClock;
  schemaVersion: 1;
  id: string;
  datasetVersion: string;
  title: string;
  positionIds: string[];
  responses: Record<string, Response>;
  marked: string[];
  highlights?: Highlights;
  currentIndex: number;
  revision: number;
  createdAt: string;
  updatedAt: string;
  status: 'in_progress' | 'submitted';
  submittedAt?: string;
}
export function positionMap(data: Library) {
  return new Map(Object.values(data.sections).flatMap(s => s.positions.map(p => [p.id, { position: p, section: s }] as const)));
}
export function isDrill(value: unknown): value is Drill {
  const d = value as Drill;
  return (
    !!d &&
    d.schemaVersion === 1 &&
    typeof d.id === 'string' &&
    typeof d.datasetVersion === 'string' &&
    typeof d.title === 'string' &&
    Array.isArray(d.positionIds) &&
    d.positionIds.length > 0 &&
    d.positionIds.length <= 342 &&
    d.positionIds.every(p => typeof p === 'string') &&
    new Set(d.positionIds).size === d.positionIds.length &&
    Number.isInteger(d.currentIndex) &&
    d.currentIndex >= 0 &&
    d.currentIndex < d.positionIds.length &&
    Number.isInteger(d.revision) &&
    d.revision >= 0 &&
    ['in_progress', 'submitted'].includes(d.status) &&
    typeof d.createdAt === 'string' &&
    typeof d.updatedAt === 'string' &&
    Array.isArray(d.marked) &&
    d.marked.every(p => d.positionIds.includes(p)) &&
    !!d.responses &&
    typeof d.responses === 'object' &&
    !Array.isArray(d.responses) &&
    Object.entries(d.responses).every(([p, r]) => d.positionIds.includes(p) && validResponse(r)) &&
    (d.highlights === undefined || validHighlights(d.highlights, d.positionIds)) &&
    (d.plan === undefined || validPlan(d.plan)) &&
    (d.origin === undefined || validOrigin(d.origin)) &&
    (d.clock === undefined || validClock(d.clock))
  );
}
const validPlan = (p: SetPlan) =>
  !!p &&
  ['quant', 'verbal'].includes(p.subject) &&
  ['easy', 'medium', 'hard', 'unrated', 'mixed'].includes(p.tier) &&
  (p.topic === null || (typeof p.topic === 'string' && p.topic.length < 80));
const shortText = (v: unknown) => typeof v === 'string' && v.length <= 120;
const validOrigin = (o: DrillOrigin) =>
  !!o &&
  typeof o === 'object' &&
  ['random', 'section'].includes(o.kind) &&
  shortText(o.choice) &&
  (o.shuffled === undefined || typeof o.shuffled === 'boolean') &&
  (o.sectionId === undefined || shortText(o.sectionId)) &&
  (o.kind !== 'section' || !!o.sectionId);
const validClock = (c: DrillClock) =>
  !!c &&
  Number.isFinite(c.startedAt) &&
  Number.isFinite(c.deadline) &&
  c.durationSeconds > 0 &&
  c.durationSeconds <= 21600 &&
  Math.abs(c.deadline - c.startedAt - c.durationSeconds * 1000) < 1;
export function validResponse(value: unknown): value is Response {
  if (!value || typeof value !== 'object') return false;
  const r = value as Response;
  if (r.kind === 'choices')
    return (
      Array.isArray(r.selected) &&
      r.selected.every(v => typeof v === 'string' && v.length < 500) &&
      new Set(r.selected).size === r.selected.length
    );
  if (r.kind === 'numeric')
    return (
      Array.isArray(r.values) &&
      r.values.length >= 1 &&
      r.values.length <= 2 &&
      r.values.every(v => typeof v === 'string' && v.length <= 80)
    );
  return (
    r.kind === 'blanks' &&
    !!r.values &&
    typeof r.values === 'object' &&
    !Array.isArray(r.values) &&
    Object.values(r.values).every(v => typeof v === 'string' && v.length < 500)
  );
}
export function compatibleDrill(d: Drill, data: Library) {
  const positions = positionMap(data);
  return matchesVersion(data, d.datasetVersion, versionOfPositions(data, d.positionIds)) && d.positionIds.every(id => positions.has(id));
}
export function createDrill(
  ids: string[],
  data: Library,
  now = new Date().toISOString(),
  id = crypto.randomUUID(),
  extra: { title?: string; plan?: SetPlan; origin?: DrillOrigin; clock?: DrillClock } = {},
): Drill {
  if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !positionMap(data).has(id)))
    throw Error('Choose at least one available question.');
  return {
    schemaVersion: 1,
    id,
    datasetVersion: versionOfPositions(data, ids)!,
    title: extra.title ?? 'Focused Retry',
    positionIds: [...ids],
    responses: {},
    marked: [],
    currentIndex: 0,
    revision: 0,
    createdAt: now,
    updatedAt: now,
    status: 'in_progress',
    ...(extra.plan ? { plan: extra.plan } : {}),
    ...(extra.origin ? { origin: extra.origin } : {}),
    ...(extra.clock ? { clock: extra.clock } : {}),
  };
}
export type DrillAction =
  | { type: 'answer'; id: string; response: Response }
  | { type: 'mark'; id: string }
  | { type: 'highlight'; id: string; region: Region; spans: Span[] }
  | { type: 'navigate'; index: number }
  | { type: 'submit' }
  | { type: 'expire' };
/** Closes a timed set whose deadline has passed, as of the deadline itself. */
export function expireDrill(d: Drill, nowMs = Date.now()): Drill {
  if (d.status !== 'in_progress' || !d.clock || nowMs < d.clock.deadline) return d;
  const at = new Date(d.clock.deadline).toISOString();
  return { ...d, status: 'submitted', submittedAt: at, updatedAt: at, revision: d.revision + 1 };
}
export function drillAction(d: Drill, action: DrillAction, now = new Date().toISOString()): Drill {
  if (d.status === 'submitted') return d;
  const expired = expireDrill(d, Date.parse(now)); // never apply input that arrives at or after the deadline
  if (expired !== d || action.type === 'expire') return expired;
  if ('id' in action && !d.positionIds.includes(action.id)) return d;
  if (action.type === 'navigate' && (!Number.isInteger(action.index) || action.index < 0 || action.index >= d.positionIds.length)) return d;
  const next = { ...d, revision: d.revision + 1, updatedAt: now };
  if (action.type === 'answer') next.responses = { ...d.responses, [action.id]: action.response };
  if (action.type === 'mark')
    next.marked = d.marked.includes(action.id) ? d.marked.filter(id => id !== action.id) : [...d.marked, action.id];
  if (action.type === 'highlight') {
    if (!validSpans(action.spans)) return d;
    const highlights = withSpans(d.highlights, action.id, action.region, action.spans);
    if (highlights) next.highlights = highlights;
    else delete next.highlights;
  }
  if (action.type === 'navigate') next.currentIndex = action.index;
  if (action.type === 'submit') {
    next.status = 'submitted';
    next.submittedAt = now;
  }
  return next;
}
export type SourceKind = 'practice' | 'timed_section' | 'full_test' | 'retry' | 'practice_set';
export interface Observation {
  positionId: string;
  questionId: string;
  testId: string;
  subject: string;
  type: string;
  difficulty: string;
  at: string;
  sourceId: string;
  kind: SourceKind;
  marked: boolean;
  status: GradeStatus;
  correct: boolean;
}
export function observations(attempts: Attempt[], exams: Exam[], drills: Drill[], data: Library): Observation[] {
  const positions = positionMap(data),
    result: Observation[] = [];
  function add(ids: string[], responses: Record<string, Response>, marked: string[], at: string, sourceId: string, kind: SourceKind) {
    if (!Number.isFinite(Date.parse(at))) return;
    at = new Date(at).toISOString();
    for (const id of ids) {
      const ref = positions.get(id);
      if (!ref) continue;
      const q = data.questions[ref.position.questionId];
      const g = grade(q, data.answers[q.id], responses[id]);
      result.push({
        positionId: id,
        questionId: q.id,
        testId: ref.section.testId ?? ref.section.sourceId,
        subject: ref.section.subject,
        type: q.type,
        difficulty: ref.section.kind === 'practice_set' ? 'book' : ref.section.difficulty,
        at,
        sourceId,
        kind,
        marked: marked.includes(id),
        ...g,
      });
    }
  }
  for (const a of attempts)
    if (isCurrent(data, a, a.sectionId) && a.status === 'submitted')
      add(
        data.sections[a.sectionId].positions.map(p => p.id),
        a.responses,
        a.marked,
        a.submittedAt || a.updatedAt,
        a.id,
        'practice',
      );
  for (const e of exams)
    if (e.status === 'completed' && compatibleExam(e, data))
      for (const s of e.stages)
        if (s.attempt)
          add(
            data.sections[s.id].positions.map(p => p.id),
            s.attempt.responses,
            s.attempt.marked,
            e.updatedAt,
            e.id,
            e.kind,
          );
  for (const d of drills)
    if (d.status === 'submitted' && compatibleDrill(d, data))
      add(d.positionIds, d.responses, d.marked, d.submittedAt || d.updatedAt, d.id, d.plan ? 'practice_set' : 'retry');
  return result.sort(
    (a, b) => a.at.localeCompare(b.at) || a.sourceId.localeCompare(b.sourceId) || a.positionId.localeCompare(b.positionId),
  );
}
export function retryCandidates(rows: Observation[], mode: 'missed' | 'incorrect' | 'unanswered' | 'marked') {
  const latest = new Map<string, Observation>();
  for (const r of [...rows].sort((a, b) => a.at.localeCompare(b.at) || a.sourceId.localeCompare(b.sourceId))) latest.set(r.questionId, r);
  return [...latest.values()]
    .filter(r =>
      mode === 'marked'
        ? r.marked
        : mode === 'unanswered'
          ? r.status === 'unanswered'
          : mode === 'incorrect'
            ? !r.correct && r.status !== 'unanswered'
            : !r.correct,
    )
    .sort((a, b) => b.at.localeCompare(a.at) || a.positionId.localeCompare(b.positionId));
}
export function summaries(rows: Observation[], field: 'subject' | 'difficulty' | 'type' | 'day') {
  const groups = new Map<string, { label: string; correct: number; total: number; unanswered: number }>();
  for (const r of rows) {
    const label = field === 'day' ? r.at.slice(0, 10) : r[field];
    const g = groups.get(label) || { label, correct: 0, total: 0, unanswered: 0 };
    g.total++;
    g.correct += Number(r.correct);
    g.unanswered += Number(r.status === 'unanswered');
    groups.set(label, g);
  }
  return [...groups.values()]
    .sort((a, b) => a.label.localeCompare(b.label))
    .map(g => ({ ...g, percent: Math.round((g.correct / g.total) * 100) }));
}
