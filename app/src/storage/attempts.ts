import { mergeRecords, readRecovered, readRecoveredRecord, saveGuarded } from './recovery';
import type { Attempt } from '../content/types';
import { isAttempt } from '../engine/attempts';
export const DATABASE = 'gre-studio-attempts';
export async function openDatabase(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('attempts')) db.createObjectStore('attempts', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('Local storage could not be opened.'));
    request.onblocked = () => reject(new Error('Close other Prep Room tabs and retry.'));
  });
}
export async function readAttempts(factory?: IDBFactory): Promise<Attempt[]> {
  const db = await openDatabase(factory);
  try {
    const base = await new Promise<Attempt[]>((resolve, reject) => {
      const tx = db.transaction('attempts', 'readonly');
      const request = tx.objectStore('attempts').getAll();
      let rows: Attempt[] = [];
      request.onsuccess = () => {
        if (!request.result.every(isAttempt)) {
          reject(new Error('A saved session could not be read. Existing sessions have been preserved.'));
          return;
        }
        rows = request.result;
      };
      tx.oncomplete = () => resolve(rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      tx.onerror = () => reject(tx.error || request.error);
      tx.onabort = () => reject(tx.error || new Error('Reading saved sessions was interrupted.'));
    });
    const recovered = await readRecovered<Attempt>('attempts', factory);
    if (!recovered.every(isAttempt)) throw Error('An imported session could not be read. Existing data is preserved.');
    return mergeRecords(base, recovered).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } finally {
    db.close();
  }
}
export async function writeAttempt(attempt: Attempt, factory?: IDBFactory): Promise<void> {
  const imported = await readRecoveredRecord<Attempt>('attempts', attempt.id, factory),
    db = await openDatabase(factory);
  try {
    await saveGuarded(db, 'attempts', 'attempts', attempt, 'The session could not be saved.', factory, imported);
  } finally {
    db.close();
  }
}
export type SaveState = { status: 'saved' | 'saving' | 'error'; message?: string };
export class SaveQueue {
  private dirty = new Map<string, Attempt>();
  private running = false;
  private failed = false;
  constructor(
    private write: (a: Attempt) => Promise<void>,
    private notify: (state: SaveState) => void,
  ) {}
  get pending() {
    return this.dirty.size > 0;
  }
  enqueue(attempt: Attempt) {
    this.dirty.set(attempt.id, attempt);
    if (!this.failed) void this.drain();
  }
  retry() {
    this.failed = false;
    void this.drain();
  }
  private async drain() {
    if (this.running) return;
    this.running = true;
    this.notify({ status: 'saving' });
    try {
      while (this.dirty.size) {
        const [id, snapshot] = this.dirty.entries().next().value!;
        await this.write(snapshot);
        if (this.dirty.get(id)?.revision === snapshot.revision) this.dirty.delete(id);
      }
      this.notify({ status: 'saved' });
    } catch (error) {
      this.failed = true;
      this.notify({ status: 'error', message: error instanceof Error ? error.message : 'Your latest changes could not be saved.' });
    } finally {
      this.running = false;
    }
  }
}
