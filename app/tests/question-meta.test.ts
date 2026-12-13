import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assembleLibrary, COLLECTIONS, type Collection, type SourceDefinition } from '../src/content/assemble';
import { contentFile } from './realLibrary';

const root = resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');
const definitions = Object.values(JSON.parse(readFileSync(contentFile('meta/sources.json'), 'utf8')).items) as SourceDefinition[];
const sources = definitions.map(definition => ({
  definition,
  files: Object.fromEntries(COLLECTIONS.map(name => [name, read(`${definition.dataRoot}/${name}.json`)])) as Record<Collection, string>,
}));
const layers = {
  tags: readFileSync(contentFile('meta/tags.json'), 'utf8'),
  difficulty: readFileSync(contentFile('meta/difficulty.json'), 'utf8'),
  topics: readFileSync(contentFile('meta/topics.json'), 'utf8'),
};
const hasPython = spawnSync('python3', ['--version']).status === 0;

function buildQuestionsFile(): { dir: string; text: string } {
  const dir = mkdtempSync(join(tmpdir(), 'question-meta-'));
  const out = join(dir, 'questions.json');
  const run = spawnSync('python3', [resolve(root, 'tools/data/build_question_meta.py'), '--no-reviews', '--out', out], {
    encoding: 'utf8',
  });
  if (run.status !== 0) throw new Error(run.stderr);
  return { dir, text: readFileSync(out, 'utf8') };
}

describe.skipIf(!hasPython)('one-file question metadata (skipped when python3 is unavailable)', () => {
  it('without reviews gives exactly the tags the layered files give', () => {
    const { dir, text } = buildQuestionsFile();
    try {
      const layered = assembleLibrary(sources, layers).tags;
      const single = assembleLibrary(sources, { questions: text }).tags;
      expect(Object.keys(single).sort()).toEqual(Object.keys(layered).sort());
      for (const id of Object.keys(layered)) expect(single[id], id).toEqual(layered[id]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is rejected when it is incomplete or wrong', () => {
    const { dir, text } = buildQuestionsFile();
    try {
      const file = JSON.parse(text);
      const [first, second] = Object.keys(file.items);
      const without = structuredClone(file);
      delete without.items[first];
      expect(() => assembleLibrary(sources, { questions: JSON.stringify(without) })).toThrow(/have no record/);
      const extra = structuredClone(file);
      extra.items.nope = { ...file.items[first], questionId: 'nope' };
      expect(() => assembleLibrary(sources, { questions: JSON.stringify(extra) })).toThrow(/does not match a question/);
      const topic = structuredClone(file);
      topic.items[first].topic = 'poetry';
      expect(() => assembleLibrary(sources, { questions: JSON.stringify(topic) })).toThrow(/unknown topic/);
      const subject = structuredClone(file);
      subject.items[second].subject = file.items[second].subject === 'quant' ? 'verbal' : 'quant';
      expect(() => assembleLibrary(sources, { questions: JSON.stringify(subject) })).toThrow(/wrong subject/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
