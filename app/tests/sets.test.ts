import { describe, expect, it } from 'vitest';
import { library as full } from '../src/content/library';
import { routeOnly } from './routeOnly';
const library = routeOnly(full);
import { buildPools } from '../src/engine/pools';
import type { Observation } from '../src/engine/progress';
import {
  candidates,
  newCount,
  paceMinutes,
  pickSet,
  poolStats,
  rampShares,
  seenQuestions,
  topicCounts,
  type SetRequest,
} from '../src/engine/sets';
import { realLibrary } from './realLibrary';

const pools = buildPools(library, 'gregmat');
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const request = (over: Partial<SetRequest> = {}): SetRequest => ({
  subject: 'quant',
  tier: 'easy',
  topic: null,
  count: 10,
  preferNew: true,
  ...over,
});
const questionOf = (id: string) =>
  Object.values(library.sections)
    .flatMap(s => s.positions)
    .find(p => p.id === id)!.questionId;
const tierOf = (id: string) => library.tags[questionOf(id)].tier;
const obs = (positionId: string, over: Partial<Observation> = {}): Observation => ({
  positionId,
  questionId: questionOf(positionId),
  testId: 't',
  subject: 'quant',
  type: 'single_select',
  difficulty: 'easy',
  at: '2026-01-01T00:00:00.000Z',
  sourceId: 's',
  kind: 'practice',
  marked: false,
  status: 'correct',
  correct: true,
  ...over,
});

describe('pace', () => {
  it('reproduces the real ETS section lengths', () => {
    expect([paceMinutes('quant', 12), paceMinutes('quant', 15), paceMinutes('verbal', 12), paceMinutes('verbal', 15)]).toEqual([
      21, 26, 18, 23,
    ]);
  });
  it('scales with the number of questions and with relaxed pace', () => {
    expect([10, 20, 30].map(n => paceMinutes('quant', n))).toEqual([18, 35, 53]);
    expect([10, 20, 30].map(n => paceMinutes('verbal', n))).toEqual([15, 30, 45]);
    expect(paceMinutes('quant', 20, 1.5)).toBe(53);
    expect(paceMinutes('verbal', 20, 2)).toBe(60);
    expect(paceMinutes('verbal', 1, 1)).toBeGreaterThanOrEqual(1);
  });
});

