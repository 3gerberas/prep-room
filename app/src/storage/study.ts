import { cleanCardProgress, isCardProgress, repairedProgress, type CardProgress } from '../engine/study';
import type { SaveState } from './attempts';
import { readRecovered, writeRecovered } from './recovery';
import { RecordQueue } from './recordQueue';

export async function readCardProgress(factory?: IDBFactory): Promise<CardProgress[]> {
  const rows = (await readRecovered<unknown>('study', factory)).map(repairedProgress);
  if (!rows.every(isCardProgress)) throw Error('Saved study card progress could not be read. Existing data is preserved.');
  return rows.map(cleanCardProgress).sort((a, b) => a.id.localeCompare(b.id)); // a version 1 record is read as a fresh start
}
export const writeCardProgress = (p: CardProgress, factory?: IDBFactory) => writeRecovered('study', p, factory);
/** Saves card progress one record at a time, newest answer last. */
export class StudyQueue extends RecordQueue<CardProgress> {
  constructor(notify: (state: SaveState) => void, write = (p: CardProgress) => writeCardProgress(p)) {
    super(notify, write);
  }
}
