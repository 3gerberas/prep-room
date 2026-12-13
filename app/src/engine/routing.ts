import type { Library, Section } from '../content/types';

export type Difficulty = 'easy' | 'medium' | 'hard';

/** This app's own practice rule, not ETS's or GregMat's (their cutoffs are not published). Fractions of first-section questions correct. */
export const ROUTING_RULE = { medium: [1, 2], hard: [3, 4] } as const;
export const ROUTING_NOTE =
  "Second sections are chosen by this app's own practice rule (under 50% correct is easier, 75% or more is harder). The real GRE's cutoffs are not published, so treat this as practice, not a prediction.";

const atLeast = (correct: number, total: number, [n, d]: readonly [number, number]) => correct * d >= total * n;

export function routeFor(correct: number, total: number): Difficulty {
  if (!Number.isInteger(correct) || !Number.isInteger(total) || total <= 0 || correct < 0 || correct > total)
    throw Error('Invalid first-section score.');
  return atLeast(correct, total, ROUTING_RULE.hard) ? 'hard' : atLeast(correct, total, ROUTING_RULE.medium) ? 'medium' : 'easy';
}

/** The second section of the same test and subject that a first-section score leads to. */
export function secondSectionFor(first: Section, correct: number, total: number, data: Library): Section | undefined {
  if (first.stage !== 1 || !first.testId || first.kind === 'practice_set') return undefined;
  const route = routeFor(correct, total);
  return Object.values(data.sections).find(
    s => s.testId === first.testId && s.subject === first.subject && s.stage === 2 && s.difficulty === route,
  );
}
