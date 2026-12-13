import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { deleteTake, readTake, saveTake, takeIds, type Take } from '../src/storage/recordings';
import { makeBackup } from '../src/storage/backups';
import { library } from '../src/content/library';
import { localState } from '../src/storage/syncStore';

const take = (id: string, bytes = [1, 2, 3]): Take => ({
  id,
  data: new Uint8Array(bytes).buffer,
  type: 'audio/webm',
  seconds: 42,
  createdAt: '2026-11-20T10:00:00.000Z',
});

describe('Speaking recordings', () => {
  it('keep one take per card, which a new take replaces, and read it back as the same bytes', async () => {
    const f = new IDBFactory();
    await saveTake(take('ielts-cambridge-21/test-1/p2'), f);
    await saveTake(take('ielts-cambridge-21/test-1/p2', [9, 8]), f);
    const back = await readTake('ielts-cambridge-21/test-1/p2', f);
    expect([...new Uint8Array(back!.data)]).toEqual([9, 8]);
    expect(back).toMatchObject({ type: 'audio/webm', seconds: 42 });
    expect(await readTake('ielts-cambridge-21/test-1/p1-1', f)).toBeUndefined();
  });
  it('list the takes of one test by prefix, and delete one', async () => {
    const f = new IDBFactory();
    for (const id of [
      'ielts-cambridge-21/test-1/p1-1',
      'ielts-cambridge-21/test-1/p2',
      'ielts-cambridge-21/test-2/p2',
      'ielts-cambridge-20/test-1/p2',
    ])
      await saveTake(take(id), f);
    expect((await takeIds('ielts-cambridge-21/test-1/', f)).sort()).toEqual([
      'ielts-cambridge-21/test-1/p1-1',
      'ielts-cambridge-21/test-1/p2',
    ]);
    await deleteTake('ielts-cambridge-21/test-1/p2', f);
    expect(await takeIds('ielts-cambridge-21/test-1/', f)).toEqual(['ielts-cambridge-21/test-1/p1-1']);
  });
  it('stay out of backups and sync: they are in a database of their own', async () => {
    const f = new IDBFactory();
    await saveTake(take('ielts-cambridge-21/test-1/p2'), f);
    expect(JSON.stringify(await makeBackup(library, f))).not.toContain('p2');
    expect(JSON.stringify(await localState(f))).not.toContain('p2');
  });
});
