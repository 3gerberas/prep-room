import { isIeltsSession, type IeltsSession } from '../engine/ieltsSessions';
import type { SaveState } from './attempts';
import { mergeRecords, readRecovered, writeRecovered } from './recovery';
import { RecordQueue } from './recordQueue';

export async function readIeltsSessions(factory?: IDBFactory): Promise<IeltsSession[]> {
  const rows = await readRecovered<IeltsSession>('ielts', factory);
  if (!rows.every(isIeltsSession)) throw Error('A saved IELTS session could not be read. Existing data is preserved.');
  return mergeRecords([], rows).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export const writeIeltsSession = (s: IeltsSession, factory?: IDBFactory) => writeRecovered('ielts', s, factory);
/** Saves IELTS sessions one at a time, newest edit last. */
export class IeltsQueue extends RecordQueue<IeltsSession> {
  constructor(notify: (state: SaveState) => void, write = (s: IeltsSession) => writeIeltsSession(s)) {
    super(notify, write);
  }
}
