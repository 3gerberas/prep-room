import type { Library, Tier } from '../content/types';
import type { Pools, PoolKey } from './pools';
import { positionMap, type Observation } from './progress';

export type Subject = 'quant' | 'verbal';
/** Easy, Medium, Hard, Unrated, or a ramp that draws from all three rated tiers. */
export type TierChoice = PoolKey | 'mixed';
export const RAMP: Tier[] = ['easy', 'medium', 'hard'];
/** The most questions one practice set or retry holds. */
export const MAX_SET = 100;

export interface SetRequest {
  subject: Subject;
  tier: TierChoice;
  topic: string | null;
  count: number;
  preferNew: boolean;
}
export type SetFilter = Pick<SetRequest, 'subject' | 'tier' | 'topic'>;
export interface Candidate {
  id: string;
  tier: PoolKey;
  questionId: string;
}

/** Minutes per question at test pace, from ETS section lengths: 21 min for 12 and 26 for 15 Quant, 18 for 12 and 23 for 15 Verbal. */
export const PACE: Record<Subject, number> = { quant: 1.75, verbal: 1.5 };
export const paceMinutes = (subject: Subject, count: number, multiplier = 1) => Math.max(1, Math.round(count * PACE[subject] * multiplier));

const questionOf = new WeakMap<Library, Map<string, string>>();
function questionIdOf(data: Library, positionId: string): string {
  if (!questionOf.has(data)) questionOf.set(data, new Map([...positionMap(data)].map(([id, ref]) => [id, ref.position.questionId])));
  return questionOf.get(data)!.get(positionId)!;
}

/** Every position that fits the tier and topic, in pool order. */
export function candidates(data: Library, pools: Pools, f: SetFilter): Candidate[] {
  const tiers: PoolKey[] = f.tier === 'mixed' ? RAMP : [f.tier];
  return tiers
    .flatMap(tier => pools[f.subject][tier].map(id => ({ id, tier, questionId: questionIdOf(data, id) })))
    .filter(c => f.topic === null || data.tags[c.questionId]?.topic === f.topic);
}

/** How many questions each topic would offer under the current tier, plus the total. */
export function topicCounts(
  data: Library,
  pools: Pools,
  subject: Subject,
  tier: TierChoice,
): { total: number; byTopic: Record<string, number> } {
  const all = candidates(data, pools, { subject, tier, topic: null }),
    byTopic: Record<string, number> = {};
  for (const c of all) {
    const t = data.tags[c.questionId]?.topic;
    if (t) byTopic[t] = (byTopic[t] ?? 0) + 1;
  }
  return { total: all.length, byTopic };
}

/** Questions the user has actually answered in a finished session. */
export const seenQuestions = (rows: Observation[]) => new Set(rows.filter(r => r.status !== 'unanswered').map(r => r.questionId));

/** A copy of the list in random order. */
export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
/** Unseen first when asked, each group in random order. */
const order = (list: Candidate[], seen: Set<string>, preferNew: boolean, rng: () => number) =>
  preferNew
    ? [
        ...shuffle(
          list.filter(c => !seen.has(c.questionId)),
          rng,
        ),
        ...shuffle(
          list.filter(c => seen.has(c.questionId)),
          rng,
        ),
      ]
    : shuffle(list, rng);

/** How many of `count` each ramp tier gets: equal thirds, with any remainder going to Medium, then Easy. */
export function rampShares(count: number): Record<Tier, number> {
  const base = Math.floor(count / 3),
    extra = count - base * 3;
  return { easy: base + (extra === 2 ? 1 : 0), medium: base + (extra >= 1 ? 1 : 0), hard: base };
}

/** The positions for a new set. A single tier comes out in random order; a ramp comes out Easy, then Medium, then Hard. */
export function pickSet(data: Library, pools: Pools, req: SetRequest, seen: Set<string>, rng: () => number = Math.random): string[] {
  const pool = candidates(data, pools, req),
    count = Math.min(Math.max(0, Math.floor(req.count)), pool.length, MAX_SET);
  if (req.tier !== 'mixed')
    return order(pool, seen, req.preferNew, rng)
      .slice(0, count)
      .map(c => c.id);
  const shares = rampShares(count),
    chosen: Candidate[] = [];
  for (const tier of RAMP)
    chosen.push(
      ...order(
        pool.filter(c => c.tier === tier),
        seen,
        req.preferNew,
        rng,
      ).slice(0, shares[tier]),
    );
  if (chosen.length < count) {
    const taken = new Set(chosen.map(c => c.id));
    chosen.push(
      ...order(
        pool.filter(c => !taken.has(c.id)),
        seen,
        req.preferNew,
        rng,
      ).slice(0, count - chosen.length),
    );
  }
  return chosen.sort((a, b) => RAMP.indexOf(a.tier as Tier) - RAMP.indexOf(b.tier as Tier)).map(c => c.id);
}

/** How many of a would-be set the user has not answered before. */
export const newCount = (data: Library, ids: string[], seen: Set<string>) => ids.filter(id => !seen.has(questionIdOf(data, id))).length;

/** Use the picker's quotas and top-ups for the preview too. With unseen-first ordering, shuffling
 * changes which questions are picked, but not how many are new. A fixed order avoids randomness during rendering. */
export function previewNewCount(data: Library, pools: Pools, req: SetRequest, seen: Set<string>): number | null {
  return req.preferNew
    ? newCount(
        data,
        pickSet(data, pools, req, seen, () => 0),
        seen,
      )
    : null;
}

export interface PoolStat {
  total: number;
  seen: number;
  responses: number;
  correct: number;
}
/** Per subject and tier: pool size, distinct questions answered, and accuracy over finished sessions. */
export function poolStats(
  data: Library,
  pools: Pools,
  rows: Observation[],
  topic: string | null = null,
): Record<Subject, Record<PoolKey, PoolStat>> {
  const empty = (): Record<PoolKey, PoolStat> => ({
    easy: { total: 0, seen: 0, responses: 0, correct: 0 },
    medium: { total: 0, seen: 0, responses: 0, correct: 0 },
    hard: { total: 0, seen: 0, responses: 0, correct: 0 },
    unrated: { total: 0, seen: 0, responses: 0, correct: 0 },
  });
  const stats = { quant: empty(), verbal: empty() },
    seenIds = new Map<string, Set<string>>();
  const included = new Set(
    Object.values(pools)
      .flatMap(p => Object.values(p).flat())
      .map(id => questionIdOf(data, id)),
  );
  for (const subject of ['quant', 'verbal'] as const)
    for (const tier of Object.keys(stats[subject]) as PoolKey[])
      stats[subject][tier].total = pools[subject][tier].filter(
        id => topic === null || data.tags[questionIdOf(data, id)]?.topic === topic,
      ).length;
  for (const r of rows) {
    const tag = data.tags[r.questionId];
    if (!tag || !included.has(r.questionId) || (topic !== null && tag.topic !== topic)) continue;
    const stat = stats[tag.subject][tag.tier ?? 'unrated'],
      key = `${tag.subject}:${tag.tier ?? 'unrated'}`;
    stat.responses++;
    stat.correct += Number(r.correct);
    if (r.status !== 'unanswered') {
      if (!seenIds.has(key)) seenIds.set(key, new Set());
      seenIds.get(key)!.add(r.questionId);
    }
  }
  for (const [key, ids] of seenIds) {
    const [subject, tier] = key.split(':') as [Subject, PoolKey];
    stats[subject][tier].seen = ids.size;
  }
  return stats;
}
