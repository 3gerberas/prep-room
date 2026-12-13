import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { library } from '../src/content/library';
import { createAttempt, transition } from '../src/engine/attempts';
import { createExam, examAction } from '../src/engine/exam';
import { createDrill } from '../src/engine/progress';
import { importPlan, parseBackup, validateBackup, type Backup } from '../src/engine/backup';
import { importBackup, makeBackup, snapshot } from '../src/storage/backups';
import { readAttempts, writeAttempt } from '../src/storage/attempts';
import { writeExam } from '../src/storage/exams';
import { writeRecovered } from '../src/storage/recovery';
import { DrillQueue } from '../src/storage/drillQueue';

const time = '2026-10-28T10:00:00.000Z';
function fixture(): Backup {
  const a = createAttempt('test-1/quant-first', library.version, 'backup-a-test-case-1', time);
  const e = createExam(
    library,
    { testId: 'test-2', routes: { quant: 'hard', verbal: 'easy' }, multiplier: 1.5 },
    Date.parse(time),
    'backup-e-test-case-1',
  );
  const essay = examAction(e, { type: 'essay', stageId: 'writing', text: 'A preserved argument.' }, library, Date.parse(time) + 1000);
  return {
    format: 'gre-studio-backup',
    schemaVersion: 1,
    exportedAt: time,
    datasetVersion: library.version,
    attempts: [a],
    exams: [essay],
    drills: [createDrill([library.sections[a.sectionId].positions[0].id], library, time, 'backup-d-test-case-1')],
    essays: [],
    ielts: [],
    study: [],
  };
}
describe('safe portable backups', () => {
  it('restores all record families into a new browser and exports them consistently', async () => {
    const factory = new IDBFactory(),
      input = fixture();
    expect(await importBackup(parseBackup(JSON.stringify(input), library), library, factory)).toEqual({
      attempts: 1,
      exams: 1,
      drills: 1,
      essays: 0,
      ielts: 0,
      study: 0,
    });
    const copy = await makeBackup(library, factory);
    expect(copy.attempts).toEqual(input.attempts);
    expect(copy.exams).toEqual(input.exams);
    expect(copy.drills).toEqual(input.drills);
    expect(copy.exams[0].stages[0].essay).toBe('A preserved argument.');
    expect(copy.exams[0].stages[0].deadline).toBe(input.exams[0].stages[0].deadline);
  });
  it('keeps local conflicts even if an imported revision is newer, and repeated imports are idempotent', async () => {
    const f = new IDBFactory(),
      backup = fixture();
    await writeAttempt(backup.attempts[0], f);
    const newer = structuredClone(backup);
    newer.attempts[0].revision = 99;
    expect(importPlan(newer, await snapshot(f), library.version)[0]).toMatchObject({ add: 0, conflicts: 1 });
    await importBackup(newer, library, f);
    expect((await readAttempts(f))[0].revision).toBe(0);
    expect(await importBackup(newer, library, f)).toEqual({ attempts: 0, exams: 0, drills: 0, essays: 0, ielts: 0, study: 0 });
  });
  it('merges edits to imported sessions using their latest committed revision', async () => {
    const f = new IDBFactory(),
      b = fixture();
    await importBackup(b, library, f);
    const edited = transition(b.attempts[0], { type: 'navigate', index: 3 });
    await writeAttempt(edited, f);
    expect((await readAttempts(f))[0].currentIndex).toBe(3);
    await writeAttempt(b.attempts[0], f);
    expect((await readAttempts(f))[0].currentIndex).toBe(3);
  });
  it('rolls back every family if the import transaction aborts midway', async () => {
    const f = new IDBFactory(),
      b = fixture(),
      original = IDBObjectStore.prototype.add;
    const spy = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['add']>
    ) {
      const request = original.apply(this, args);
      if (this.name === 'exams') this.transaction.abort();
      return request;
    });
    try {
      await expect(importBackup(b, library, f)).rejects.toBeDefined();
    } finally {
      spy.mockRestore();
    }
    expect(await snapshot(f)).toEqual({ attempts: [], exams: [], drills: [], essays: [], ielts: [], study: [] });
  });
  it('preserves foreign-version records without interpreting them as current content', async () => {
    const f = new IDBFactory(),
      b = fixture();
    b.attempts[0].datasetVersion = 'older-library';
    b.attempts[0].sectionId = 'retired-section';
    expect(importPlan(b, { attempts: [], exams: [], drills: [] }, library.version)[0].mismatches).toBe(1);
    await importBackup(b, library, f);
    expect((await makeBackup(library, f)).attempts[0].sectionId).toBe('retired-section');
  });
  it('rejects invalid files, duplicate records, invalid routes, out-of-section responses and unsafe JSON', () => {
    const b = fixture();
    for (const invalid of ['not json', '{"__proto__":{}}', JSON.stringify({ ...b, schemaVersion: 9 })])
      expect(() => parseBackup(invalid, library)).toThrow();
    expect(() => validateBackup({ ...b, attempts: [...b.attempts, ...b.attempts] }, library)).toThrow('Duplicate');
    const wrong = structuredClone(b);
    wrong.attempts[0].responses['outside'] = { kind: 'choices', selected: ['choice-1'] };
    expect(() => validateBackup(wrong, library)).toThrow('outside');
    const routes = structuredClone(b);
    routes.exams[0].routes!.quant = 'easy';
    expect(() => validateBackup(routes, library)).toThrow('routes');
    const number = structuredClone(b);
    number.attempts[0].revision = NaN;
    expect(() => validateBackup(number, library)).toThrow();
  });
  it('retains legitimate invalid numeric text for correction and strips unexpected fields', () => {
    const b = fixture();
    b.attempts = [createAttempt('test-2/quant-second-easy', library.version, 'fraction-test-case-id-1', time)];
    const p = library.sections['test-2/quant-second-easy'].positions[10];
    b.attempts[0].responses[p.id] = { kind: 'numeric', values: ['bad', '0'] };
    const clean = validateBackup({ ...b, injectedHtml: '<script>bad</script>' }, library);
    expect(clean.attempts[0].responses[p.id]).toEqual({ kind: 'numeric', values: ['bad', '0'] });
    expect('injectedHtml' in clean).toBe(false);
  });
  it('backs up existing base-database exams and separately stored retry records', async () => {
    const f = new IDBFactory(),
      b = fixture();
    await writeExam(b.exams[0], f);
    await writeRecovered('drills', b.drills[0], f);
    const saved = await makeBackup(library, f);
    expect(saved.exams).toHaveLength(1);
    expect(saved.drills).toHaveLength(1);
  });
  it('retains failed retry saves, then retries the latest revision', async () => {
    let fail = true;
    const saved: number[] = [],
      states: string[] = [];
    const queue = new DrillQueue(
      s => states.push(s.status),
      async d => {
        if (fail) throw Error('Failed');
        saved.push(d.revision);
      },
    );
    const d = fixture().drills[0];
    queue.enqueue(d);
    await Promise.resolve();
    await Promise.resolve();
    expect(states.at(-1)).toBe('error');
    expect(queue.pending).toBe(true);
    queue.enqueue({ ...d, revision: 1 });
    fail = false;
    queue.retry();
    await Promise.resolve();
    await Promise.resolve();
    expect(saved).toEqual([1]);
    expect(queue.pending).toBe(false);
  });
});
