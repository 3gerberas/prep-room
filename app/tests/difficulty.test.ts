import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { assembleLibrary, COLLECTIONS, type Collection, type SourceDefinition } from '../src/content/assemble';
import { buildPools } from '../src/engine/pools';
import { contentFile, realLibrary } from './realLibrary';

const root = resolve(import.meta.dirname, '../..');
const tags = Object.values(library.tags);
const count = (basis: string) => tags.filter(t => t.tierBasis === basis).length;

describe('difficulty of every question', () => {
  it.skipIf(!realLibrary)('has a tier for every question, and says where each one comes from', () => {
    expect(
      tags.every(t =>
        t.questionId.startsWith('gmquiz-') ? t.tier === null && t.tierBasis === 'unrated' : t.tier !== null && t.tierBasis !== 'unrated',
      ),
    ).toBe(true);
    expect([count('published'), count('stated'), count('estimated')]).toEqual([75, 16, 481]);
    expect(count('route') + count('unrated') + 75 + 16 + 481).toBe(Object.keys(library.questions).length);
    for (const t of tags) expect(t.tierConfidence !== undefined).toBe(t.tierBasis === 'estimated');
  });
  it("takes published tiers from the book's own Easy, Medium and Hard set labels", () => {
    for (const t of tags.filter(x => x.tierBasis === 'published')) {
      const set = t.questionId.match(/-(\d)\//)![1];
      expect(t.tier).toBe({ 1: 'easy', 2: 'medium', 3: 'hard' }[set as '1']);
    }
  });
  it('maps a stated GregMat level to a tier only where no route says otherwise', () => {
    for (const t of tags.filter(x => x.tierBasis === 'stated'))
      expect(t.tier).toBe(t.statedLevel! <= 2 ? 'easy' : t.statedLevel === 3 ? 'medium' : 'hard');
    for (const t of tags.filter(x => x.tierBasis === 'route')) expect(t.routes[0]).toBe(t.tier);
  });
  it.skipIf(!realLibrary)('puts every question in exactly one tier pool, including book questions that sit in shared sets', () => {
    const pools = buildPools(library),
      ids = Object.values(pools).flatMap(p => Object.values(p).flat());
    expect(pools.quant.unrated).toHaveLength(343);
    expect(pools.verbal.unrated).toHaveLength(1613);
    expect(new Set(ids).size).toBe(ids.length);
    const book = buildPools(library, 'ets-verbal');
    expect(Object.values(book.verbal).flat()).toHaveLength(150);
    expect(book.verbal.easy.length).toBeGreaterThan(0);
    expect(book.verbal.hard.length).toBeGreaterThan(0);
  });
  it.skipIf(!realLibrary)('refuses a rating for a question a route already places, or for a question that does not exist', () => {
    const definitions = Object.values(JSON.parse(readFileSync(contentFile('meta/sources.json'), 'utf8')).items) as SourceDefinition[];
    const sources = definitions.map(definition => ({
      definition,
      files: Object.fromEntries(COLLECTIONS.map(n => [n, readFileSync(resolve(root, definition.dataRoot, n + '.json'), 'utf8')])) as Record<
        Collection,
        string
      >,
    }));
    const tagsFile = readFileSync(contentFile('meta/tags.json'), 'utf8');
    const routed = Object.values(library.tags).find(t => t.tierBasis === 'route')!.questionId;
    const rate = (id: string) =>
      JSON.stringify({ items: { [id]: { questionId: id, tier: 'easy', basis: 'estimated', confidence: 'clear', reason: 'x' } } });
    expect(() => assembleLibrary(sources, { tags: tagsFile, difficulty: rate(routed) })).toThrow(/does not fit/);
    expect(() => assembleLibrary(sources, { tags: tagsFile, difficulty: rate('nope') })).toThrow(/does not fit/);
  });
});
