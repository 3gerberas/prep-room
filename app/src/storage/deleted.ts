import { MARKERS, openRecovery, type Family } from './recovery';
import { isMarker, markerKey, type Marker } from '../engine/sync';

/** The deletion markers kept on this device. */
export async function readMarkers(factory?: IDBFactory): Promise<Marker[]> {
  const db = await openRecovery(factory);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(MARKERS, 'readonly'),
        r = tx.objectStore(MARKERS).getAll();
      tx.oncomplete = () => resolve(r.result.filter(isMarker));
      tx.onabort = tx.onerror = () => reject(tx.error || Error('The deletion notes could not be read.'));
    });
  } finally {
    db.close();
  }
}
export async function writeMarkers(markers: Marker[], factory?: IDBFactory): Promise<void> {
  if (!markers.length) return;
  const db = await openRecovery(factory);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MARKERS, 'readwrite');
      for (const m of markers) tx.objectStore(MARKERS).put(m);
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error || Error('The deletion could not be noted. Nothing was removed.'));
    });
  } finally {
    db.close();
  }
}
/** Notes that a session was deleted (or, after an Undo, put back) at `revision`, so the next sync does the same on the other device. */
export const noteDeleted = (family: Family, id: string, revision: number, deleted: boolean, factory?: IDBFactory) =>
  writeMarkers([{ key: markerKey(family, id), revision, deleted, at: new Date().toISOString() }], factory);
