import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { createAttempt, transition } from '../src/engine/attempts';
import { openDatabase, readAttempts, SaveQueue, writeAttempt, type SaveState } from '../src/storage/attempts';

const tick = () => new Promise(resolve => setTimeout(resolve, 10));
describe('durable sessions', () => {
  it('restores a serialized section and never overwrites a newer revision with an older save', async () => {
    const factory = new IDBFactory();
    const first = createAttempt('test-1/quant-first', 'version');
    const updated = transition(transition(first, { type: 'navigate', index: 5 }), { type: 'mark', positionId: 'p6' });
    await writeAttempt(updated, factory);
    await writeAttempt(first, factory);
    expect(await readAttempts(factory)).toEqual([updated]);
  });
  it('reports unreadable saved sessions without deleting them', async () => {
    const factory = new IDBFactory();
    const db = await openDatabase(factory);
    await new Promise<void>(resolve => {
      const tx = db.transaction('attempts', 'readwrite');
      tx.objectStore('attempts').put({ id: 'damaged' });
      tx.oncomplete = () => resolve();
    });
    db.close();
    await expect(readAttempts(factory)).rejects.toThrow('preserved');
  });
  it('waits for writes, retains failed saves, and retries the latest response', async () => {
    const states: SaveState[] = [],
      stored: number[] = [];
    let fail = true;
    const queue = new SaveQueue(
      async a => {
        await tick();
        if (fail) throw Error('Disk unavailable');
        stored.push(a.revision);
      },
      state => states.push(state),
    );
    const a = createAttempt('s', 'v');
    queue.enqueue(a);
    expect(queue.pending).toBe(true);
    expect(states.at(-1)?.status).toBe('saving');
    await tick();
    await tick();
    expect(states.at(-1)?.status).toBe('error');
    queue.enqueue(transition(a, { type: 'navigate', index: 1 }));
    fail = false;
    queue.retry();
    await tick();
    await tick();
    expect(stored).toEqual([1]);
    expect(queue.pending).toBe(false);
    expect(states.at(-1)?.status).toBe('saved');
  });
  it('does not discard a response arriving during an earlier write', async () => {
    const stored: number[] = [];
    const queue = new SaveQueue(
      async a => {
        await tick();
        stored.push(a.revision);
      },
      () => {},
    );
    const a = createAttempt('s', 'v');
    queue.enqueue(a);
    queue.enqueue(transition(a, { type: 'navigate', index: 1 }));
    await tick();
    await tick();
    await tick();
    expect(stored).toEqual([0, 1]);
    expect(queue.pending).toBe(false);
  });
});
