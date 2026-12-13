import { describe, expect, it } from 'vitest';
import { assembleLibrary, COLLECTIONS, sourceVersion, type Collection, type SourceFiles } from '../src/content/assemble';
import { library } from '../src/content/library';
import type { Library } from '../src/content/types';
import { sectionTitle } from '../src/content/titles';
import { createAttempt } from '../src/engine/attempts';
import { validateBackup } from '../src/engine/backup';
import { createExam } from '../src/engine/exam';
import { createDrill } from '../src/engine/progress';
import { currentVersions, isCurrent, versionOfPositions, versionOfSection, versionOfTest } from '../src/engine/versions';
import { realLibrary } from './realLibrary';

/** GregMat's version before sources existed. Saved sessions carry it; if this changes they stop opening. */
const GREGMAT_VERSION = 'c4e8e0270c8d2a75e7acb67ecfec449af7191aa22ec8279bc974fbf4d44a7848';

const envelope = (items: object) => JSON.stringify({ schemaVersion: '1.0', items });
function fixture(id: string, extra = ''): SourceFiles {
  const files = Object.fromEntries(COLLECTIONS.map(name => [name, envelope({})])) as Record<Collection, string>;
  files.tests = envelope({ [`${id}-test`]: { id: `${id}-test`, title: id + extra } });
  files.sections = envelope({
    [`${id}-section`]: { id: `${id}-section`, testId: `${id}-test`, positions: [{ id: `${id}-p1` }, { id: `${id}-p2` }] },
  });
  return { definition: { id, title: id, format: 'fixed', dataRoot: `content/${id}`, assetRoot: 'content' }, files };
}

describe('the real library', () => {
  it.skipIf(!realLibrary)("keeps GregMat's version exactly as it was, so saved sessions still open", () => {
    expect(library.version).toBe(GREGMAT_VERSION);
    expect(library.sources.gregmat.version).toBe(GREGMAT_VERSION);
  });
  it.skipIf(!realLibrary)('labels every test and section with its source', () => {
    expect(Object.values(library.tests).every(t => !!library.sources[t.sourceId])).toBe(true);
    expect(Object.values(library.tests).filter(t => t.sourceId === 'gregmat')).toHaveLength(3);
    expect(Object.values(library.sections).every(s => !!library.sources[s.sourceId])).toBe(true);
    expect(Object.values(library.sections).filter(s => s.sourceId === 'gregmat')).toHaveLength(24);
  });
  it.skipIf(!realLibrary)('recognizes a session saved before sources existed', () => {
    const old = createAttempt('test-1/quant-first', GREGMAT_VERSION);
    expect(isCurrent(library, old, old.sectionId)).toBe(true);
    expect(isCurrent(library, createAttempt('test-1/quant-first', 'something-else'), 'test-1/quant-first')).toBe(false);
    const backup = validateBackup(
      {
        format: 'gre-studio-backup',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        datasetVersion: GREGMAT_VERSION,
        attempts: [old],
        exams: [],
        drills: [],
      },
      library,
    );
    expect(backup.attempts).toHaveLength(1);
  });
  it.skipIf(!realLibrary)('stamps new tests, exams and retries with the version of their source', () => {
    expect(createExam(library, { testId: 'test-1', routes: { quant: 'easy', verbal: 'easy' }, multiplier: 1 }).datasetVersion).toBe(
      GREGMAT_VERSION,
    );
    expect(createDrill(['test-1/quant-first-01'], library).datasetVersion).toBe(GREGMAT_VERSION);
    expect(versionOfTest(library, 'test-1')).toBe(GREGMAT_VERSION);
    expect(currentVersions(library)).toEqual(expect.arrayContaining([GREGMAT_VERSION, library.sources['ets-quant'].version]));
  });
});

describe('several sources', () => {
  const two = () => assembleLibrary([fixture('a'), fixture('b')]) as Library;
  it('gives each source its own version and the first source is the primary one', () => {
    const lib = two();
    expect(lib.sources.a.version).not.toBe(lib.sources.b.version);
    expect(lib.version).toBe(lib.sources.a.version);
    expect(lib.sections['a-section'].sourceId).toBe('a');
    expect(lib.tests['b-test'].sourceId).toBe('b');
  });
  it("leaves one source's version alone when another source changes", () => {
    const before = two(),
      after = assembleLibrary([fixture('a'), fixture('b', ' edited')]) as Library;
    expect(after.sources.a.version).toBe(before.sources.a.version);
    expect(after.sources.b.version).not.toBe(before.sources.b.version);
  });
  it('computes a version from the files in a fixed order', () => {
    const f = fixture('a').files;
    expect(sourceVersion(f)).toBe(sourceVersion({ ...f }));
    expect(sourceVersion({ ...f, answers: envelope({ x: 1 }) })).not.toBe(sourceVersion(f));
  });
  it('checks sessions against the source they came from', () => {
    const lib = two(),
      a = lib.sources.a.version,
      b = lib.sources.b.version;
    expect(versionOfSection(lib, 'b-section')).toBe(b);
    expect(isCurrent(lib, { datasetVersion: a }, 'b-section')).toBe(false);
    expect(versionOfPositions(lib, ['a-p1', 'a-p2'])).toBe(a);
    expect(versionOfPositions(lib, ['b-p1', 'a-p1'])).toBe([a, b].sort().join('+'));
    expect(versionOfPositions(lib, ['missing'])).toBeUndefined();
  });
  it('refuses duplicate ids and duplicate sources', () => {
    expect(() => assembleLibrary([fixture('a'), fixture('a')])).toThrow(/Duplicate source/);
    const clash = fixture('b');
    clash.files.sections = envelope({ 'a-section': { id: 'a-section', positions: [] } });
    expect(() => assembleLibrary([fixture('a'), clash])).toThrow(/Duplicate sections id "a-section"/);
    expect(() => assembleLibrary([])).toThrow();
  });
});

