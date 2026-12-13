import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { drillTitle } from '../src/content/drillTitle';
import { displayTitle } from '../src/content/labels';
import { parseBackup, validateBackup, type Backup } from '../src/engine/backup';
import { createDrill, isDrill, type DrillOrigin, type SetPlan } from '../src/engine/progress';
import { sessionRows } from '../src/engine/sessions';
import { importBackup, makeBackup } from '../src/storage/backups';

const time = '2026-11-01T10:00:00.000Z';
const section = Object.values(library.sections).find(s => s.sourceId === 'ets-verbal')!;
const ids = section.positions.slice(0, 2).map(p => p.id);
const plan: SetPlan = { subject: 'verbal', tier: 'easy', topic: null };
const origin: DrillOrigin = { kind: 'random', choice: 'ets-verbal' };
const make = (
  extra: Parameters<typeof createDrill>[4],
  id: `${string}-${string}-${string}-${string}-${string}` = 'aaaaaaaa-0000-0000-0000-000000000001',
) => createDrill(ids, library, time, id, extra);
const backupOf = (...drills: ReturnType<typeof make>[]): Backup => ({
  format: 'gre-studio-backup',
  schemaVersion: 1,
  exportedAt: time,
  datasetVersion: library.version,
  attempts: [],
  exams: [],
  drills,
  essays: [],
  ielts: [],
  study: [],
});

describe('set names built from what the set was made from', () => {
  it('survive export, import, restore and validation unchanged', async () => {
    const random = make({ title: 'T', plan, origin }),
      shuffled = make(
        { title: 'S', plan, origin: { kind: 'section', choice: 'ets-verbal', shuffled: true, sectionId: section.id } },
        'aaaaaaaa-0000-0000-0000-000000000002',
      );
    const input = backupOf(random, shuffled),
      factory = new IDBFactory();
    expect(validateBackup(input, library).drills).toEqual(input.drills);
    expect(await importBackup(parseBackup(JSON.stringify(input), library), library, factory)).toEqual({
      attempts: 0,
      exams: 0,
      drills: 2,
      essays: 0,
      ielts: 0,
      study: 0,
    });
    const copy = await makeBackup(library, factory);
    expect(copy.drills.find(d => d.id === random.id)!.origin).toEqual(origin);
    expect(copy.drills.find(d => d.id === shuffled.id)!.origin).toEqual(shuffled.origin);
  });
  it('leave an old record without origin valid and shown through the old-wording patch', () => {
    const old = make({ title: 'ETS Verbal book · Verbal · Easy · Text completion', plan });
    expect('origin' in old).toBe(false);
    expect(isDrill(old)).toBe(true);
    expect(validateBackup(backupOf(old), library).drills[0]).toEqual(old);
    expect(drillTitle(old, library)).toBe(displayTitle(old.title));
    expect(drillTitle(old, library)).toBe('ETS Verbal Book · Verbal · Easy · Text Completion');
  });
  it('follow current labels even when the stored text is old', () => {
    const d = make({ title: 'ETS Verbal book · Verbal · Easy', plan, origin });
    expect(drillTitle(d, library)).toBe('ETS Verbal Book · Verbal · Easy');
    expect(sessionRows({ attempts: [], exams: [], drills: [d] }, library)[0].title).toBe('ETS Verbal Book · Verbal · Easy');
    expect(d.title).toBe('ETS Verbal book · Verbal · Easy');
  });
  it('name the other random-pick sources and a shuffled section', () => {
    expect(drillTitle(make({ plan, origin: { kind: 'random', choice: 'gregmat' } }), library)).toBe('Verbal · Easy');
    expect(drillTitle(make({ plan, origin: { kind: 'random', choice: '' } }), library)).toBe('All Sources · Verbal · Easy');
    const d = make({ title: 'old text', plan, origin: { kind: 'section', choice: '', shuffled: true, sectionId: section.id } });
    expect(drillTitle(d, library)).toBe(`${section.title} (Shuffled)`);
  });
  it('fall back to the stored text when the section is not in this library', () => {
    const d = make({
      title: 'ETS Verbal book (shuffled)',
      plan,
      origin: { kind: 'section', choice: '', shuffled: true, sectionId: 'gone/section' },
    });
    expect(drillTitle(d, library)).toBe('ETS Verbal Book (Shuffled)');
  });
  it('reject an invalid origin in a backup', () => {
    const bad: unknown[] = [
      { kind: 'other', choice: 'x' },
      { kind: 'random', choice: 5 },
      { kind: 'random', choice: 'x'.repeat(5000) },
      { kind: 'random', choice: 'x', shuffled: 'yes' },
      { kind: 'section', choice: 'x' },
      { kind: 'section', choice: 'x', sectionId: 'y'.repeat(5000) },
      'text',
      null,
    ];
    for (const o of bad) {
      const d = { ...make({ plan, origin }), origin: o as DrillOrigin };
      expect(isDrill(d), JSON.stringify(o)?.slice(0, 60)).toBe(false);
      expect(() => validateBackup(backupOf(d), library)).toThrow('malformed');
    }
  });
});
