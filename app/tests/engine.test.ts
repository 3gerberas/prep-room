import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import type { Question, Response } from '../src/content/types';
import { decimal, grade, sectionResults } from '../src/engine/grading';
import { versionOfSection } from '../src/engine/versions';
import { createAttempt, isAttempt, transition } from '../src/engine/attempts';
import { realLibrary } from './realLibrary';

export function correctResponse(q: Question): Response {
  const key = library.answers[q.id];
  if (q.type === 'numeric_entry') return { kind: 'numeric', values: key.capturedValues! };
  if (q.type === 'multi_blank' || q.type === 'synonym_pairs') return { kind: 'blanks', values: key.selections! };
  return { kind: 'choices', selected: key.choiceIds! };
}
describe('canonical library grading', () => {
  for (const section of Object.values(library.sections))
    it(`grades every position in ${section.id}`, () => {
      let a = createAttempt(section.id, versionOfSection(library, section.id)!);
      for (const p of section.positions) {
        const q = library.questions[p.questionId];
        const response = correctResponse(q);
        expect(grade(q, library.answers[q.id], response).status, p.id).toBe('correct');
        a = transition(a, { type: 'answer', positionId: p.id, response });
      }
      const result = sectionResults(section, a, library);
      expect(result.correct).toBe(section.positions.length);
      expect(result.percent).toBe(100);
    });
  it.skipIf(!realLibrary)('checks all 342 positions, including both explanation mappings of the repeated question', () => {
    const positions = Object.values(library.sections)
      .filter(s => s.sourceId === 'gregmat')
      .flatMap(s => s.positions);
    expect(positions).toHaveLength(342);
    const a = library.sections['test-3/verbal-second-medium'].positions[14];
    const b = library.sections['test-3/verbal-second-hard'].positions[13];
    expect(a.questionId).toBe(b.questionId);
    expect(a.explanationId).not.toBe(b.explanationId);
    expect(library.explanations[a.explanationId].videos).not.toEqual(library.explanations[b.explanationId].videos);
  });
  it.skipIf(!realLibrary)('retains all repaired question content and both large charts', () => {
    for (const [id, index] of [
      ['test-2/quant-first', 6],
      ['test-3/quant-first', 5],
      ['test-3/quant-first', 6],
      ['test-3/quant-first', 7],
    ] as const) {
      const p = library.sections[id].positions[index];
      const q = library.questions[p.questionId];
      expect(q.choices.length).toBeGreaterThanOrEqual(4);
      expect(q.promptBlocks.length).toBeGreaterThan(0);
    }
    const q = library.questions[library.sections['test-3/quant-first'].positions[5].questionId];
    expect(q.passageIds).toHaveLength(1);
    const charts = library.passages[q.passageIds[0]].content.html.match(/<img /g);
    expect(charts).toHaveLength(2);
  });
});
describe('answer edge cases', () => {
  const find = (type: string) => Object.values(library.questions).find(q => q.type === type)!;
  it('requires the complete selection set and rejects duplicates', () => {
    const q = Object.values(library.questions).find(q => q.type === 'multiple_select' && library.answers[q.id].choiceIds!.length > 1)!;
    const key = library.answers[q.id];
    expect(grade(q, key, { kind: 'choices', selected: key.choiceIds!.slice(0, 1) }).correct).toBe(false);
    expect(grade(q, key, { kind: 'choices', selected: [...key.choiceIds!, key.choiceIds![0]] }).status).toBe('invalid');
    expect(grade(q, key, { kind: 'choices', selected: [...key.choiceIds!].reverse() }).correct).toBe(true);
  });
  it('requires every blank and validates choice IDs', () => {
    const q = Object.values(library.questions).find(q => (q.type === 'multi_blank' || q.type === 'synonym_pairs') && q.blanks.length > 1)!;
    const key = library.answers[q.id];
    expect(grade(q, key, { kind: 'blanks', values: {} }).status).toBe('unanswered');
    expect(grade(q, key, { kind: 'blanks', values: { [q.blanks[0].id]: key.selections![q.blanks[0].id] } }).status).toBe('incomplete');
    expect(grade(q, key, { kind: 'blanks', values: { ...key.selections, unknown: 'choice-1' } }).status).toBe('invalid');
  });
  it('compares decimal and fractional values exactly', () => {
    const q = { ...find('numeric_entry'), entryFormat: 'number' as const };
    const key = { questionId: q.id, type: q.type, rational: { numerator: '1', denominator: '2' } };
    expect(grade(q, key, { kind: 'numeric', values: ['.5000'] }).correct).toBe(true);
    expect(grade(q, key, { kind: 'numeric', values: ['0.50000000000000001'] }).correct).toBe(false);
    for (const value of ['NaN', 'Infinity', '1e3', '1,000', '1/2'])
      expect(grade(q, key, { kind: 'numeric', values: [value] }).status).toBe('invalid');
    const fraction = { ...q, entryFormat: 'fraction' as const };
    expect(grade(fraction, key, { kind: 'numeric', values: ['-2', '-4'] }).correct).toBe(true);
    expect(grade(fraction, key, { kind: 'numeric', values: ['1', '0'] }).status).toBe('invalid');
    expect(grade(fraction, key, { kind: 'numeric', values: ['1', ''] }).status).toBe('incomplete');
    expect(grade(fraction, key, { kind: 'numeric', values: ['.5', '1'] }).status).toBe('invalid');
    expect(decimal('−0.50')).toEqual([-1n, 2n]);
  });
  it('preserves answers and marks through serialization and locks submission', () => {
    const first = createAttempt('test-1/quant-first', library.version);
    const answer = transition(first, { type: 'answer', positionId: 'p1', response: { kind: 'choices', selected: ['choice-1'] } });
    expect(first.responses).toEqual({});
    const marked = transition(answer, { type: 'mark', positionId: 'p1' });
    const moved = transition(marked, { type: 'navigate', index: 4 });
    const restored = JSON.parse(JSON.stringify(moved));
    expect(isAttempt(restored)).toBe(true);
    expect(restored.marked).toEqual(['p1']);
    expect(restored.currentIndex).toBe(4);
    expect(isAttempt({ ...restored, responses: { p1: { kind: 'choices', selected: [123] } } })).toBe(false);
    const submitted = transition(restored, { type: 'submit' });
    expect(transition(submitted, { type: 'submit' })).toBe(submitted);
    expect(transition(submitted, { type: 'answer', positionId: 'p1', response: { kind: 'choices', selected: [] } })).toBe(submitted);
  });
});
