/**
 * Speaking recordings: one take per card, kept in this browser only. They are not in backups or sync (audio is large), and clearing the browser's
 * data deletes them. The database is its own, so nothing else in the app touches it. The audio is stored as bytes plus its type.
 */
import type { HeardWord } from '../engine/speakingTranscript';

/** `words` is the transcript of this take, when the user asked for one (2026-11-24); a new recording of the card replaces the whole take, so an old transcript never stays with a new answer. */
export interface Take {
  id: string;
  data: ArrayBuffer;
  type: string;
  seconds: number;
  createdAt: string;
  words?: HeardWord[];
}

const DB = 'gre-studio-speaking',
  STORE = 'takes';

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? Error('The recordings could not be opened.'));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>, factory: IDBFactory): Promise<T> {
  const db = await open(factory);
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode),
        request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? Error('The recording could not be saved.'));
    });
  } finally {
    db.close();
  }
}

export const saveTake = (take: Take, factory: IDBFactory = indexedDB) => run('readwrite', s => s.put(take), factory).then(() => undefined);
export const readTake = (id: string, factory: IDBFactory = indexedDB) => run<Take | undefined>('readonly', s => s.get(id), factory);
export const deleteTake = (id: string, factory: IDBFactory = indexedDB) =>
  run('readwrite', s => s.delete(id), factory).then(() => undefined);
/** The ids of the recordings whose id starts with `prefix` (one test's cards). */
export const takeIds = (prefix: string, factory: IDBFactory = indexedDB) =>
  run<IDBValidKey[]>('readonly', s => s.getAllKeys(), factory).then(keys => keys.map(String).filter(k => k.startsWith(prefix)));
/** Keeps a transcript with the take it was made from: only while the saved take is that audio (the same number of bytes), so a new recording made meanwhile never gets an old transcript. */
export async function saveWords(id: string, words: HeardWord[], bytes: number, factory: IDBFactory = indexedDB): Promise<boolean> {
  const take = await readTake(id, factory);
  if (!take || take.data.byteLength !== bytes) return false;
  await saveTake({ ...take, words }, factory);
  return true;
}

/** The transcript saved with a take, when the take is the audio of `bytes` bytes that is being shown. */
export async function readWords(id: string, bytes: number, factory: IDBFactory = indexedDB): Promise<HeardWord[] | undefined> {
  const take = await readTake(id, factory);
  return take && take.data.byteLength === bytes ? take.words : undefined;
}
