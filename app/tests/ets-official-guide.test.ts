import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { grade } from '../src/engine/grading';
import { sectionLabel } from '../src/content/sectionLabel';
import type { Question, AnswerKey, Response } from '../src/content/types';
import { realLibrary } from './realLibrary';

const sections = Object.values(library.sections).filter(s => s.sourceId === 'ets-official-guide');
const positions = sections.flatMap(s => s.positions);

function keyed(q: Question, key: AnswerKey): Response {
  if (q.type === 'numeric_entry')
    return {
      kind: 'numeric',
      values: q.entryFormat === 'fraction' ? [key.rational!.numerator, key.rational!.denominator] : [key.rational!.numerator],
    };
  if (q.type === 'multi_blank') return { kind: 'blanks', values: { ...key.selections! } };
  return { kind: 'choices', selected: [...key.choiceIds!] };
}

describe('ETS Official Guide Practice Test 1 as a practice source', () => {
  it.skipIf(!realLibrary)(
    'offers four practice sets of 25 questions, labelled without the source prefix, and one fixed full test kept outside the data files',
    () => {
      expect(sections.map(s => [s.kind, s.subject, s.positions.length, s.durationSeconds, s.testId])).toEqual([
        ['practice_set', 'verbal', 25, null, undefined],
        ['practice_set', 'verbal', 25, null, undefined],
        ['practice_set', 'quant', 25, null, undefined],
        ['practice_set', 'quant', 25, null, undefined],
      ]);
      expect(sections.map(s => sectionLabel(s.title, library.sources['ets-official-guide'].label, s.id))).toEqual([
        'Practice Test 1 · Verbal 1',
        'Practice Test 1 · Verbal 2',
        'Practice Test 1 · Quantitative 1',
        'Practice Test 1 · Quantitative 2',
      ]);
      expect(
        Object.values(library.tests)
          .filter(t => t.sourceId === 'ets-official-guide')
          .map(t => [t.id, t.format]),
      ).toEqual([['ets-official-guide/test-1', 'fixed']]);
      expect(
        Object.values(library.tests)
          .filter(t => t.sourceId === 'gregmat')
          .every(t => t.format !== 'fixed'),
      ).toBe(true);
    },
  );
  it.skipIf(!realLibrary)('accepts every keyed answer through the app grading and rejects a changed one', () => {
    expect(positions).toHaveLength(100);
    for (const p of positions) {
      const q = library.questions[p.questionId],
        key = library.answers[q.id];
      expect(grade(q, key, keyed(q, key)).status, q.id).toBe('correct');
      if (q.type === 'single_select' || q.type === 'quantitative_comparison') {
        const other = q.choices.find(c => c.id !== key.choiceIds![0])!.id;
        expect(grade(q, key, { kind: 'choices', selected: [other] }).status).toBe('incorrect');
      }
      if (q.type === 'multiple_select' && key.choiceIds!.length > 1)
        expect(grade(q, key, { kind: 'choices', selected: [key.choiceIds![0]] }).status).toBe('incorrect');
    }
  });
  it('rates every question from the published P+ and says the rating is an estimate', () => {
    for (const p of positions) {
      const tag = library.tags[p.questionId];
      expect(tag.tierBasis).toBe('estimated');
      expect(tag.tier).not.toBeNull();
      expect(tag.tierReason).toMatch(/^P\+ \d+: published share/);
    }
    for (const subject of ['verbal', 'quant'] as const) {
      const ranked = positions
        .filter(p => library.questions[p.questionId].subject === subject)
        .map(p => ({
          pPlus: (library.answers[p.questionId] as AnswerKey & { provenance: { publishedPPlus: number } }).provenance.publishedPPlus,
          tier: library.tags[p.questionId].tier,
        }));
      const range = (tier: string) => {
        const v = ranked.filter(r => r.tier === tier).map(r => r.pPlus);
        return [Math.min(...v), Math.max(...v)];
      };
      expect(range('easy')[0]).toBeGreaterThan(range('medium')[1]);
      expect(range('medium')[0]).toBeGreaterThan(range('hard')[1]);
    }
  });
  it.skipIf(!realLibrary)(
    'tags Verbal by shape and Quant by estimate; select-two items are Sentence Equivalence so they get the two-answer line',
    () => {
      const topics = (subject: string) =>
        positions
          .filter(p => library.questions[p.questionId].subject === subject)
          .reduce<Record<string, number>>((n, p) => {
            const t = library.tags[p.questionId].topic!;
            n[t] = (n[t] ?? 0) + 1;
            return n;
          }, {});
      expect(topics('verbal')).toEqual({ 'reading-comprehension': 25, 'text-completion': 16, 'sentence-equivalence': 9 });
      expect(Object.values(topics('quant')).reduce((a, b) => a + b)).toBe(50);
      for (const p of positions) {
        const q = library.questions[p.questionId],
          tag = library.tags[q.id];
        if (q.subject === 'quant') {
          expect(tag.topicBasis).toBe('estimated');
          continue;
        }
        expect(tag.topicBasis).toBe('shape');
        expect(tag.topic === 'sentence-equivalence').toBe(q.type === 'multiple_select' && q.choices.length === 6);
      }
    },
  );
});
