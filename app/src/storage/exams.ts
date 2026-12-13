import { mergeRecords, readRecovered, readRecoveredRecord, saveGuarded } from './recovery';
import { isExam, type Exam } from '../engine/exam';
import type { SaveState } from './attempts';

export async function openExamDatabase(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = factory.open('gre-studio-exams', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('exams', { keyPath: 'id' });
    r.onsuccess = () => {
      r.result.onversionchange = () => r.result.close();
      resolve(r.result);
    };
    r.onerror = () => reject(r.error || Error('Exam storage could not be opened.'));
    r.onblocked = () => reject(Error('Close other Prep Room tabs and retry.'));
  });
}
export async function readExams(factory?: IDBFactory): Promise<Exam[]> {
  const db = await openExamDatabase(factory);
  try {
    const base = await new Promise<Exam[]>((resolve, reject) => {
      const tx = db.transaction('exams', 'readonly'),
        r = tx.objectStore('exams').getAll();
      let rows: Exam[] = [];
      r.onsuccess = () => {
        if (!r.result.every(isExam)) reject(Error('A timed session could not be read. Existing data has been preserved.'));
        else rows = r.result;
      };
      tx.oncomplete = () => resolve(rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      tx.onabort = tx.onerror = () => reject(tx.error || Error('Reading timed sessions failed.'));
    });
    const recovered = await readRecovered<Exam>('exams', factory);
    if (!recovered.every(isExam)) throw Error('An imported timed session could not be read. Existing data is preserved.');
    return mergeRecords(base, recovered).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } finally {
    db.close();
  }
}
export async function writeExam(exam: Exam, factory?: IDBFactory): Promise<void> {
  const imported = await readRecoveredRecord<Exam>('exams', exam.id, factory),
    db = await openExamDatabase(factory);
  try {
    await saveGuarded(db, 'exams', 'exams', exam, 'Saving your timed session failed.', factory, imported);
  } finally {
    db.close();
  }
}
export class ExamSaveQueue {
  private dirty = new Map<string, Exam>();
  private running = false;
  private failed = false;
  constructor(
    private write: (exam: Exam) => Promise<void>,
    private notify: (state: SaveState) => void,
  ) {}
  get pending() {
    return this.dirty.size > 0;
  }
  enqueue(exam: Exam) {
    this.dirty.set(exam.id, exam);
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
    } catch (e) {
      this.failed = true;
      this.notify({ status: 'error', message: e instanceof Error ? e.message : 'Timed session could not be saved.' });
    } finally {
      this.running = false;
    }
  }
}
