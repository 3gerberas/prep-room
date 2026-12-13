import { openDatabase, readAttempts, writeAttempt } from './attempts';
import { openExamDatabase, readExams, writeExam } from './exams';
import { readEssays } from './essays';
import { readIeltsSessions } from './ieltsSessions';
import { readCardProgress } from './study';
import { FAMILIES, MARKERS, forgetAll, forgetRecord, openRecovery, readRecovered, writeRecovered, type Family } from './recovery';
import { noteDeleted } from './deleted';
import { markerKey } from '../engine/sync';
import type { Library } from '../content/types';
import { isDrill, type Drill } from '../engine/progress';
import { validateBackup, type Backup } from '../engine/backup';

export async function readDrills(factory?: IDBFactory): Promise<Drill[]> {
  const rows = await readRecovered<Drill>('drills', factory);
  if (!rows.every(isDrill)) throw Error('A retry session could not be read. Existing data is preserved.');
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export async function snapshot(factory?: IDBFactory) {
  const [attempts, exams, drills, essays, ielts, study] = await Promise.all([
    readAttempts(factory),
    readExams(factory),
    readDrills(factory),
    readEssays(factory),
    readIeltsSessions(factory),
    readCardProgress(factory),
  ]);
  return { attempts, exams, drills, essays, ielts, study };
}
export async function makeBackup(data: Library, factory?: IDBFactory): Promise<Backup> {
  return validateBackup(
    {
      format: 'gre-studio-backup',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      datasetVersion: data.version,
      ...(await snapshot(factory)),
    },
    data,
  );
}
export async function importBackup(input: Backup, data: Library, factory?: IDBFactory): Promise<Record<Family, number>> {
  const backup = validateBackup(input, data),
    existing = await snapshot(factory);
  const db = await openRecovery(factory),
    counts = { attempts: 0, exams: 0, drills: 0, essays: 0, ielts: 0, study: 0 };
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([...FAMILIES, MARKERS], 'readwrite'),
        at = new Date().toISOString();
      for (const family of FAMILIES) {
        const ids = new Set(existing[family].map(r => r.id)),
          store = tx.objectStore(family);
        for (const record of backup[family])
          if (!ids.has(record.id)) {
            const request = store.get(record.id);
            // Noted as put back, as an Undo is: an older note of its deletion would otherwise remove it again at the next sync.
            request.onsuccess = () => {
              if (!request.result) {
                store.add(record);
                counts[family]++;
                tx.objectStore(MARKERS).put({ key: markerKey(family, record.id), revision: record.revision, deleted: false, at });
              }
            };
          }
      }
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error || Error('Import failed. No records from this import were committed.'));
    });
  } finally {
    db.close();
  }
  return counts;
}

/** Clear all storage layers only when the exported backup still matches current progress. */
export async function clearSessions(backup: Backup, data: Library, factory?: IDBFactory): Promise<void> {
  const verified = validateBackup(backup, data),
    current = await makeBackup(data, factory);
  const records = (b: Pick<Backup, 'attempts' | 'exams' | 'drills' | 'essays' | 'ielts' | 'study'>) =>
    JSON.stringify(FAMILIES.map(f => [...b[f]].sort((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id))));
  if (records(verified) !== records(current)) throw Error('Progress changed since export. Export a fresh backup before clearing sessions.');
  const databases: IDBDatabase[] = [];
  try {
    for (const open of [openDatabase, openExamDatabase, openRecovery]) databases.push(await open(factory));
    const at = new Date().toISOString();
    for (const db of databases)
      await new Promise<void>((resolve, reject) => {
        const stores = [...db.objectStoreNames],
          tx = db.transaction(stores, 'readwrite');
        for (const store of stores) if (store !== MARKERS) tx.objectStore(store).clear();
        // Every cleared session is noted as deleted, so a sync clears it on the other device instead of bringing it back.
        if (stores.includes(MARKERS))
          for (const family of FAMILIES)
            for (const r of current[family])
              tx.objectStore(MARKERS).put({ key: markerKey(family, r.id), revision: r.revision, deleted: true, at });
        tx.oncomplete = () => resolve();
        tx.onabort = tx.onerror = () => reject(tx.error || Error('Reset could not finish. Restore your exported backup before retrying.'));
      });
  } finally {
    databases.forEach(db => db.close());
  }
  forgetAll(factory);
}

/** Deletes one saved session and notes the deletion, so a sync deletes it on the other device too. */
export async function deleteSession(family: Family, id: string, factory?: IDBFactory): Promise<void> {
  const record = (await snapshot(factory))[family].find(r => r.id === id);
  if (record) await noteDeleted(family, id, record.revision, true, factory);
  await removeSession(family, id, factory);
}
/** Removes one saved session from every place it can be stored: its own store and the recovery copy that imports and practice sets use. */
export async function removeSession(family: Family, id: string, factory?: IDBFactory): Promise<void> {
  const own = family === 'attempts' ? openDatabase : family === 'exams' ? openExamDatabase : undefined,
    databases: IDBDatabase[] = [];
  try {
    if (own) databases.push(await own(factory));
    databases.push(await openRecovery(factory));
    for (const db of databases)
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(family, 'readwrite');
        tx.objectStore(family).delete(id);
        tx.oncomplete = () => resolve();
        tx.onabort = tx.onerror = () => reject(tx.error || Error('The session could not be deleted. Nothing was removed.'));
      });
    forgetRecord(family, id, factory);
  } finally {
    databases.forEach(db => db.close());
  }
}

/** Puts a deleted session back exactly as it was (the Undo after a delete). */
export async function restoreSession(
  family: Family,
  record: Backup['attempts'][number] | Backup['exams'][number] | Backup['essays'][number] | Backup['ielts'][number] | Drill,
  factory?: IDBFactory,
): Promise<void> {
  if (family === 'attempts') await writeAttempt(record as Backup['attempts'][number], factory);
  else if (family === 'exams') await writeExam(record as Backup['exams'][number], factory);
  else if (family === 'essays') await writeRecovered('essays', record as Backup['essays'][number], factory);
  else if (family === 'ielts') await writeRecovered('ielts', record as Backup['ielts'][number], factory);
  else await writeRecovered('drills', record as Drill, factory);
  await noteDeleted(family, record.id, record.revision, false, factory);
}
