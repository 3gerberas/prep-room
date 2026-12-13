import type { IeltsPassage, ReadingTest } from '../content/ielts';

export const TFNG = ['T', 'F', 'NG'] as const;
export const YNNG = ['Y', 'N', 'NG'] as const;
export type IeltsGrade = 'correct' | 'incorrect' | 'unanswered';

/** An answer as it is compared: lower case, accents and outer punctuation dropped, single spaces. */
export const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,;:!?"']+|[\s.,;:!?"']+$/g, '');

/** Every answer a key entry accepts: "10/ten" is either, "metal(s)" and "fermentation (process)" accept the part in brackets or not. */
export function variants(key: string): string[] {
  const expand = (text: string): string[] => {
    const m = /\(([^)]*)\)/.exec(text);
    if (!m) return [normalize(text)];
    const [before, after] = [text.slice(0, m.index), text.slice(m.index + m[0].length)];
    return [...expand(before + after), ...expand(before + m[1] + after)];
  };
  return [...new Set(key.split('/').flatMap(expand))];
}

export const wordCount = (text: string) => normalize(text).split(' ').filter(Boolean).length;

/** One answer against the book's key. The key lists every accepted answer, so an answer that matches one is right however long it is ("the 13th of January" under "ONE WORD AND/OR A NUMBER"); one that does not match is wrong, long or short. */
export function gradeAnswer(given: string | undefined, key: string[], maxWords?: number): IeltsGrade {
  if (!given || !normalize(given)) return 'unanswered';
  return key.flatMap(variants).includes(normalize(given)) ? 'correct' : 'incorrect';
}

/** The question numbers of a passage, each with its word limit when it is answered in words (not with a letter). */
export const questionsOf = (passage: IeltsPassage) =>
  passage.groups.flatMap(g =>
    Array.from({ length: g.to - g.from + 1 }, (_, i) => ({
      number: g.from + i,
      maxWords: (g.kind === 'notes' && !g.options) || g.kind === 'table' ? g.maxWords : undefined,
    })),
  );

/** The pairs of a passage's questions that share a "choose TWO" and so take their answers in either order, with any the test adds. */
const pairsOf = (passage: IeltsPassage, extra: [number, number][]) => [
  ...extra,
  ...passage.groups.flatMap(g => (g.kind === 'choose' ? [[g.from, g.to] as [number, number]] : [])),
];

/** Every question of a passage graded. A pair answered "in either order" (such as 21 and 22: B and D) takes each of its letters once, whichever box it is in. */
export function gradePassage(
  passage: IeltsPassage,
  answers: Record<string, string[]>,
  responses: Record<string, string>,
  eitherOrder: [number, number][] = [],
): Record<number, IeltsGrade> {
  const grades: Record<number, IeltsGrade> = Object.fromEntries(
    questionsOf(passage).map(q => [q.number, gradeAnswer(responses[q.number], answers[q.number], q.maxWords)]),
  );
  for (const [a, b] of pairsOf(passage, eitherOrder)) {
    if (!(a in grades)) continue;
    const keys = [...answers[a], ...answers[b]].map(normalize),
      [ga, gb] = [responses[a], responses[b]].map(r => normalize(r ?? ''));
    grades[a] = !ga ? 'unanswered' : keys.includes(ga) ? 'correct' : 'incorrect';
    grades[b] = !gb ? 'unanswered' : keys.includes(gb) && gb !== ga ? 'correct' : 'incorrect';
  }
  return grades;
}

/** The raw score for a passage: how many of its questions are right. */
export function scorePassage(
  passage: IeltsPassage,
  answers: Record<string, string[]>,
  responses: Record<string, string>,
  eitherOrder: [number, number][] = [],
) {
  const grades = gradePassage(passage, answers, responses, eitherOrder);
  return { grades, correct: Object.values(grades).filter(g => g === 'correct').length, total: Object.keys(grades).length };
}

/** A session's questions graded: one passage, or (`part` 0) the whole test, with each passage's own share. */
export function scoreTest(test: ReadingTest, part: number, responses: Record<string, string>) {
  const passages = part === 0 ? test.passages : test.passages.filter(p => p.number === part);
  const shares = passages.map(p => ({ number: p.number, title: p.title, ...scorePassage(p, test.answers, responses, test.eitherOrder) }));
  return {
    grades: Object.assign({}, ...shares.map(s => s.grades)) as Record<number, IeltsGrade>,
    correct: shares.reduce((n, s) => n + s.correct, 0),
    total: shares.reduce((n, s) => n + s.total, 0),
    shares,
  };
}

/** Which of the book's three score ranges a raw score falls in (0, 1 or 2); -1 when the test has none. */
export const rangeOf = (ranges: [number, number][] | undefined, correct: number) =>
  ranges ? ranges.findIndex(([low, high]) => correct >= low && correct <= high) : -1;