describe('what a request can draw from', () => {
  it.skipIf(!realLibrary)('uses the whole tier, the three rated tiers for a ramp, and the unrated group on its own', () => {
    expect(candidates(library, pools, { subject: 'quant', tier: 'easy', topic: null })).toHaveLength(45);
    expect(candidates(library, pools, { subject: 'quant', tier: 'mixed', topic: null })).toHaveLength(135);
    expect(candidates(library, pools, { subject: 'verbal', tier: 'mixed', topic: null })).toHaveLength(134);
    expect(candidates(library, pools, { subject: 'verbal', tier: 'unrated', topic: null })).toHaveLength(36);
  });
  it.skipIf(!realLibrary)('narrows by topic', () => {
    const algebra = candidates(library, pools, { subject: 'quant', tier: 'mixed', topic: 'algebra' });
    expect(algebra.length).toBeGreaterThan(0);
    expect(algebra.every(c => library.tags[c.questionId].topic === 'algebra')).toBe(true);
  });
  it.skipIf(!realLibrary)('counts each topic and adds up to the tier total', () => {
    const { total, byTopic } = topicCounts(library, pools, 'quant', 'mixed');
    expect(total).toBe(135);
    expect(Object.values(byTopic).reduce((a, b) => a + b, 0)).toBe(135);
    expect(Object.keys(byTopic).sort()).toEqual(['algebra', 'arithmetic', 'data-analysis', 'geometry']);
    const verbal = topicCounts(library, pools, 'verbal', 'unrated');
    expect(Object.values(verbal.byTopic).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(verbal.total);
  });
});

describe('picking a set', () => {
  it.skipIf(!realLibrary)('returns the requested number of distinct positions from one tier, in a mixed order of question types', () => {
    const ids = pickSet(library, pools, request({ count: 20 }), new Set(), rng(1));
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
    expect(ids.every(id => tierOf(id) === 'easy')).toBe(true);
  });
  it.skipIf(!realLibrary)('never returns more than exist, or a negative number', () => {
    expect(pickSet(library, pools, request({ count: 500 }), new Set(), rng(2))).toHaveLength(45);
    expect(pickSet(library, pools, request({ count: -3 }), new Set(), rng(2))).toHaveLength(0);
  });
  it.skipIf(!realLibrary)('is repeatable for one seed and different for another', () => {
    const a = pickSet(library, pools, request(), new Set(), rng(7)),
      b = pickSet(library, pools, request(), new Set(), rng(7)),
      c = pickSet(library, pools, request(), new Set(), rng(8));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
  it.skipIf(!realLibrary)('fills with unseen questions first, then repeats only when it must', () => {
    const easy = pools.quant.easy,
      seen = new Set(easy.slice(0, 40).map(questionOf));
    const few = pickSet(library, pools, request({ count: 5 }), seen, rng(3));
    expect(newCount(library, few, seen)).toBe(5);
    const many = pickSet(library, pools, request({ count: 8 }), seen, rng(3));
    expect(newCount(library, many, seen)).toBe(5); // only 5 unseen exist
    expect(many).toHaveLength(8);
    const ignore = pickSet(library, pools, request({ count: 5, preferNew: false }), seen, rng(3));
    expect(ignore).toHaveLength(5);
  });
  it.skipIf(!realLibrary)('follows a topic', () => {
    const ids = pickSet(library, pools, request({ tier: 'mixed', topic: 'geometry', count: 9 }), new Set(), rng(4));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every(id => library.tags[questionOf(id)].topic === 'geometry')).toBe(true);
  });
});

describe('a ramp', () => {
  it('splits the count into thirds, extra going to Medium then Easy', () => {
    expect(rampShares(9)).toEqual({ easy: 3, medium: 3, hard: 3 });
    expect(rampShares(10)).toEqual({ easy: 3, medium: 4, hard: 3 });
    expect(rampShares(11)).toEqual({ easy: 4, medium: 4, hard: 3 });
    for (const n of [1, 2, 5, 20, 30, 135]) expect(Object.values(rampShares(n)).reduce((a, b) => a + b, 0)).toBe(n);
  });
  it.skipIf(!realLibrary)('comes out Easy, then Medium, then Hard', () => {
    const ids = pickSet(library, pools, request({ tier: 'mixed', count: 20 }), new Set(), rng(5));
    const tiers = ids.map(tierOf),
      rank = { easy: 0, medium: 1, hard: 2 } as const;
    expect(ids).toHaveLength(20);
    expect(tiers.every((t, i) => i === 0 || rank[t!] >= rank[tiers[i - 1]!])).toBe(true);
    expect(tiers.filter(t => t === 'easy')).toHaveLength(7);
    expect(tiers.filter(t => t === 'hard')).toHaveLength(6);
  });
  it('tops up from the other tiers when a topic is thin in one', () => {
    const thin = candidates(library, pools, { subject: 'verbal', tier: 'mixed', topic: 'sentence-equivalence' });
    const ids = pickSet(
      library,
      pools,
      request({ subject: 'verbal', tier: 'mixed', topic: 'sentence-equivalence', count: thin.length }),
      new Set(),
      rng(6),
    );
    expect(ids).toHaveLength(thin.length);
  });
});

describe('stats and seen questions', () => {
  it.skipIf(!realLibrary)('count only answered questions as seen, and unanswered ones as wrong', () => {
    const [a, b, c] = pools.quant.easy;
    const rows = [obs(a), obs(b, { correct: false, status: 'incorrect' }), obs(c, { correct: false, status: 'unanswered' })];
    expect(seenQuestions(rows).size).toBe(2);
    const easy = poolStats(library, pools, rows).quant.easy;
    expect(easy).toMatchObject({ total: 45, seen: 2, responses: 3, correct: 1 });
    expect(poolStats(library, pools, rows).quant.hard.seen).toBe(0);
  });
});

describe('stats for one topic', () => {
  it.skipIf(!realLibrary)("count only that topic's questions and answers", () => {
    const algebra = candidates(library, pools, { subject: 'quant', tier: 'easy', topic: 'algebra' }),
      other = candidates(library, pools, { subject: 'quant', tier: 'easy', topic: 'geometry' });
    const rows = [obs(algebra[0].id), obs(other[0].id)];
    const stat = poolStats(library, pools, rows, 'algebra').quant.easy;
    expect(stat).toMatchObject({ total: algebra.length, seen: 1, responses: 1, correct: 1 });
    expect(poolStats(library, pools, rows).quant.easy.seen).toBe(2);
  });
});
