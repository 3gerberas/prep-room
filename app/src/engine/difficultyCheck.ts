import type { Tag, Tier } from '../content/types';
import type { Observation } from './progress';

export const TIERS: Tier[] = ['easy', 'medium', 'hard'];
const NAME: Record<Tier, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const MIN_PER_TIER = 20,
  TOLERANCE = 3;
export interface Tally {
  correct: number;
  answered: number;
  percent: number | null;
}
export interface TierRow {
  tier: Tier;
  all: Tally;
  estimated: Tally;
  rated: Tally;
}
type Tags = Record<string, Pick<Tag, 'tier' | 'tierBasis'>>;

function tally(rows: Observation[]): Tally {
  const answered = rows.filter(r => r.status !== 'unanswered'),
    correct = answered.filter(r => r.correct).length;
  return { correct, answered: answered.length, percent: answered.length ? Math.round((correct / answered.length) * 100) : null };
}
/** Correct / answered per question tier, split by whether the tier is an estimate or comes from the source. */
export function tierSummary(rows: Observation[], tags: Tags): TierRow[] {
  return TIERS.map(tier => {
    const mine = rows.filter(r => tags[r.questionId]?.tier === tier);
    const estimated = mine.filter(r => tags[r.questionId].tierBasis === 'estimated');
    return { tier, all: tally(mine), estimated: tally(estimated), rated: tally(mine.filter(r => !estimated.includes(r))) };
  });
}
export const NOT_ENOUGH = `Not enough answers yet to check difficulty (needs about ${MIN_PER_TIER} per level).`;
export const IN_ORDER = 'Your accuracy falls from Easy to Hard as expected.';
export const CHECK_NOTE = 'This compares raw counts of your own answers. It is not an official rating.';

/** One plain sentence on whether the user's accuracy falls as the tiers get harder. */
export function difficultyCheck(rows: TierRow[]): string {
  if (rows.some(r => r.all.answered < MIN_PER_TIER)) return NOT_ENOUGH;
  const pct = (t: Tier) => rows.find(r => r.tier === t)!.all.percent!;
  for (const [easier, harder] of [
    ['easy', 'medium'],
    ['medium', 'hard'],
    ['easy', 'hard'],
  ] as const)
    if (pct(harder) > pct(easier) + TOLERANCE)
      return `Your ${NAME[harder]} accuracy (${pct(harder)}%) is higher than ${NAME[easier]} (${pct(easier)}%): some ${NAME[easier]} or ${NAME[harder]} estimates may be off.`;
  return IN_ORDER;
}
/** Estimated-tier questions answered at least twice whose results disagree strongly with their tier. */
export function questionsOutOfLine(rows: Observation[], library: { tags: Tags }): string[] {
  const byQuestion = new Map<string, Observation[]>();
  for (const r of rows) if (r.status !== 'unanswered') byQuestion.set(r.questionId, [...(byQuestion.get(r.questionId) ?? []), r]);
  return [...byQuestion]
    .filter(([id, list]) => {
      const tag = library.tags[id],
        correct = list.filter(r => r.correct).length;
      if (tag?.tierBasis !== 'estimated' || list.length < 2) return false;
      return (tag.tier === 'easy' && correct / list.length <= 0.5) || (tag.tier === 'hard' && correct === list.length);
    })
    .map(([id]) => id);
}
