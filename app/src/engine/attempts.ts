import type { Attempt, Region, Response, Span } from '../content/types';
import { validHighlights, validSpans, withSpans } from './highlights';

export function createAttempt(
  sectionId: string,
  datasetVersion: string,
  id = crypto.randomUUID(),
  now = new Date().toISOString(),
): Attempt {
  return {
    schemaVersion: 1,
    id,
    datasetVersion,
    sectionId,
    createdAt: now,
    updatedAt: now,
    revision: 0,
    currentIndex: 0,
    currentPositionId: null,
    responses: {},
    marked: [],
    status: 'in_progress',
  };
}
export type Action =
  | { type: 'answer'; positionId: string; response: Response }
  | { type: 'navigate'; index: number }
  | { type: 'mark'; positionId: string }
  | { type: 'highlight'; positionId: string; region: Region; spans: Span[] }
  | { type: 'submit' };
export function transition(a: Attempt, action: Action, now = new Date().toISOString()): Attempt {
  if (a.status === 'submitted') return a;
  const next: Attempt = { ...a, revision: a.revision + 1, updatedAt: now };
  if (action.type === 'answer') next.responses = { ...a.responses, [action.positionId]: action.response };
  if (action.type === 'navigate') {
    if (!Number.isInteger(action.index) || action.index < 0) throw new Error('Invalid question index');
    next.currentIndex = action.index;
  }
  if (action.type === 'mark')
    next.marked = a.marked.includes(action.positionId) ? a.marked.filter(id => id !== action.positionId) : [...a.marked, action.positionId];
  if (action.type === 'highlight') {
    if (!validSpans(action.spans)) return a;
    const highlights = withSpans(a.highlights, action.positionId, action.region, action.spans);
    if (highlights) next.highlights = highlights;
    else delete next.highlights;
  }
  if (action.type === 'submit') {
    next.status = 'submitted';
    next.submittedAt = now;
  }
  return next;
}
export function isAttempt(value: unknown): value is Attempt {
  const a = value as Attempt;
  return (
    !!a &&
    a.schemaVersion === 1 &&
    typeof a.id === 'string' &&
    typeof a.sectionId === 'string' &&
    typeof a.datasetVersion === 'string' &&
    Number.isInteger(a.currentIndex) &&
    a.currentIndex >= 0 &&
    Number.isInteger(a.revision) &&
    a.revision >= 0 &&
    Array.isArray(a.marked) &&
    a.marked.every(v => typeof v === 'string') &&
    (a.highlights === undefined || validHighlights(a.highlights)) &&
    !!a.responses &&
    typeof a.responses === 'object' &&
    !Array.isArray(a.responses) &&
    Object.values(a.responses).every(isResponse) &&
    ['in_progress', 'submitted'].includes(a.status) &&
    typeof a.createdAt === 'string' &&
    typeof a.updatedAt === 'string'
  );
}
function isResponse(value: unknown): value is Response {
  if (!value || typeof value !== 'object') return false;
  const r = value as Response;
  if (r.kind === 'choices') return Array.isArray(r.selected) && r.selected.every(v => typeof v === 'string');
  if (r.kind === 'numeric') return Array.isArray(r.values) && r.values.every(v => typeof v === 'string');
  return (
    r.kind === 'blanks' &&
    !!r.values &&
    typeof r.values === 'object' &&
    !Array.isArray(r.values) &&
    Object.values(r.values).every(v => typeof v === 'string')
  );
}
