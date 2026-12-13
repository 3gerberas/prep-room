import payload from 'virtual:gre-library';
import type { Library, Section } from './types';

export function assertLibrary(value: unknown): asserts value is Library {
  const l = value as Library;
  if (
    !l ||
    typeof l.version !== 'string' ||
    !l.sources ||
    !l.tags ||
    !l.keywords ||
    !l.writingPrompts ||
    !l.tests ||
    !l.sections ||
    !l.questions ||
    !l.answers ||
    !l.explanations ||
    !l.passages
  )
    throw new Error('The question library could not be loaded.');
  for (const section of Object.values(l.sections))
    for (const p of section.positions) {
      if (!l.questions[p.questionId] || !l.answers[p.questionId] || !l.explanations[p.explanationId])
        throw new Error('A section contains a missing question, answer, or explanation.');
    }
}
assertLibrary(payload);
export const library: Library = payload;
/** `hideRoute` leaves out the difficulty, for adaptive tests that do not reveal it until the end. */
export const sectionName = (s: Section, hideRoute = false) =>
  `${s.subject === 'quant' ? 'Quantitative' : 'Verbal'} · ${s.kind === 'practice_set' ? (s.group ? 'Quiz Practice' : 'Book Practice') : s.stage === 1 ? 'First Section' : hideRoute ? 'Second Section' : `Second Section · ${s.difficulty[0].toUpperCase() + s.difficulty.slice(1)}`}`;
/** A section named for its place in a test: a book's numbered sections read "Verbal 1"; the rest read as `sectionName`. */
export const stageSectionName = (s: Section, hideRoute = false) =>
  s.kind === 'practice_set' ? `${s.subject === 'quant' ? 'Quantitative' : 'Verbal'} ${s.stage}` : sectionName(s, hideRoute);
