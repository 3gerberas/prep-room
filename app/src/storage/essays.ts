import { isEssay, type Essay } from '../engine/essays';
import type { SaveState } from './attempts';
import { mergeRecords, readRecovered, writeRecovered } from './recovery';
import { RecordQueue } from './recordQueue';

export async function readEssays(factory?: IDBFactory): Promise<Essay[]> {
  const rows = await readRecovered<Essay>('essays', factory);
  if (!rows.every(isEssay)) throw Error('A saved essay could not be read. Existing data is preserved.');
  return mergeRecords([], rows).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export const writeEssay = (essay: Essay, factory?: IDBFactory) => writeRecovered('essays', essay, factory);

/** Saves essays one at a time, newest edit last (`RecordQueue`). */
export class EssayQueue extends RecordQueue<Essay> {
  constructor(notify: (state: SaveState) => void, write = (e: Essay) => writeEssay(e)) {
    super(notify, write);
  }
}