describe('writing prompts and sections without a test', () => {
  it.skipIf(!realLibrary)('lists one Issue prompt per GregMat test', () => {
    const prompts = Object.values(library.writingPrompts);
    const gregmat = prompts.filter(p => p.sourceId === 'gregmat');
    expect(gregmat.map(p => p.id).sort()).toEqual(['gregmat/test-1/issue', 'gregmat/test-2/issue', 'gregmat/test-3/issue']);
    expect(gregmat.every(p => p.task === 'issue' && p.content.html.length > 50)).toBe(true);
  });
  it.skipIf(!realLibrary)('lists the two ETS Official Guide prompts with their own labels', () => {
    const book = Object.values(library.writingPrompts).filter(p => p.sourceId === 'ets-official-guide');
    expect(book.map(p => [p.task, p.label])).toEqual([
      ['issue', 'ETS Official Guide Test 1 Issue'],
      ['argument', 'ETS Official Guide Test 1 Argument'],
    ]);
    expect(book.every(p => p.content.html.length > 50)).toBe(true);
  });
  it('merges extra prompts and rejects bad ones', () => {
    const extra = (items: object) => ({ writingPrompts: JSON.stringify({ items }) });
    const prompt = {
      id: 'book/issue-1',
      sourceId: 'a',
      task: 'argument',
      content: { html: '<p>Prompt</p>', text: 'Prompt' },
      durationSeconds: 1800,
    };
    expect(Object.keys(assembleLibrary([fixture('a')], extra({ [prompt.id]: prompt })).writingPrompts)).toEqual(['book/issue-1']);
    expect(() => assembleLibrary([fixture('a')], extra({ x: { ...prompt, id: 'x', sourceId: 'missing' } }))).toThrow(/incomplete/);
    expect(() => assembleLibrary([fixture('a')], extra({ x: { ...prompt, id: 'x', task: 'poem' } }))).toThrow(/incomplete/);
  });
  it.skipIf(!realLibrary)('titles a practice set by itself when it belongs to no test', () => {
    const section = { ...library.sections['test-1/quant-first'], testId: undefined, title: 'Arithmetic', kind: 'practice_set' as const };
    expect(sectionTitle(library, section)).toBe('Arithmetic');
    expect(sectionTitle(library, library.sections['test-1/quant-first'])).toBe('Practice Test 1');
  });
  it('rejects a tag that points at no question', () => {
    const tags = JSON.stringify({ items: { nope: { questionId: 'nope' } } });
    expect(() => assembleLibrary([fixture('a')], { tags })).toThrow(/does not match a question/);
  });
});

describe('keyword targets', () => {
  const keywords = (items: object) => ({ keywords: JSON.stringify({ items }) });
  const withQuestion = () => {
    const f = fixture('a');
    f.files.questions = envelope({ q1: { id: 'q1' } });
    return f;
  };
  it('are kept for a question that exists', () => {
    const record = { questionId: 'q1', kind: 'vocabulary', targets: [{ region: 'passage', text: 'x', occurrence: 1 }] };
    expect(assembleLibrary([withQuestion()], keywords({ q1: record })).keywords.q1).toEqual(record);
    expect(assembleLibrary([withQuestion()]).keywords).toEqual({});
  });
  it('are refused for a question that does not exist or that has no targets', () => {
    expect(() => assembleLibrary([fixture('a')], keywords({ nope: { questionId: 'nope', targets: [{}] } }))).toThrow(
      /do not match a question/,
    );
    expect(() => assembleLibrary([withQuestion()], keywords({ q1: { questionId: 'q1', targets: [] } }))).toThrow(/do not match a question/);
  });
  it.skipIf(!realLibrary)('the real library marks the word-in-context and phrase questions of GregMat and the ETS Verbal book', () => {
    expect(Object.values(library.keywords)).toHaveLength(17);
    expect(
      Object.values(library.keywords)
        .map(k => k.kind)
        .filter(k => k === 'vocabulary'),
    ).toHaveLength(4);
  });
});
