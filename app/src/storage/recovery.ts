// One database makes a backup import atomic across all the record families. Version 2 added the essays store, version 3 the deletion markers that syncing needs, version 4 the IELTS sessions and version 5 the study cards' progress; each upgrade only adds a store, so nothing already saved is touched.
export type Family = 'attempts' | 'exams' | 'drills' | 'essays' | 'ielts' | 'study';
export const FAMILIES: readonly Family[] = ['attempts', 'exams', 'drills', 'essays', 'ielts', 'study'];
/** The store of deletion markers (`engine/sync.ts`): what was deleted here, so a sync deletes it on the other device instead of bringing it back. */
export const MARKERS = 'deleted';
export async function openRecovery(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open('gre-studio-recovery', 5);
    request.onupgradeneeded = () => {
      for (const name of FAMILIES)
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: 'id' });
      if (!request.result.objectStoreNames.contains(MARKERS)) request.result.createObjectStore(MARKERS, { keyPath: 'key' });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error || Error('Recovery storage is unavailable.'));
    request.onblocked = () => reject(Error('Close other Prep Room tabs and retry.'));
  });
}
export async function readRecovered<T>(family: Family, factory?: IDBFactory): Promise<T[]> {
  const db = await openRecovery(factory);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(family, 'readonly'),
        r = tx.objectStore(family).getAll();
      tx.oncomplete = () => resolve(r.result);
      tx.onabort = tx.onerror = () => reject(tx.error || Error('Saved recovery records could not be read.'));
    });
  } finally {
    db.close();
  }
}
export const CHANGED_ELSEWHERE =
  'This was changed in another tab, so the changes made here were not saved. Reload this page to continue from the latest version.';
const FINAL_STATUSES = ['submitted', 'completed', 'finished'];
type Stored = { revision: number; status?: string };

/**
 * What a save does with the copy already stored, given `base`: the revision this tab loaded or last saved (undefined when it never did).
 * A save is accepted only while the stored copy is still that revision. If another tab changed it, finished it or deleted it
 * since, the save is refused, so an older tab can never roll a record back, reopen it or bring it back from deletion.
 */
export function judgeWrite(stored: Stored | undefined, incoming: Stored, base?: number): 'put' | 'skip' | 'refuse' {
  if (!stored) return base === undefined ? 'put' : 'refuse';
  if (JSON.stringify(stored) === JSON.stringify(incoming)) return 'skip';
  if (FINAL_STATUSES.includes(stored.status ?? '')) return 'refuse';
  if (base === undefined) return stored.revision <= incoming.revision ? 'put' : 'skip';
  if (stored.revision !== base) return 'refuse';
  return incoming.revision >= stored.revision ? 'put' : 'skip';
}

/** The revision of each record this tab holds in an editor: set when the tab loads it, and again after each save. One table per database. */
const loaded = new WeakMap<object, Map<string, number>>();
const NO_FACTORY = {};
const table = (factory?: IDBFactory) => {
  const owner = factory ?? NO_FACTORY;
  if (!loaded.has(owner)) loaded.set(owner, new Map());
  return loaded.get(owner)!;
};
export const adopt = (family: Family, rows: { id: string; revision: number }[], factory?: IDBFactory) =>
  rows.forEach(r => table(factory).set(`${family}/${r.id}`, r.revision));
export const baseRevision = (family: Family, id: string, factory?: IDBFactory) => table(factory).get(`${family}/${id}`);
export const forgetRecord = (family: Family, id: string, factory?: IDBFactory) => {
  table(factory).delete(`${family}/${id}`);
};
export const forgetAll = (factory?: IDBFactory) => table(factory).clear();

const newest = <T extends { revision: number }>(a?: T, b?: T) => (!a ? b : !b || a.revision >= b.revision ? a : b);
/** The imported copy of a record, if any: it counts as stored, because a read shows whichever copy is newer. */
export async function readRecoveredRecord<T>(family: Family, id: string, factory?: IDBFactory): Promise<T | undefined> {
  const db = await openRecovery(factory);
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(family, 'readonly'),
        r = tx.objectStore(family).get(id);
      tx.oncomplete = () => resolve(r.result);
      tx.onabort = tx.onerror = () => reject(tx.error || Error('Saved recovery records could not be read.'));
    });
  } finally {
    db.close();
  }
}

/** One guarded save into `store` of `db`. `scope` names whose revision to compare with (the family, or `imported/` plus the family for the recovery copy of a session). `alsoIn` is the imported copy kept in the recovery database, when the record can live in both. */
export async function saveGuarded<T extends Stored & { id: string }>(
  db: IDBDatabase,
  store: string,
  scope: string,
  record: T,
  failure: string,
  factory?: IDBFactory,
  alsoIn?: T,
): Promise<void> {
  const base = table(factory).get(`${scope}/${record.id}`);
  let refused = false,
    wrote = false;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite'),
      objects = tx.objectStore(store),
      r = objects.get(record.id);
    r.onsuccess = () => {
      const verdict = judgeWrite(newest<T>(r.result, alsoIn), record, base);
      if (verdict === 'put') {
        objects.put(record);
        wrote = true;
      } else if (verdict === 'refuse') {
        refused = true;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(refused ? Error(CHANGED_ELSEWHERE) : tx.error || Error(failure));
  });
  if (wrote) table(factory).set(`${scope}/${record.id}`, record.revision);
}
export function mergeRecords<T extends { id: string; revision: number }>(base: T[], recovered: T[]): T[] {
  const records = new Map(recovered.map(r => [r.id, r]));
  for (const r of base) if (!records.has(r.id) || records.get(r.id)!.revision <= r.revision) records.set(r.id, r);
  return [...records.values()];
}
export async function writeRecovered<T extends { id: string; revision: number; status?: string }>(
  family: Family,
  record: T,
  factory?: IDBFactory,
): Promise<void> {
  const db = await openRecovery(factory);
  try {
    await saveGuarded(
      db,
      family,
      family === 'drills' || family === 'essays' || family === 'ielts' || family === 'study' ? family : `imported/${family}`,
      record,
      'Your retry session could not be saved.',
      factory,
    );
  } finally {
    db.close();
  }
}
