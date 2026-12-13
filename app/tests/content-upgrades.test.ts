import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { responseContract } from '../src/content/responseContract';
import { assembleLibrary, COLLECTIONS, type Collection, type SourceDefinition } from '../src/content/assemble';
import { createAttempt, transition } from '../src/engine/attempts';
import { importPlan, parseBackup } from '../src/engine/backup';
import { compatibleDrill, createDrill, observations } from '../src/engine/progress';
import { currentVersions, isCurrent, matchesVersion, versionOfPositions } from '../src/engine/versions';
import { strandedSessions } from '../src/offline/stranded';
import { importBackup, makeBackup } from '../src/storage/backups';
import { contentFile } from './realLibrary';

const root = resolve(import.meta.dirname, '../..');
const aliases = JSON.parse(readFileSync(contentFile('meta/compatible-versions.json'), 'utf8'));
const plan = JSON.parse(readFileSync(contentFile('upgrades/promotion.json'), 'utf8'));
const mixed = JSON.parse(readFileSync(contentFile('upgrades/promotion-mixed.json'), 'utf8'));
const old = plan.fromVersion as string,
  current = library.sources['ets-quant'].version;
const p = library.sections['ets-quant/arithmetic'].positions;
const fixture = () => {
  let a = createAttempt('ets-quant/arithmetic', old);
  a = transition(a, { type: 'answer', positionId: p[0].id, response: { kind: 'choices', selected: ['B'] } });
  a = transition(a, { type: 'mark', positionId: p[0].id });
  return transition(a, { type: 'navigate', index: 1 });
};

describe('reviewed presentation-only content upgrades', () => {
  it('recognizes only the reviewed old ETS versions and the earlier Arithmetic preview', () => {
    expect(current).toBe(mixed.toVersion);
    expect(current).not.toBe(old);
    const quant = Object.keys(aliases.items).filter(v => aliases.items[v].sourceId === 'ets-quant');
    expect(
      Object.keys(library.compatibleVersions!)
        .filter(v => quant.includes(v))
        .sort(),
    ).toEqual([old, mixed.fromVersion, ...quant.filter(v => v !== old && v !== mixed.fromVersion)].sort());
    expect(quant).toHaveLength(3);
    for (const section of ['ets-quant/mixed-1', 'ets-quant/mixed-2', 'ets-quant/mixed-3'])
      for (const version of [old, plan.toVersion, current]) expect(isCurrent(library, { datasetVersion: version }, section)).toBe(true);
    for (const version of quant) expect(isCurrent(library, { datasetVersion: version }, 'ets-quant/arithmetic')).toBe(true);
    expect(isCurrent(library, { datasetVersion: 'unreviewed-version' }, 'ets-quant/arithmetic')).toBe(false);
    expect(isCurrent(library, { datasetVersion: old }, 'test-1/quant-first')).toBe(false);
    expect(isCurrent(library, { datasetVersion: library.version }, 'test-1/quant-first')).toBe(true);
  });
  it('keeps old practice responses, marks, navigation and version unchanged through portable backup restore', async () => {
    const a = fixture(),
      before = structuredClone(a),
      f = new IDBFactory();
    const backup = parseBackup(
      JSON.stringify({
        format: 'gre-studio-backup',
        schemaVersion: 1,
        exportedAt: a.updatedAt,
        datasetVersion: library.version,
        attempts: [a],
        exams: [],
        drills: [],
      }),
      library,
    );
    expect(importPlan(backup, { attempts: [], exams: [], drills: [] }, library)[0].mismatches).toBe(0);
    await importBackup(backup, library, f);
    const copy = await makeBackup(library, f);
    expect(copy.attempts[0]).toEqual(before);
    expect(copy.attempts[0].datasetVersion).toBe(old);
    const done = transition(copy.attempts[0], { type: 'submit' });
    expect(observations([done], [], [], library)).toHaveLength(19);
    expect(observations([done], [], [], library)[0].correct).toBe(true);
    expect(a).toEqual(before);
  });
  it('preserves mixed-source retry versions, clocks and compatibility without changing any answers', () => {
    const ids = [p[0].id, library.sections['test-1/quant-first'].positions[0].id];
    const d = createDrill(ids, library, '2026-10-29T12:00:00.000Z', undefined, {
      clock: { durationSeconds: 600, startedAt: 1000, deadline: 601000 },
    });
    d.datasetVersion = [old, library.version].sort().join('+');
    d.responses[p[0].id] = { kind: 'choices', selected: ['B'] };
    expect(compatibleDrill(d, library)).toBe(true);
    expect(matchesVersion(library, d.datasetVersion, versionOfPositions(library, ids))).toBe(true);
    expect(
      strandedSessions({ attempts: [], exams: [], drills: [d] }, library, currentVersions(library), ['changed-by-update']),
    ).toHaveLength(1);
    expect(strandedSessions({ attempts: [], exams: [], drills: [d] }, library, currentVersions(library), currentVersions(library))).toEqual(
      [],
    );
    const b = parseBackup(
      JSON.stringify({
        format: 'gre-studio-backup',
        schemaVersion: 1,
        exportedAt: d.updatedAt,
        datasetVersion: library.version,
        attempts: [],
        exams: [],
        drills: [d],
      }),
      library,
    );
    expect(b.drills[0]).toEqual(d);
    expect(importPlan(b, { attempts: [], exams: [], drills: [] }, library)[2].mismatches).toBe(0);
  });
  it('still rejects invalid old-version response IDs rather than skipping current-content validation', () => {
    const a = fixture();
    a.responses.outside = { kind: 'choices', selected: ['B'] };
    expect(() =>
      parseBackup(
        JSON.stringify({
          format: 'gre-studio-backup',
          schemaVersion: 1,
          exportedAt: a.updatedAt,
          datasetVersion: library.version,
          attempts: [a],
          exams: [],
          drills: [],
        }),
        library,
      ),
    ).toThrow(/outside/);
  });
  it('refuses stale compatibility metadata or a changed answer/response contract at build time', () => {
    const definitions = Object.values(JSON.parse(readFileSync(contentFile('meta/sources.json'), 'utf8')).items) as SourceDefinition[];
    const sources = definitions.map(definition => ({
      definition,
      files: Object.fromEntries(COLLECTIONS.map(n => [n, readFileSync(resolve(root, definition.dataRoot, n + '.json'), 'utf8')])) as Record<
        Collection,
        string
      >,
    }));
    const bad = structuredClone(aliases);
    bad.items[old].responseContractSha256 = '0'.repeat(64);
    expect(() => assembleLibrary(sources, { compatibleVersions: JSON.stringify(bad) })).toThrow(/Unverified/);
    const stale = structuredClone(aliases);
    stale.items[old].toVersion = old;
    expect(() => assembleLibrary(sources, { compatibleVersions: JSON.stringify(stale) })).toThrow(/Unverified/);
    const changed = structuredClone(sources),
      ets = changed.find(s => s.definition.id === 'ets-quant')!;
    const keys = JSON.parse(ets.files.answers);
    keys.items[p[0].questionId].choiceIds = ['A'];
    ets.files.answers = JSON.stringify(keys);
    expect(() => assembleLibrary(changed, { compatibleVersions: JSON.stringify(aliases) })).toThrow(/Unverified/);
  });
});

