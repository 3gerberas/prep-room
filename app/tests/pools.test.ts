import { describe, expect, it } from 'vitest';
import { library as full } from '../src/content/library';
import { routeOnly } from './routeOnly';
const combined = routeOnly(full);
const library = {
  ...combined,
  sections: Object.fromEntries(Object.entries(combined.sections).filter(([, s]) => s.sourceId === 'gregmat')),
  questions: Object.fromEntries(Object.entries(combined.questions).filter(([id]) => !id.startsWith('ets-') && !id.startsWith('gmquiz-'))),
  tags: Object.fromEntries(Object.entries(combined.tags).filter(([id]) => !id.startsWith('ets-') && !id.startsWith('gmquiz-'))),
};
import { buildPools } from '../src/engine/pools';
import { realLibrary } from './realLibrary';

const pools = buildPools(library);
const sizes = (subject: 'quant' | 'verbal') => Object.fromEntries(Object.entries(pools[subject]).map(([k, v]) => [k, v.length]));
const positionOf = (id: string) =>
  Object.values(library.sections)
    .flatMap(s => s.positions.map(p => ({ ...p, section: s })))
    .find(p => p.id === id)!;

describe('tags', () => {
  it('cover every question, agree with its subject, and never invent a tier', () => {
    for (const q of Object.values(library.questions)) {
      const tag = library.tags[q.id];
      expect(tag, q.id).toBeTruthy();
      expect(tag.subject).toBe(q.subject);
      expect(tag.tier !== null).toBe(tag.tierBasis === 'route');
      expect(tag.tier === null ? tag.routes.length : tag.routes[0]).toBe(tag.tier === null ? 0 : tag.tier);
    }
    expect(Object.keys(library.tags)).toHaveLength(Object.keys(library.questions).length);
  });
  it.skipIf(!realLibrary)('record a stated level only as a fact: 69 Quant questions, tiers untouched', () => {
    const stated = Object.values(library.tags).filter(t => t.statedLevel !== null);
    expect(stated).toHaveLength(69);
    expect(stated.every(t => t.subject === 'quant' && t.statedLevel! >= 1 && t.statedLevel! <= 5)).toBe(true);
    expect(stated.filter(t => t.tier === null)).toHaveLength(16);
  });
  it.skipIf(!realLibrary)('name Verbal topics from the question shape and Quant topics from a reviewed classification', () => {
    const verbal = Object.values(library.tags).filter(t => t.subject === 'verbal');
    const count = (topic: string | null) => verbal.filter(t => t.topic === topic).length;
    expect([count('reading-comprehension'), count('text-completion'), count('sentence-equivalence'), count(null)]).toEqual([86, 45, 39, 0]); // the six critical-reasoning questions were sorted by review
    const quant = Object.values(library.tags).filter(t => t.subject === 'quant');
    const n = (topic: string) => quant.filter(t => t.topic === topic).length;
    expect([n('arithmetic'), n('algebra'), n('geometry'), n('data-analysis')]).toEqual([50, 43, 34, 44]);
    expect(quant.every(t => t.topicBasis === 'classified' && ['clear', 'borderline'].includes(t.topicConfidence!))).toBe(true);
    expect(quant.filter(t => t.topicConfidence === 'borderline')).toHaveLength(34);
  });
  it.skipIf(!realLibrary)('put every Quant question that comes with a chart or table under Data Analysis', () => {
    const withPassage = Object.values(library.questions).filter(q => q.subject === 'quant' && q.passageIds.length);
    expect(withPassage).toHaveLength(9);
    expect(withPassage.every(q => library.tags[q.id].topic === 'data-analysis')).toBe(true);
  });
});

describe('pools by difficulty', () => {
  it.skipIf(!realLibrary)('hold 45 per tier and 36 unrated first-section questions for each subject', () => {
    expect(sizes('quant')).toEqual({ easy: 45, medium: 45, hard: 45, unrated: 36 });
    expect(sizes('verbal')).toEqual({ easy: 45, medium: 45, hard: 44, unrated: 36 });
  });
  it.skipIf(!realLibrary)('contain every question exactly once', () => {
    const ids = Object.values(pools).flatMap(p => Object.values(p).flat());
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(ids.map(id => positionOf(id).questionId)).size).toBe(Object.keys(library.questions).length);
  });
  it("only take a tier's questions from the matching route", () => {
    for (const subject of ['quant', 'verbal'] as const)
      for (const tier of ['easy', 'medium', 'hard'] as const)
        expect(
          pools[subject][tier].every(id => positionOf(id).section.difficulty === tier && positionOf(id).section.subject === subject),
        ).toBe(true);
    expect(Object.values(pools).every(p => p.unrated.every(id => positionOf(id).section.difficulty === 'shared'))).toBe(true);
  });
  it.skipIf(!realLibrary)('file the shared Test 3 question under Medium and keep its own explanation', () => {
    const medium = positionOf('test-3/verbal-second-medium-15'),
      hard = positionOf('test-3/verbal-second-hard-14');
    expect(medium.questionId).toBe(hard.questionId);
    expect(pools.verbal.medium).toContain(medium.id);
    expect(pools.verbal.hard).not.toContain(hard.id);
    expect(medium.explanationId).not.toBe(hard.explanationId);
    expect(library.tags[medium.questionId].routes).toEqual(['medium', 'hard']);
  });
});
