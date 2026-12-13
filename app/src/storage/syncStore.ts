import { isDeleted, markerKey, newerRecord, SYNC_FAMILIES, type SyncFamily, type SyncRecord, type SyncState } from '../engine/sync';
import { openDatabase } from './attempts';
import { removeSession, snapshot } from './backups';
import { readMarkers, writeMarkers } from './deleted';
import { openExamDatabase } from './exams';
import { openRecovery } from './recovery';

/** Everything this device would send: its sessions and its deletion markers. */
export async function localState(factory?: IDBFactory): Promise<SyncState> {
  return { records: await snapshot(factory), markers: await readMarkers(factory) };
}

/**
 * Run once on a device before its first sync with this version. A note that says "deleted" about a session that is on the device is left over from a
 * restore made before restores noted "put back" (and, for IELTS, was never sent): it would remove the restored session, so it is turned into "put back".
 */
export async function keepRestored(factory?: IDBFactory): Promise<void> {
  const local = await snapshot(factory),
    markers = new Map((await readMarkers(factory)).map(m => [m.key, m])),
    at = new Date().toISOString();
  await writeMarkers(
    SYNC_FAMILIES.flatMap(family =>
      local[family].flatMap(record => {
        const marker = markers.get(markerKey(family, record.id));
        return marker && isDeleted(record, marker) ? [{ ...marker, deleted: false, at }] : [];
      }),
    ),
    factory,
  );
}

/** Saves `record` in one store unless the copy already there is the one to keep. Decided inside the transaction, so an answer saved a moment ago is never overwritten. */
function keepNewer(db: IDBDatabase, store: string, record: SyncRecord, onlyIfPresent = false): Promise<boolean> {
  return new Promise((resolve, reject) => {
    let wrote = false;
    const tx = db.transaction(store, 'readwrite'),
      objects = tx.objectStore(store),
      r = objects.get(record.id);
    r.onsuccess = () => {
      if (!r.result && onlyIfPresent) return;
      if (newerRecord<SyncRecord>(r.result, record) === record && JSON.stringify(r.result) !== JSON.stringify(record)) {
        objects.put(record);
        wrote = true;
      }
    };
    tx.oncomplete = () => resolve(wrote);
    tx.onabort = tx.onerror = () => reject(tx.error || Error('A synced session could not be saved.'));
  });
}
async function store(family: SyncFamily, record: SyncRecord, factory?: IDBFactory): Promise<boolean> {
  const own = family === 'attempts' ? await openDatabase(factory) : family === 'exams' ? await openExamDatabase(factory) : undefined,
    recovery = await openRecovery(factory);
  try {
    // A practice or timed session lives in its own store; a copy in the imported store is brought up to date too, so the older one never shows.
    if (own) return [await keepNewer(own, family, record), await keepNewer(recovery, family, record, true)].some(Boolean);
    return await keepNewer(recovery, family, record);
  } finally {
    own?.close();
    recovery.close();
  }
}

/** Brings this device in line with the combined state. Returns how many sessions were added, updated or deleted here. */
export async function applySync(merged: SyncState, factory?: IDBFactory): Promise<number> {
  await writeMarkers(merged.markers, factory);
  const local = await snapshot(factory),
    markers = new Map(merged.markers.map(m => [m.key, m]));
  let changed = 0;
  for (const family of SYNC_FAMILIES) {
    for (const record of merged.records[family] ?? []) if (await store(family, record, factory)) changed++;
    for (const record of local[family])
      if (isDeleted(record, markers.get(markerKey(family, record.id)))) {
        await removeSession(family, record.id, factory);
        changed++;
      }
  }
  return changed;
}
