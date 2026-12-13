import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { library as full, sectionName } from '../src/content/library';
import { routeOnly } from './routeOnly';
import type { Response } from '../src/content/types';
import { createAttempt, transition } from '../src/engine/attempts';
import { importPlan, parseBackup } from '../src/engine/backup';
import { grade } from '../src/engine/grading';
import { buildPools } from '../src/engine/pools';
import { createDrill, observations, retryCandidates } from '../src/engine/progress';
import { secondSectionFor } from '../src/engine/routing';
import { poolStats } from '../src/engine/sets';
import { versionOfPositions, versionOfSection } from '../src/engine/versions';
import { importBackup, makeBackup, snapshot } from '../src/storage/backups';
import { strandedSessions } from '../src/offline/stranded';

const library = routeOnly(full);
const sections = Object.values(library.sections).filter(s => s.sourceId === 'ets-quant');
const version = library.sources['ets-quant'].version;
describe('ETS Quant book import', () => {
  it('contains all 150 exercises in seven ordered sets, without inventing a full exam or ratings', () => {
    expect(sections.map(s => s.positions.length)).toEqual([19, 17, 13, 26, 25, 25, 25]);
    expect(sections.every(s => s.kind === 'practice_set' && !s.testId && s.durationSeconds === null)).toBe(true);
    expect(Object.values(library.tests).every(t => t.sourceId === 'gregmat' || t.sourceId.startsWith('ets-official-guide'))).toBe(true); // the only book with a full test is the Official Guide
    for (const s of sections) {
      expect(sectionName(s)).toBe('Quantitative · Book Practice');
      expect(secondSectionFor(s, s.positions.length, s.positions.length, library)).toBeUndefined();
      expect(s.positions.map(p => p.number)).toEqual(s.positions.map((_, i) => i + 1));
      for (const p of s.positions) {
        const q = library.questions[p.questionId];
        expect(library.tags[q.id].tier).toBeNull();
        expect(q.provenance?.question).toBe(p.number);
        expect(q.provenance!.pdfPage - q.provenance!.printedPage!).toBe(14);
        expect(library.explanations[p.explanationId].content.html).toContain('Surrounding solutions');
      }
    }
  });
  it('grades every published answer, rejects missing and partial answers, and compares fractions exactly', () => {
    const types: Record<string, number> = {};
    for (const s of sections)
      for (const p of s.positions) {
        const q = library.questions[p.questionId],
          key = library.answers[q.id];
        types[q.type] = (types[q.type] ?? 0) + 1;
        const correct: Response =
          q.type === 'numeric_entry' ? { kind: 'numeric', values: key.capturedValues! } : { kind: 'choices', selected: key.choiceIds! };
        expect(grade(q, key, correct).correct, q.id).toBe(true);
        expect(grade(q, key, undefined).correct, q.id).toBe(false);
        if (q.type === 'multiple_select' && key.choiceIds!.length > 1)
          expect(grade(q, key, { kind: 'choices', selected: key.choiceIds!.slice(1) }).correct, q.id).toBe(false);
      }
    expect(types).toEqual({ quantitative_comparison: 52, single_select: 66, multiple_select: 17, numeric_entry: 15 });
    const q = library.questions['ets-quant/mixed-2/q20'],
      key = library.answers[q.id];
    expect(grade(q, key, { kind: 'numeric', values: ['10', '4'] }).correct).toBe(true);
    expect(grade(q, key, { kind: 'numeric', values: ['5', '0'] }).status).toBe('invalid');
    expect(grade(q, key, { kind: 'numeric', values: ['5', '3'] }).correct).toBe(false);
  });
  it('preserves the six shared charts for all their positions', () => {
    const refs = sections
      .flatMap(s => s.positions)
      .map(p => library.questions[p.questionId])
      .filter(q => q.passageIds.length);
    expect(refs).toHaveLength(23);
    expect(new Set(refs.flatMap(q => q.passageIds)).size).toBe(6);
    for (const q of refs) expect(library.passages[q.passageIds[0]].content.html).toMatch(/<(?:img|table)\b/);
  });
  it('isolates source pools and their accuracy, while supporting mixed-source sets', () => {
    const ets = buildPools(library, 'ets-quant'),
      greg = buildPools(library, 'gregmat'),
      all = buildPools(library);
    expect(ets.quant.unrated).toHaveLength(150);
    expect(ets.verbal.unrated).toHaveLength(0);
    expect(greg.quant.unrated).toHaveLength(36);
    expect(buildPools(library, 'ets-official-guide').quant.unrated).toHaveLength(50);
    expect(all.quant.unrated).toHaveLength(186 + 50 + 50 + buildPools(library, 'gregmat-quizzes').quant.unrated.length);
    let a = createAttempt(sections[0].id, version);
    const p = sections[0].positions[0];
    a = transition(a, { type: 'answer', positionId: p.id, response: { kind: 'choices', selected: ['B'] } });
    a = transition(a, { type: 'submit' });
    const rows = observations([a], [], [], library);
    expect(rows[0].testId).toBe('ets-quant');
    expect(rows[0].difficulty).toBe('book');
    expect(poolStats(library, greg, rows).quant.unrated.responses).toBe(0);
    expect(poolStats(library, ets, rows).quant.unrated).toEqual({ total: 150, seen: 1, responses: 19, correct: 1 });
    expect(retryCandidates(rows, 'unanswered')).toHaveLength(18);
    const mixed = [p.id, library.sections['test-1/quant-first'].positions[0].id];
    expect(versionOfPositions(library, mixed)).toBe([version, library.version].sort().join('+'));
    expect(
      strandedSessions(
        { attempts: [], exams: [], drills: [createDrill(mixed, library)] },
        library,
        [version, library.version],
        ['changed-by-update'],
      ),
    ).toHaveLength(1);
  });
  it('round-trips book attempts and mixed-source retries without flagging either as a foreign library', async () => {
    const f = new IDBFactory(),
      s = sections[0],
      p = s.positions[0];
    let a = createAttempt(s.id, versionOfSection(library, s.id)!);
    a = transition(transition(a, { type: 'answer', positionId: p.id, response: { kind: 'choices', selected: ['B'] } }), {
      type: 'mark',
      positionId: p.id,
    });
    const d = createDrill([p.id, library.sections['test-1/quant-first'].positions[0].id], library);
    const b = parseBackup(
      JSON.stringify({
        format: 'gre-studio-backup',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        datasetVersion: library.version,
        attempts: [a],
        exams: [],
        drills: [d],
      }),
      library,
    );
    expect(importPlan(b, { attempts: [], exams: [], drills: [] }, library).every(r => r.mismatches === 0)).toBe(true);
    await importBackup(b, library, f);
    const copy = await makeBackup(library, f);
    expect(copy.attempts).toEqual([a]);
    expect(copy.drills).toEqual([d]);
    expect(importPlan(copy, await snapshot(f), library).map(r => r.conflicts)).toEqual([1, 0, 1, 0, 0, 0]);
  });
});
