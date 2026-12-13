import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { parseBackup, validateBackup } from '../src/engine/backup';
import { createEssay, transitionEssay, type Essay } from '../src/engine/essays';
import { clearSessions, deleteSession, importBackup, makeBackup, restoreSession, snapshot } from '../src/storage/backups';
import { readEssays, writeEssay } from '../src/storage/essays';
import { openRecovery } from '../src/storage/recovery';

const T0 = Date.parse('2026-11-09T10:00:00Z');
const essay = (id: string, text = 'My argument.', timed = false): Essay =>
  transitionEssay(
    createEssay({ id, promptId: null, task: 'issue', origin: 'My Own Prompt', promptText: 'Some prompt.', timed }, T0),
    { type: 'write', text },
    T0 + 1000,
  );

describe('saved essays', () => {
  it('are saved and read back newest first, and an older save never overwrites a newer one', async () => {
    const f = new IDBFactory();
    await writeEssay(essay('a'), f);
    await writeEssay(transitionEssay(essay('b'), { type: 'write', text: 'Later text' }, T0 + 9000), f);
    await writeEssay(essay('b', 'Stale'), f); // revision 1 is older than the saved revision 2
    const rows = await readEssays(f);
    expect(rows.map(r => r.id)).toEqual(['b', 'a']);
    expect(rows[0].text).toBe('Later text');
  });
  it('travel in a backup, are added once on import, and a backup made before essays existed still loads', async () => {
    const source = new IDBFactory(),
      target = new IDBFactory();
    await writeEssay(essay('a'), source);
    await writeEssay(transitionEssay(essay('b', 'Done'), { type: 'finish' }, T0 + 2000), source);
    const backup = await makeBackup(library, source);
    expect(backup.essays.map(e => e.id).sort()).toEqual(['a', 'b']);
    const parsed = parseBackup(JSON.stringify(backup), library);
    expect((await importBackup(parsed, library, target)).essays).toBe(2);
    expect((await importBackup(parsed, library, target)).essays).toBe(0);
    expect((await snapshot(target)).essays.map(e => [e.id, e.status]).sort()).toEqual([
      ['a', 'writing'],
      ['b', 'finished'],
    ]);
    const { essays, ...old } = backup;
    expect(essays).toHaveLength(2);
    expect(validateBackup(old, library).essays).toEqual([]);
  });
  it('are refused in a backup when malformed, duplicated or with an inconsistent clock', async () => {
    const f = new IDBFactory();
    await writeEssay(essay('a', 'x', true), f);
    const backup = await makeBackup(library, f),
      good = backup.essays[0];
    expect(() => validateBackup({ ...backup, essays: [{ ...good, task: 'poem' }] }, library)).toThrow(/essay/i);
    expect(() => validateBackup({ ...backup, essays: [good, good] }, library)).toThrow(/Duplicate IDs in essays/);
    expect(() => validateBackup({ ...backup, essays: [{ ...good, deadline: good.deadline! + 5000 }] }, library)).toThrow(/clock/);
    expect(() => validateBackup({ ...backup, essays: 'no' }, library)).toThrow(/Invalid essays list/);
  });
  it('are cleared by a reset of an exported backup, restored from it, and can be deleted and put back', async () => {
    const f = new IDBFactory();
    await writeEssay(essay('a'), f);
    const backup = await makeBackup(library, f);
    await clearSessions(backup, library, f);
    expect((await snapshot(f)).essays).toEqual([]);
    await importBackup(backup, library, f);
    expect((await readEssays(f)).map(e => e.id)).toEqual(['a']);
    const before = (await readEssays(f))[0];
    await deleteSession('essays', 'a', f);
    expect(await readEssays(f)).toEqual([]);
    await restoreSession('essays', before, f);
    expect(await readEssays(f)).toEqual([before]);
  });
  it('are refused by a reset when they changed after the backup was made', async () => {
    const f = new IDBFactory();
    await writeEssay(essay('a'), f);
    const backup = await makeBackup(library, f);
    await writeEssay(transitionEssay(essay('a'), { type: 'write', text: 'Edited since' }, T0 + 5000), f);
    await expect(clearSessions(backup, library, f)).rejects.toThrow(/Progress changed since export/);
  });
});

describe('the recovery database upgrade from version 1', () => {
  it('adds the essays store and keeps every record already saved', async () => {
    const f = new IDBFactory();
    const v1 = await new Promise<IDBDatabase>((ok, no) => {
      const r = f.open('gre-studio-recovery', 1);
      r.onupgradeneeded = () => {
        for (const n of ['attempts', 'exams', 'drills']) r.result.createObjectStore(n, { keyPath: 'id' });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    await new Promise<void>((ok, no) => {
      const tx = v1.transaction('drills', 'readwrite');
      tx.objectStore('drills').put({ id: 'old-set', revision: 3, note: 'saved before essays' });
      tx.oncomplete = () => ok();
      tx.onerror = () => no(tx.error);
    });
    v1.close();
    const v2 = await openRecovery(f);
    expect([...v2.objectStoreNames].sort()).toEqual(['attempts', 'deleted', 'drills', 'essays', 'exams', 'ielts', 'study']);
    const kept = await new Promise<any>(ok => {
      const r = v2.transaction('drills').objectStore('drills').get('old-set');
      r.onsuccess = () => ok(r.result);
    });
    expect(kept).toEqual({ id: 'old-set', revision: 3, note: 'saved before essays' });
    v2.close();
    await writeEssay(essay('a'), f);
    expect((await readEssays(f)).map(e => e.id)).toEqual(['a']);
  });
});
