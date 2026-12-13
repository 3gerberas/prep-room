import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assembleLibrary,
  COLLECTIONS,
  sourceVersion,
  type Collection,
  type SourceDefinition,
  type SourceFiles,
} from '../src/content/assemble';
import { library } from '../src/content/library';
import { contentFile, realLibrary } from './realLibrary';

const root = resolve(import.meta.dirname, '../..');
const ID = 'ets-official-guide/test-1',
  SOURCE = 'ets-official-guide';
const definitions = Object.values(JSON.parse(readFileSync(contentFile('meta/sources.json'), 'utf8')).items) as SourceDefinition[];
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');
const sourcesWith = (change: (extras: Record<string, any>) => void = () => undefined): SourceFiles[] =>
  definitions.map(definition => {
    const files = Object.fromEntries(COLLECTIONS.map(n => [n, read(`${definition.dataRoot}/${n}.json`)])) as Record<Collection, string>;
    const extras = definition.extras ? Object.fromEntries(Object.entries(definition.extras).map(([k, f]) => [k, read(f)])) : undefined;
    if (extras && definition.id === SOURCE) {
      const parsed = Object.fromEntries(Object.entries(extras).map(([k, v]) => [k, JSON.parse(v)]));
      change(parsed);
      Object.assign(extras, Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, JSON.stringify(v)])));
    }
    return { definition, files, extras } as SourceFiles;
  });
const meta = () => ({
  questions: readFileSync(contentFile('meta/questions.json'), 'utf8'),
  writingPrompts: readFileSync(contentFile('meta/writing-prompts.json'), 'utf8'),
  compatibleVersions: readFileSync(contentFile('meta/compatible-versions.json'), 'utf8'),
  choices: JSON.parse(readFileSync(contentFile('meta/sources.json'), 'utf8')).choices,
});

describe('the Official Guide full test, loaded from its own files', () => {
  const test = library.tests[ID];
  it.skipIf(!realLibrary)('is a fixed test with six steps and the book times, in the book order', () => {
    expect(test.format).toBe('fixed');
    expect(
      test.flow.map(s =>
        s.kind === 'writing'
          ? [s.kind, s.promptId, s.durationSeconds]
          : s.kind === 'section'
            ? [s.kind, s.sectionId.split('/').pop(), s.durationSeconds]
            : s.kind,
      ),
    ).toEqual([
      ['writing', `${ID}/writing-issue`, 1800],
      ['writing', `${ID}/writing-argument`, 1800],
      ['section', 'verbal-1', 2100],
      ['section', 'verbal-2', 2100],
      ['section', 'quant-1', 2400],
      ['section', 'quant-2', 2400],
    ]);
    expect(test.durationSeconds).toBe(test.flow.reduce((n, s) => n + (s.kind === 'adaptive_section' ? 0 : s.durationSeconds!), 0));
    expect(test.sectionIds).toHaveLength(4);
    expect(library.tests['test-1'].format).toBeUndefined(); // GregMat's tests are untouched
  });
  it.skipIf(!realLibrary)('does not change the source version, so saved Official Guide practice sets keep opening', () => {
    const files = Object.fromEntries(COLLECTIONS.map(n => [n, read(`content/ets-official-guide/data/${n}.json`)])) as Record<
      Collection,
      string
    >;
    expect(library.sources[SOURCE].version).toBe(sourceVersion(files));
    expect(JSON.parse(files.tests).items).toEqual({}); // the data file stays empty
  });
  it.skipIf(!realLibrary)('does not add a third essay prompt', () => {
    expect(
      Object.values(library.writingPrompts)
        .filter(p => p.sourceId === SOURCE)
        .map(p => p.task),
    ).toEqual(['issue', 'argument']);
  });
  it.skipIf(!realLibrary)('loads the book score table for this test: 51 rows, 130 to 170, never going down as raw goes up', () => {
    const table = library.scoreTables[ID];
    expect(Object.keys(table)).toHaveLength(51);
    for (let raw = 1; raw <= 50; raw++) {
      expect(table[raw].verbal).toBeGreaterThanOrEqual(table[raw - 1].verbal);
      expect(table[raw].quant).toBeGreaterThanOrEqual(table[raw - 1].quant);
    }
    expect([table[0].verbal, table[0].quant, table[50].verbal, table[50].quant]).toEqual([130, 130, 170, 170]);
  });
  it.skipIf(!realLibrary)('loads six sample essays per prompt, best score first, with the readers comments', () => {
    for (const task of ['writing-issue', 'writing-argument']) {
      const samples = library.writingSamples[`${ID}/${task}`];
      expect(samples.map(s => s.score)).toEqual([6, 5, 4, 3, 2, 1]);
      for (const s of samples) {
        expect(s.response.text.length).toBeGreaterThan(200);
        expect(s.readerCommentary.text.length).toBeGreaterThan(50);
      }
    }
  });
});

describe('a fixed test that is not complete is refused at build time', () => {
  const build = (change: (extras: Record<string, any>) => void) => () => assembleLibrary(sourcesWith(change), meta());
  it('accepts the real files', () => {
    expect(build(() => undefined)).not.toThrow();
  });
  it.skipIf(!realLibrary)('a step with no time', () => {
    expect(
      build(e => {
        delete e.testDefinition.items[ID].sectionDurationSeconds[`${ID}/quant-2`];
      }),
    ).toThrow(/has no time/);
  });
  it.skipIf(!realLibrary)('an essay step with an unknown prompt', () => {
    expect(
      build(e => {
        e.testDefinition.items[ID].flow[0].promptId = 'nope';
      }),
    ).toThrow(/prompt "nope" is missing/);
  });
  it.skipIf(!realLibrary)('section steps that differ from its sections', () => {
    expect(
      build(e => {
        e.testDefinition.items[ID].flow.splice(2, 1);
      }),
    ).toThrow(/do not match/);
  });
  it.skipIf(!realLibrary)('an adaptive step', () => {
    expect(
      build(e => {
        e.testDefinition.items[ID].flow.push({ kind: 'adaptive_section', subject: 'verbal', routes: {}, durationSeconds: 60 });
      }),
    ).toThrow(/adaptive/);
  });
  it.skipIf(!realLibrary)('a score table with a missing or out-of-range row', () => {
    expect(
      build(e => {
        delete e.scoreConversion.items['17'];
      }),
    ).toThrow(/no valid row for 17/);
    expect(
      build(e => {
        e.scoreConversion.items['3'].verbal = 175;
      }),
    ).toThrow(/no valid row for 3/);
    expect(
      build(e => {
        e.scoreConversion.testId = 'test-1';
      }),
    ).toThrow(/does not match a fixed test/);
  });
  it.skipIf(!realLibrary)('a sample essay for an unknown prompt', () => {
    expect(
      build(e => {
        Object.values<any>(e.writingSamples.items)[0].promptId = 'nope';
      }),
    ).toThrow(/sample .* is incomplete/);
  });
});
