import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLLECTIONS, sourceVersion, type Collection } from '../src/content/assemble';
import { library } from '../src/content/library';
import { contentFile } from './realLibrary';

const read = (name: Collection) => readFileSync(contentFile(`gregmat-quizzes/data/${name}.json`), 'utf8');

describe('quiz names shown with a capital letter', () => {
  it('do not change the quizzes source version, so no saved quiz session is stranded', () => {
    const files = Object.fromEntries(COLLECTIONS.map(name => [name, read(name)])) as Record<Collection, string>;
    expect(library.sources['gregmat-quizzes'].version).toBe(sourceVersion(files));
  });
  it('are a display change only: the data file still holds the original title', () => {
    expect(read('sections')).toContain('Vocab Progress Quiz #1a');
  });
});
