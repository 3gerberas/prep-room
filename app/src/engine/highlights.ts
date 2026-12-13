import type { Highlights, KeywordTarget, Region, Span } from '../content/types';

/** Most highlighted pieces kept for one region of one question. */
export const MAX_SPANS = 200;
const MAX_OFFSET = 1_000_000;

/** Sorts spans and joins any that overlap or touch. */
export function normalize(spans: Span[]): Span[] {
  const merged: Span[] = [];
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** Highlights [start, end), or removes the highlight when that whole range is already highlighted. */
export function toggleSpan(spans: Span[], start: number, end: number): Span[] {
  if (!(end > start)) return spans;
  if (spans.some(([s, e]) => s <= start && e >= end)) {
    return spans.flatMap(([s, e]): Span[] =>
      e <= start || s >= end ? [[s, e]] : [...(s < start ? [[s, start] as Span] : []), ...(e > end ? [[end, e] as Span] : [])],
    );
  }
  const next = normalize([...spans, [start, end]]);
  return next.length > MAX_SPANS ? spans : next;
}

/**
 * The same rule over several regions picked in one selection (IELTS: paragraphs and question groups, each under its own key): when every picked piece is
 * already highlighted they are all removed, otherwise they all end up highlighted. A region left with nothing is dropped.
 */
export function toggleAcross(marks: Record<string, Span[]>, picked: [key: string, span: Span][]): Record<string, Span[]> {
  const covered = (key: string, [s, e]: Span) => normalize(marks[key] ?? []).some(([a, b]) => a <= s && b >= e);
  const remove = picked.every(([key, span]) => covered(key, span)),
    next = { ...marks };
  for (const [key, span] of picked) {
    if (!remove && covered(key, span)) continue;
    const spans = toggleSpan(normalize(next[key] ?? []), span[0], span[1]);
    if (spans.length) next[key] = spans;
    else delete next[key];
  }
  return next;
}

/** Shrinks a range so it neither starts nor ends on whitespace. Null when only whitespace is left. */
export function trimSpan(text: string, start: number, end: number): Span | null {
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return end > start ? [start, end] : null;
}

/** The ranges the keyword targets of one region point at, found by counting occurrences from 1. */
export function keywordSpans(text: string, targets: KeywordTarget[], region: Region): Span[] {
  const found: Span[] = [];
  for (const t of targets) {
    if (t.region !== region) continue;
    let at = -1;
    for (let i = 0; i < t.occurrence; i++) {
      at = text.indexOf(t.text, at + 1);
      if (at < 0) break;
    }
    if (at >= 0) found.push([at, at + t.text.length]);
  }
  return normalize(found);
}

export function validSpans(value: unknown): value is Span[] {
  if (!Array.isArray(value) || value.length > MAX_SPANS) return false;
  let previous = -1;
  return value.every(
    s =>
      Array.isArray(s) &&
      s.length === 2 &&
      Number.isSafeInteger(s[0]) &&
      Number.isSafeInteger(s[1]) &&
      s[0] > previous &&
      s[1] > s[0] &&
      s[1] <= MAX_OFFSET &&
      (previous = s[1]) >= 0,
  );
}

/** Saved highlights are plain data: positions that belong to the session, two named regions, sorted spans that never touch. */
export function validHighlights(value: unknown, positionIds?: string[]): value is Highlights {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([id, marks]) =>
      (!positionIds || positionIds.includes(id)) &&
      id.length > 0 &&
      id.length <= 500 &&
      !!marks &&
      typeof marks === 'object' &&
      !Array.isArray(marks) &&
      Object.entries(marks).every(
        ([region, spans]) =>
          (region === 'passage' || region === 'question') && validSpans(spans) && spans.every((s, i) => i === 0 || s[0] > spans[i - 1][1]),
      ),
  );
}

/** Returns the highlights with one region replaced. An empty region, and then an empty position, is dropped. */
export function withSpans(highlights: Highlights | undefined, positionId: string, region: Region, spans: Span[]): Highlights | undefined {
  const marks = { ...highlights?.[positionId], [region]: spans };
  if (!spans.length) delete marks[region];
  const next = { ...highlights, [positionId]: marks };
  if (!Object.keys(marks).length) delete next[positionId];
  return Object.keys(next).length ? next : undefined;
}

/** Copies a validated highlight record, keeping only the two known regions. */
export function cleanHighlights(highlights: Highlights): Highlights {
  const copy = (spans?: Span[]) => spans?.map(([s, e]): Span => [s, e]);
  return Object.fromEntries(
    Object.entries(highlights).map(([id, m]) => [
      id,
      { ...(m.passage ? { passage: copy(m.passage) } : {}), ...(m.question ? { question: copy(m.question) } : {}) },
    ]),
  );
}
