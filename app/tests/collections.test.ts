import { describe, expect, it } from 'vitest';
import { assembleLibrary, COLLECTIONS, type Collection, type SourceFiles } from '../src/content/assemble';
import { resolveChoices } from '../src/content/choices';
import { library } from '../src/content/library';
import { sectionLabel } from '../src/content/sectionLabel';
import { choiceSections, realSource, sourceChoices, sourceFilterChoices, sourceLabel, validChoice } from '../src/content/sources';
import { realLibrary } from './realLibrary';

const envelope = (items: object) => JSON.stringify({ schemaVersion: '1.0', items });
function fixture(id: string, groups: string[], extra: object = {}): SourceFiles {
  const files = Object.fromEntries(COLLECTIONS.map(name => [name, envelope({})])) as Record<Collection, string>;
  files.sections = envelope(
    Object.fromEntries(
      groups.map((g, i) => [
        `${id}-${i}`,
        { id: `${id}-${i}`, kind: 'practice_set', title: `${id.toUpperCase()} · ${g}`, group: g, positions: [] },
      ]),
    ),
  );
  return { definition: { id, title: id, format: 'practice', dataRoot: id, assetRoot: id, ...extra }, files };
}

describe('source choices in the real library', () => {
  it.skipIf(!realLibrary)('lists the choices in the order the toggle shows them, then All Sources', () => {
    expect(sourceChoices(library).map(([, label]) => label)).toEqual([
      'GregMat Quizzes',
      'TOEFL Vocab',
      'GregMat Practice Tests',
      'ETS Quant Book',
      'ETS Verbal Book',
      'ETS Official Guide Test 1',
      'ETS Official Guide Test 2',
      'All Sources',
    ]);
  });
  it('resolves every choice to a real source and a non-empty set of sections', () => {
    for (const c of library.choices) {
      expect(library.sources[c.sourceId]).toBeDefined();
      expect(choiceSections(library, c.id).length).toBeGreaterThan(0);
      expect(realSource(library, c.id)).toBe(c.sourceId);
    }
  });
  it.skipIf(!realLibrary)('splits the quiz source into quizzes and TOEFL Vocab without losing or repeating a section', () => {
    const quizzes = choiceSections(library, 'gregmat-quizzes'),
      toefl = choiceSections(library, 'toefl-vocab');
    expect(toefl.length).toBeGreaterThan(0);
    expect(toefl.every(s => s.group === library.choices.find(c => c.id === 'toefl-vocab')!.groups![0])).toBe(true);
    expect(quizzes.some(s => toefl.includes(s))).toBe(false);
    expect(quizzes.length + toefl.length).toBe(Object.values(library.sections).filter(s => s.sourceId === 'gregmat-quizzes').length);
  });
  it.skipIf(!realLibrary)('accepts remembered choices that exist and rejects the rest', () => {
    const valid = validChoice(library);
    expect(['', 'gregmat', 'gregmat-quizzes', 'toefl-vocab', 'ets-quant', 'ets-verbal'].every(valid)).toBe(true);
    expect(valid('nope')).toBe(false);
    expect(sourceLabel(library, 'toefl-vocab')).toBe('TOEFL Vocab');
  });
  it.skipIf(!realLibrary)('filters sessions by whole practice sources only, with the quizzes before the books', () => {
    expect(sourceFilterChoices(library).map(([id]) => id)).toEqual([
      'gregmat-quizzes',
      'ets-quant',
      'ets-verbal',
      'ets-official-guide',
      'ets-official-guide-2',
    ]);
  });
  it('gives every section a label, and practice-book labels carry no source prefix', () => {
    const sections = Object.values(library.sections);
    expect(sections.every(s => !!s.label)).toBe(true);
    for (const s of sections.filter(s => s.sourceId.startsWith('ets-'))) {
      expect(s.label).not.toMatch(/^ETS /);
      const [head, ...rest] = s.title!.replace(/ Quant (\d)/, ' Quantitative $1').split(' · ');
      expect(library.sources[s.sourceId].label.replace(/ Book$/, '').startsWith(head)).toBe(true); // the title starts with the source name, or with the start of it ("ETS Official Guide" in "ETS Official Guide Test 1")
      expect(rest.join(' · ')).toBe(s.label);
    }
    for (const s of sections.filter(s => s.sourceId === 'gregmat-quizzes')) expect(s.label).toBe(s.title);
  });
});

describe('section labels', () => {
  it('strips only a leading source prefix', () => {
    expect(sectionLabel('ETS Quant · Arithmetic', 'ETS Quant Book', 'x')).toBe('Arithmetic');
    expect(sectionLabel('ETS Verbal · Text Completion · Set 1 (Easy)', 'ETS Verbal Book', 'x')).toBe('Text Completion · Set 1 (Easy)');
    expect(sectionLabel('GRE Quant Flashcards Group 1 Quiz', 'GregMat Quizzes', 'x')).toBe('GRE Quant Flashcards Group 1 Quiz');
    expect(sectionLabel('Other · Part', 'ETS Quant Book', 'x')).toBe('Other · Part');
    expect(sectionLabel(undefined, 'GregMat Practice Tests', 'sec-1')).toBe('sec-1');
  });
});

describe('assembling choices', () => {
  it('adds an unlisted source as its own choice, in source order', () => {
    const lib = assembleLibrary([fixture('a', ['g'], { label: 'A Book', order: 2 }), fixture('b', ['h'], { label: 'B Book', order: 1 })]);
    expect(lib.choices.map((c: any) => c.label)).toEqual(['B Book', 'A Book']);
    expect(lib.sections['a-0'].label).toBe('g');
  });
  it('rejects duplicate ids, unknown sources and unknown groups', () => {
    const sources = { a: { id: 'a', label: 'A', order: 1 } },
      sections = { s: { sourceId: 'a', group: 'g' } };
    expect(() =>
      resolveChoices(sources, sections, [
        { id: 'x', label: 'X', sourceId: 'a' },
        { id: 'x', label: 'Y', sourceId: 'a' },
      ]),
    ).toThrow(/Duplicate/);
    expect(() => resolveChoices(sources, sections, [{ id: 'x', label: 'X', sourceId: 'zzz' }])).toThrow(/real source/);
    expect(() => resolveChoices(sources, sections, [{ id: 'x', label: 'X', sourceId: 'a', groups: ['nope'] }])).toThrow(/unknown group/);
    expect(resolveChoices(sources, sections, [{ id: 'x', label: 'X', sourceId: 'a', groups: ['g'] }])).toHaveLength(1);
  });
});

describe('shared explanations', () => {
  it.skipIf(!realLibrary)('are marked with how many questions they cover', () => {
    const quiz = Object.values(library.sections).find(s => s.sourceId === 'gregmat-quizzes')!;
    expect(library.explanations[quiz.positions[0].explanationId].sharedBy).toBe(quiz.positions.length);
    const book = Object.values(library.sections).find(s => s.sourceId === 'ets-quant')!;
    expect(library.explanations[book.positions[0].explanationId].sharedBy).toBeUndefined();
  });
});
