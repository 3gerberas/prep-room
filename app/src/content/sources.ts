import type { Library, Section, SourceChoice } from './types';

/** The Question Source choices come from `library.choices` (content/meta/sources.json). An empty id means every source. */
const choiceOf = (library: Library, id: string): SourceChoice | undefined => library.choices.find(c => c.id === id);

/** The real source behind a choice on the page. */
export const realSource = (library: Library, choice: string) => choiceOf(library, choice)?.sourceId ?? choice;
/** Which sections a choice covers; undefined means every section of its source. */
export const sectionFilter = (library: Library, choice: string): ((s: Section) => boolean) | undefined => {
  const { groups, excludeGroups } = choiceOf(library, choice) ?? {};
  if (groups) return s => groups.includes(s.group ?? '');
  if (excludeGroups) return s => !excludeGroups.includes(s.group ?? '');
  return undefined;
};
/** The sections of a choice, in library order. */
export const choiceSections = (library: Library, choice: string): Section[] => {
  const keep = sectionFilter(library, choice),
    sourceId = realSource(library, choice);
  return Object.values(library.sections).filter(s => s.sourceId === sourceId && (!keep || keep(s)));
};
/** The essay prompts that belong to a source choice; All Sources has every prompt. The Writing tab lists every prompt itself; this is used by tests. */
export const promptsOf = (library: Library, choice: string) =>
  Object.values(library.writingPrompts).filter(p => !choice || p.sourceId === realSource(library, choice));
/** True for a choice whose questions are practice sets (book chapters or quizzes) rather than full tests. */
export const isPracticeChoice = (library: Library, choice: string) => library.sources[realSource(library, choice)]?.format === 'practice';
export const sourceLabel = (library: Library, id: string) => choiceOf(library, id)?.label ?? library.sources[id]?.label ?? id;
export const sourceChoices = (library: Library): (readonly [string, string])[] => [
  ...library.choices.map(c => [c.id, c.label] as const),
  ['', 'All Sources'],
];
/** The practice choices that cover a whole source, for filters over saved sessions (which record sources, not collections). */
export const sourceFilterChoices = (library: Library): (readonly [string, string])[] =>
  library.choices.filter(c => c.id === c.sourceId && isPracticeChoice(library, c.id)).map(c => [c.id, c.label] as const);
export const validChoice = (library: Library) => (v: string) => v === '' || !!choiceOf(library, v);

/** True for a choice whose source has whole tests (GregMat's practice tests, a book's own test): it is picked from the test board. */
export const isTestChoice = (library: Library, choice: string) =>
  Object.values(library.tests).some(t => t.sourceId === realSource(library, choice));
/** The choice that holds a test, for the board that shows every test of the Tests kind. */
export const choiceOfTest = (library: Library, testId: string) =>
  library.choices.find(c => c.sourceId === library.tests[testId].sourceId)?.id ?? '';
export type SourceKind = { kind: string; choices: readonly (readonly [id: string, label: string])[]; tests: boolean };
/** The Question Source choices grouped by kind, in list order within a kind, the kind of tests first and All Sources last. A kind with one choice needs no second row; a kind of tests (`tests`) shows its tests on one board instead. */
export function sourceKinds(library: Library): SourceKind[] {
  const kinds: { kind: string; choices: (readonly [string, string])[]; tests: boolean }[] = [];
  for (const c of library.choices) {
    const group = kinds.find(k => k.kind === c.kind) ?? (kinds.push({ kind: c.kind, choices: [], tests: true }), kinds[kinds.length - 1]);
    group.choices.push([c.id, c.label] as const);
    group.tests &&= isTestChoice(library, c.id);
  }
  return [
    ...kinds.filter(k => k.tests),
    ...kinds.filter(k => !k.tests),
    { kind: 'All Sources', choices: [['', 'All Sources'] as const], tests: false },
  ]; // Tests first, then the lists
}
