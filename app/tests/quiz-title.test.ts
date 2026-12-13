import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { quizFamily, quizName } from '../src/content/quizTitle';
import { capitalizeQuizLetter, capitalizeWords, tidyTitle } from '../src/content/sectionLabel';
import { realLibrary } from './realLibrary';

describe('short quiz names', () => {
  it('shortens each family of quiz titles', () => {
    for (const [title, name] of [
      ['GRE Quant Flashcards Group 41 Quiz', 'Group 41'],
      ['GRE Quant Flashcards Groups 40-44 Quiz', 'Groups 40-44'],
      ['TOEFL Study Plan: Group 47 Vocab Quiz', 'Group 47'],
      ["(I'm Overwhelmed) Vocab Progress Quiz #45A", 'Quiz 45A'],
      ["(I'm Overwhelmed) Module Vocab Quiz #43 (words 901-960)", 'Module 43 · Words 901-960'],
      ["(I'm Overwhelmed) Module Vocab Quiz #43 (Words 901-960)", 'Module 43 · Words 901-960'],
      ['Sentence Equivalence Quiz (Groups 41-45) ABCD', 'Groups 41-45 · ABCD'],
      ['GRE Sentence Equivalence Quiz: Groups 46-50 - EFGH', 'Groups 46-50 · EFGH'],
      ['Sentence Equivalence Quiz - Groups 51-55 - MNOP', 'Groups 51-55 · MNOP'],
      ['GRE Sentence Equivalence Quiz: Groups 51-55 #3', 'Groups 51-55 #3'],
      ['GRE Sentence Equivalence Quiz: Groups 56-60', 'Groups 56-60'],
      ['GRE Sentence Equivalence Quiz: Groups 41-55 #1 - QRST', 'Groups 41-55 #1 · QRST'],
      ['GRE SE Quiz: Groups 04-36 #1 - VWXY', 'Groups 4-36 #1 · VWXY'],
    ])
      expect(quizName(title), title).toBe(name);
  });
  it('shows a title no rule knows exactly as it is', () => {
    expect(quizName('Something Else Entirely')).toBe('Something Else Entirely');
  });
  it('knows the two kinds of vocab quiz', () => {
    expect(quizFamily("(I'm Overwhelmed) Vocab Progress Quiz #46b")).toBe('Progress Quizzes');
    expect(quizFamily("(I'm Overwhelmed) Module Vocab Quiz #41 (words 961-1000)")).toBe('Module Quizzes');
    expect(quizFamily('GRE Quant Flashcards Group 41 Quiz')).toBe('');
  });
  it('covers every real quiz: none is left unshortened, and no two quizzes of a collection look the same', () => {
    const quizzes = Object.values(library.sections).filter(s => s.sourceId === 'gregmat-quizzes' && s.kind === 'practice_set');
    const unchanged = quizzes.filter(s => quizName(s.label) === s.label).map(s => s.label);
    expect(unchanged).toEqual([]);
    for (const group of new Set(quizzes.map(s => s.group))) {
      const names = quizzes.filter(s => s.group === group).map(s => quizName(s.label));
      const repeated = names.filter((n, i) => names.indexOf(n) !== i);
      expect(repeated, `${group}: ${repeated.join(', ')}`).toEqual([]);
    }
  });

  it('capitalizes the letter after a quiz number, and nothing else', () => {
    expect(capitalizeQuizLetter("(I'm Overwhelmed) Vocab Progress Quiz #45a")).toBe("(I'm Overwhelmed) Vocab Progress Quiz #45A");
    expect(capitalizeQuizLetter("(I'm Overwhelmed) Vocab Progress Quiz #48b")).toBe("(I'm Overwhelmed) Vocab Progress Quiz #48B");
    expect(capitalizeQuizLetter('GRE Sentence Equivalence Quiz: Groups 51-55 #3')).toBe('GRE Sentence Equivalence Quiz: Groups 51-55 #3');
    expect(capitalizeQuizLetter('GRE Sentence Equivalence Quiz: Groups 41-55 #1 - QRST')).toBe(
      'GRE Sentence Equivalence Quiz: Groups 41-55 #1 - QRST',
    );
    expect(capitalizeQuizLetter('Sentence Equivalence Quiz (Groups 41-45) ABCD')).toBe('Sentence Equivalence Quiz (Groups 41-45) ABCD');
  });
  it.skipIf(!realLibrary)('shows every Vocab Progress quiz that has a letter with a capital, in its title and its short name', () => {
    const quizzes = Object.values(library.sections).filter(
      s => s.sourceId === 'gregmat-quizzes' && /Vocab Progress Quiz/.test(s.title ?? ''),
    );
    for (const s of quizzes) {
      expect(s.title).toMatch(/#\d+[A-Z]?$/);
      expect(quizName(s.label)).toMatch(/^Quiz \d+[A-Z]?$/);
    }
    expect(quizzes.filter(s => /[A-Z]$/.test(s.title ?? '')).length).toBe(48);
  });
  it('leaves no section in any source with a lowercase letter after a quiz number', () => {
    expect(
      Object.values(library.sections)
        .filter(s => /#\d+[a-z]\b/.test(s.title ?? ''))
        .map(s => s.title),
    ).toEqual([]);
  });
  it.skipIf(!realLibrary)('shows "Words" in Title Case in every module quiz, in the title and the short name', () => {
    expect(capitalizeWords("(I'm Overwhelmed) Module Vocab Quiz #41 (words 961-1000)")).toBe(
      "(I'm Overwhelmed) Module Vocab Quiz #41 (Words 961-1000)",
    );
    expect(tidyTitle("(I'm Overwhelmed) Vocab Progress Quiz #45a")).toBe("(I'm Overwhelmed) Vocab Progress Quiz #45A");
    const modules = Object.values(library.sections).filter(s => /Module Vocab Quiz/.test(s.title ?? ''));
    expect(modules.length).toBe(12);
    for (const s of modules) {
      expect(s.title).toMatch(/\(Words \d+-\d+\)$/);
      expect(quizName(s.label)).toMatch(/^Module \d+ · Words \d+-\d+$/);
    }
  });
});
