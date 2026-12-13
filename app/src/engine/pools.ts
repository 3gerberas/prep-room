import type { Library, Section } from '../content/types';

export type PoolKey = 'easy' | 'medium' | 'hard' | 'unrated';
export type Pools = Record<'quant' | 'verbal', Record<PoolKey, string[]>>;

/**
 * Position ids grouped by subject and difficulty tier. Positions are kept (not questions) so each one
 * keeps its own explanation. A question placed in two routes counts once, in its tagged tier.
 */
export function buildPools(data: Library, sourceId?: string, keep?: (section: Section) => boolean): Pools {
  const pools: Pools = { quant: { easy: [], medium: [], hard: [], unrated: [] }, verbal: { easy: [], medium: [], hard: [], unrated: [] } };
  for (const section of Object.values(data.sections).filter(s => (!sourceId || s.sourceId === sourceId) && (!keep || keep(s))))
    for (const position of section.positions) {
      const tag = data.tags[position.questionId];
      if (tag?.tierBasis === 'route' && section.difficulty !== tag.tier) continue;
      pools[section.subject][tag?.tier ?? 'unrated'].push(position.id);
    }
  return pools;
}
