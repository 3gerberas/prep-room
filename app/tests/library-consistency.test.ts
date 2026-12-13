import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { choiceSections, promptsOf, sourceChoices, sourceKinds, isPracticeChoice } from '../src/content/sources';
import { sectionLabel } from '../src/content/sectionLabel';
import { groupsOfSubject, shownSections } from '../src/features/library/shownSections';
import { realLibrary } from './realLibrary';

const choices = sourceChoices(library)
  .map(([id]) => id)
  .filter(id => id && isPracticeChoice(library, id));

describe('what the Practice Library shows matches the library data', () => {
  it('a book shows only the sets of the selected area, and every set shows under exactly one area', () => {
    for (const id of choices) {
      const sets = choiceSections(library, id).filter(s => s.kind === 'practice_set' && !s.group);
      if (!sets.length) continue;
      const quant = shownSections(sets, true, 'quant', ''),
        verbal = shownSections(sets, true, 'verbal', '');
      expect(
        quant.every(s => s.subject === 'quant'),
        id,
      ).toBe(true);
      expect(
        verbal.every(s => s.subject === 'verbal'),
        id,
      ).toBe(true);
      expect(quant.length + verbal.length, id).toBe(sets.length);
    }
  });
  it.skipIf(!realLibrary)('the Official Guide has two Quantitative and two Verbal sets, each under its own area', () => {
    const sets = choiceSections(library, 'ets-official-guide').filter(s => s.kind === 'practice_set');
    expect(shownSections(sets, true, 'quant', '').map(s => s.label)).toEqual([
      'Practice Test 1 · Quantitative 1',
      'Practice Test 1 · Quantitative 2',
    ]);
    expect(shownSections(sets, true, 'verbal', '').map(s => s.label)).toEqual(['Practice Test 1 · Verbal 1', 'Practice Test 1 · Verbal 2']);
  });
  it('a quiz collection shows only its own quizzes', () => {
    const quizzes = choiceSections(library, 'gregmat-quizzes').filter(s => s.kind === 'practice_set');
    const groups = [...new Set(quizzes.map(s => s.group))];
    for (const g of groups) expect(shownSections(quizzes, false, 'verbal', g!).every(s => s.group === g)).toBe(true);
  });
  it.skipIf(!realLibrary)('a quiz source offers only the collections of the chosen area', () => {
    const quizzes = choiceSections(library, 'gregmat-quizzes').filter(s => s.kind === 'practice_set');
    expect(groupsOfSubject(quizzes, 'quant')).toEqual(['Quant Flashcards']);
    expect(groupsOfSubject(quizzes, 'verbal')).toEqual(['Sentence Equivalence', 'Vocab Progress']);
    for (const subject of ['quant', 'verbal'] as const)
      for (const g of groupsOfSubject(quizzes, subject))
        expect(quizzes.filter(s => s.group === g).every(s => s.subject === subject)).toBe(true);
  });
  it.skipIf(!realLibrary)('each source offers only its own essay prompts, and All Sources offers every one', () => {
    for (const [id] of sourceChoices(library)) {
      const own = promptsOf(library, id);
      if (id)
        expect(
          own.every(p => p.sourceId === library.choices.find(c => c.id === id)!.sourceId),
          id,
        ).toBe(true);
    }
    expect(promptsOf(library, 'gregmat')).toHaveLength(3);
    expect(promptsOf(library, 'ets-official-guide')).toHaveLength(2);
    expect(promptsOf(library, 'toefl-vocab')).toHaveLength(0);
    expect(promptsOf(library, '')).toHaveLength(Object.keys(library.writingPrompts).length);
  });
  it('names the area in full but leaves product names alone', () => {
    expect(sectionLabel('Practice Test 1 · Quant 1', 'ETS Official Guide Test 1', 'x')).toBe('Practice Test 1 · Quantitative 1');
    expect(sectionLabel('GRE Quant Flashcards Group 1 Quiz', 'GregMat Quizzes', 'x')).toBe('GRE Quant Flashcards Group 1 Quiz');
    expect(sectionLabel('ETS Quant · Arithmetic', 'ETS Quant Book', 'x')).toBe('Arithmetic');
  });
  it.skipIf(!realLibrary)('groups the sources by kind, every source in exactly one kind, with All Sources last', () => {
    const kinds = sourceKinds(library);
    expect(kinds.map(k => k.kind)).toEqual(['Tests', 'Quizzes', 'All Sources']);
    expect(kinds.map(k => k.choices.map(([id]) => id))).toEqual([
      ['gregmat', 'ets-official-guide', 'ets-official-guide-2'],
      ['gregmat-quizzes', 'toefl-vocab', 'ets-quant', 'ets-verbal'],
      [''],
    ]);
    expect(kinds.map(k => k.tests)).toEqual([true, false, false]); // every source of Tests has whole tests, so they share one board
    expect(
      kinds
        .flatMap(k => k.choices)
        .map(([id]) => id)
        .sort(),
    ).toEqual(
      sourceChoices(library)
        .map(([id]) => id)
        .sort(),
    );
  });
});