describe('additive content upgrades (a source that only gained sections)', () => {
  const definitions = Object.values(JSON.parse(readFileSync(contentFile('meta/sources.json'), 'utf8')).items) as SourceDefinition[];
  const sources = definitions.map(definition => ({
    definition,
    files: Object.fromEntries(COLLECTIONS.map(n => [n, readFileSync(resolve(root, definition.dataRoot, n + '.json'), 'utf8')])) as Record<
      Collection,
      string
    >,
  }));
  const book = 'ets-verbal',
    oldSections = ['ets-verbal/text-completion-1'],
    hex = (c: string) => c.repeat(64);
  const alias = (over: object) =>
    JSON.stringify({
      items: {
        [hex('a')]: {
          sourceId: book,
          fromVersion: hex('a'),
          toVersion: library.sources[book].version,
          reason: 'reviewed_presentation_only',
          responseContractSha256: responseContract(library, book, oldSections),
          sectionIds: oldSections,
          questionIds: [],
          ...over,
        },
      },
    });
  it('accepts an old version when only the sections it had are proven unchanged', () => {
    expect(assembleLibrary(sources, { compatibleVersions: alias({}) }).compatibleVersions![hex('a')]).toBe(library.sources[book].version);
  });
  it('refuses it when the proof covers the whole source, a different set of sections, or none', () => {
    expect(() => assembleLibrary(sources, { compatibleVersions: alias({ sectionIds: undefined }) })).toThrow(/Unverified/);
    expect(() => assembleLibrary(sources, { compatibleVersions: alias({ sectionIds: ['ets-verbal/text-completion-2'] }) })).toThrow(
      /Unverified/,
    );
    expect(() => assembleLibrary(sources, { compatibleVersions: alias({ responseContractSha256: hex('0') }) })).toThrow(/Unverified/);
  });
});

describe('the ETS Verbal book gaining a chapter', () => {
  it('keeps a session saved before Sentence Equivalence was added usable for Text Completion', () => {
    const early = Object.entries(aliases.items).find(([, a]: [string, any]) => a.sourceId === 'ets-verbal')!;
    expect(early[1]).toMatchObject({ toVersion: library.sources['ets-verbal'].version });
    for (const n of [1, 2, 3]) expect(isCurrent(library, { datasetVersion: early[0] }, `ets-verbal/text-completion-${n}`)).toBe(true);
    expect(isCurrent(library, { datasetVersion: early[0] }, 'test-1/quant-first')).toBe(false);
  });
});
