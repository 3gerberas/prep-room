import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { buildPools } from '../src/engine/pools';
import { candidates, newCount, pickSet, previewNewCount, type SetRequest } from '../src/engine/sets';
import { realLibrary } from './realLibrary';

const pools = buildPools(library);
const questionOf = new Map(Object.values(library.sections).flatMap(s => s.positions.map(p => [p.id, p.questionId] as const)));
const random = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

describe('new-question previews', () => {
  it.skipIf(!realLibrary)('respects ramp quotas when one difficulty has all been seen', () => {
    const seen = new Set(pools.quant.medium.map(id => questionOf.get(id)!));
    const req: SetRequest = { subject: 'quant', tier: 'mixed', topic: null, count: 10, preferNew: true };
    expect(previewNewCount(library, pools, req, seen)).toBe(6);
    for (let seed = 1; seed <= 20; seed++) expect(newCount(library, pickSet(library, pools, req, seen, random(seed)), seen)).toBe(6);
  });
  it('matches actual draws across subjects, topics, sparse tiers, counts and history patterns', () => {
    for (const subject of ['quant', 'verbal'] as const) {
      const topics = [
        null,
        ...new Set(
          Object.values(library.tags)
            .filter(t => t.subject === subject)
            .map(t => t.topic)
            .filter((t): t is string => !!t),
        ),
      ];
      for (const tier of ['easy', 'medium', 'hard', 'mixed', 'unrated'] as const)
        for (const topic of topics) {
          const req: SetRequest = { subject, tier, topic, count: 10, preferNew: true };
          const pool = candidates(library, pools, req);
          for (const count of [1, 5, 10, 100, 999])
            for (const stride of [1, 2, 3]) {
              const seen = new Set(pool.filter((_, i) => i % stride === 0).map(c => c.questionId));
              const request = { ...req, count },
                predicted = previewNewCount(library, pools, request, seen);
              for (const seed of [1, 15, 222])
                expect(newCount(library, pickSet(library, pools, request, seen, random(seed)), seen)).toBe(predicted);
            }
        }
    }
  });
  it('does not promise a count when unseen-first preference is off', () => {
    expect(
      previewNewCount(library, pools, { subject: 'quant', tier: 'mixed', topic: null, count: 10, preferNew: false }, new Set()),
    ).toBeNull();
  });
});
