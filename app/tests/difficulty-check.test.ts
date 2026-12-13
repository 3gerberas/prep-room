import { describe, expect, it } from 'vitest';
import { IN_ORDER, NOT_ENOUGH, difficultyCheck, questionsOutOfLine, tierSummary } from '../src/engine/difficultyCheck';
import type { Observation } from '../src/engine/progress';

type Basis = 'estimated' | 'route';
const tags: Record<string, { tier: 'easy' | 'medium' | 'hard'; tierBasis: Basis }> = {
  e1: { tier: 'easy', tierBasis: 'estimated' },
  e2: { tier: 'easy', tierBasis: 'route' },
  m1: { tier: 'medium', tierBasis: 'estimated' },
  h1: { tier: 'hard', tierBasis: 'estimated' },
  h2: { tier: 'hard', tierBasis: 'route' },
};
function row(questionId: string, correct: boolean, status: Observation['status'] = correct ? 'correct' : 'incorrect'): Observation {
  return {
    positionId: `p-${Math.random()}`,
    questionId,
    testId: 't',
    subject: 'quant',
    type: 'single_select',
    difficulty: 'easy',
    at: '2026-11-01T00:00:00.000Z',
    sourceId: 's',
    kind: 'practice',
    marked: false,
    status,
    correct,
  };
}
function many(id: string, right: number, wrong: number) {
  return [...Array(right)].map(() => row(id, true)).concat([...Array(wrong)].map(() => row(id, false)));
}
const check = (e: [number, number], m: [number, number], h: [number, number]) =>
  difficultyCheck(tierSummary([...many('e2', ...e), ...many('m1', ...m), ...many('h2', ...h)], tags));

describe('tier summary', () => {
  it('splits estimated from source-rated and ignores unanswered questions', () => {
    const rows = [...many('e1', 3, 1), ...many('e2', 5, 0), row('e2', false, 'unanswered'), ...many('h1', 1, 1)];
    const [easy, medium, hard] = tierSummary(rows, tags);
    expect(easy.all).toEqual({ correct: 8, answered: 9, percent: 89 });
    expect(easy.estimated).toEqual({ correct: 3, answered: 4, percent: 75 });
    expect(easy.rated).toEqual({ correct: 5, answered: 5, percent: 100 });
    expect(medium.all.percent).toBeNull();
    expect(hard.estimated.answered).toBe(2);
    expect(hard.rated.answered).toBe(0);
  });
  it('skips questions without a tier', () => {
    expect(tierSummary([row('nope', true)], tags).every(t => t.all.answered === 0)).toBe(true);
  });
});
describe('difficulty check line', () => {
  it('asks for more answers when any level has fewer than 20', () => {
    expect(check([30, 0], [30, 0], [19, 0])).toBe(NOT_ENOUGH);
  });
  it('accepts accuracy that falls from Easy to Hard', () => {
    expect(check([18, 2], [15, 5], [10, 10])).toBe(IN_ORDER);
  });
  it('names the pair that is out of order', () => {
    expect(check([18, 2], [12, 8], [15, 5])).toBe(
      'Your Hard accuracy (75%) is higher than Medium (60%): some Medium or Hard estimates may be off.',
    );
    expect(check([12, 8], [15, 5], [10, 10])).toBe(
      'Your Medium accuracy (75%) is higher than Easy (60%): some Easy or Medium estimates may be off.',
    );
  });
  it('allows a 3 point tolerance', () => {
    expect(check([75, 25], [75, 25], [78, 22])).toBe(IN_ORDER);
    expect(check([75, 25], [75, 25], [79, 21])).toContain('Hard accuracy (79%)');
  });
});
describe('questions out of line', () => {
  it('flags estimated easy questions missed half the time and hard ones always right', () => {
    const rows = [...many('e1', 1, 1), ...many('h1', 2, 0), ...many('m1', 0, 3)];
    expect(questionsOutOfLine(rows, { tags }).sort()).toEqual(['e1', 'h1']);
  });
  it('needs two tries, an estimated tier and ignores unanswered tries', () => {
    const rows = [row('e1', false), row('e1', false, 'unanswered'), ...many('e2', 0, 3), ...many('h2', 3, 0), ...many('h1', 1, 1)];
    expect(questionsOutOfLine(rows, { tags })).toEqual([]);
  });
});
