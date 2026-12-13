import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { assembleLibrary, COLLECTIONS, type Collection, type SourceDefinition } from '../src/content/assemble';
import { buildPools } from '../src/engine/pools';
import { topicCounts } from '../src/engine/sets';
import { TOPIC_LABEL, TOPICS } from '../src/content/labels';
import { contentFile, realLibrary } from './realLibrary';

const root = resolve(import.meta.dirname, '../..');
const topicOfGroup = (group: string) => [
  ...new Set(
    Object.values(library.sections)
      .filter(s => s.group === group)
      .flatMap(s => s.positions.map(p => library.tags[p.questionId].topic)),
  ),
];

describe('topics of GregMat quiz questions', () => {
  it.skipIf(!realLibrary)('come from the quiz group, refined by review, and every Quant Flashcard has a topic', () => {
    expect(topicOfGroup('Sentence Equivalence').sort()).toEqual(['sentence-equivalence', 'vocabulary']);
    expect(topicOfGroup('Vocab Progress')).toEqual(['vocabulary']);
    expect(topicOfGroup('TOEFL Vocab')).toEqual(['vocabulary']);
    expect(topicOfGroup('Quant Flashcards').sort()).toEqual(['algebra', 'arithmetic', 'data-analysis', 'geometry']);
    const flash = Object.values(library.tags).filter(t => t.questionId.startsWith('gmquiz-gre-quant-flashcards'));
    expect(flash.every(t => ((t.topicBasis === 'estimated' && t.topicConfidence) || t.topicBasis === 'decided') && t.topicReason)).toBe(
      true,
    );
    expect(flash.every(t => t.tier === null)).toBe(true);
  });
  it.skipIf(!realLibrary)('count 93 Sentence Equivalence quiz questions and 1,520 Vocabulary ones, and change no other tag field', () => {
    const quiz = Object.values(library.tags).filter(t => t.questionId.startsWith('gmquiz-') && t.subject === 'verbal');
    expect(quiz.filter(t => t.topic === 'sentence-equivalence')).toHaveLength(93);
    expect(quiz.filter(t => t.topic === 'vocabulary')).toHaveLength(1520);
    expect(quiz.filter(t => t.topicBasis === 'quiz-group')).toHaveLength(1322);
    const plain = JSON.parse(readFileSync(contentFile('meta/tags.json'), 'utf8')).items;
    const base = (t: any) => {
      const { topic, topicBasis, topicConfidence, topicReason, ...rest } = t;
      const { topic: a, topicBasis: b, topicConfidence: c, topicReason: d, ...same } = plain[t.questionId];
      return [rest, same];
    };
    for (const t of quiz) {
      const [x, y] = base(t);
      expect(x).toEqual(y);
    }
  });
  it.skipIf(!realLibrary)('fill the Unrated Verbal topic list, and name Vocabulary as a Verbal topic', () => {
    const counts = topicCounts(library, buildPools(library), 'verbal', 'unrated');
    expect(counts.byTopic.vocabulary).toBe(1520);
    expect(counts.byTopic['sentence-equivalence']).toBe(93);
    expect(counts.byTopic['reading-comprehension'] ?? 0).toBe(0);
    expect(TOPICS.verbal).toContain('vocabulary');
    expect(TOPIC_LABEL.vocabulary).toBe('Vocabulary');
    expect(Object.keys(topicCounts(library, buildPools(library, 'gregmat-quizzes'), 'verbal', 'unrated').byTopic).sort()).toEqual([
      'sentence-equivalence',
      'vocabulary',
    ]);
  });
  it('refuses a topic for a question that already has one or does not exist', () => {
    const definitions = Object.values(JSON.parse(readFileSync(contentFile('meta/sources.json'), 'utf8')).items) as SourceDefinition[];
    const sources = definitions.map(definition => ({
      definition,
      files: Object.fromEntries(COLLECTIONS.map(n => [n, readFileSync(resolve(root, definition.dataRoot, n + '.json'), 'utf8')])) as Record<
        Collection,
        string
      >,
    }));
    const tags = readFileSync(contentFile('meta/tags.json'), 'utf8');
    const give = (id: string) => JSON.stringify({ items: { [id]: { questionId: id, topic: 'vocabulary', topicBasis: 'quiz-group' } } });
    const classified = Object.values(library.tags).find(t => t.topicBasis === 'shape')!.questionId;
    expect(() => assembleLibrary(sources, { tags, topics: give(classified) })).toThrow(/does not fit/);
    expect(() => assembleLibrary(sources, { tags, topics: give('nope') })).toThrow(/does not fit/);
  });
});
