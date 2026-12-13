import type { SaveState } from './attempts';

/** Saves records one at a time, newest edit last, and tells the page when it is saving, saved or failed. After a failure it waits for `retry`. */
export class RecordQueue<T extends { id: string; revision: number }> {
  private dirty = new Map<string, T>();
  private running = false;
  private failed = false;
  constructor(
    private notify: (state: SaveState) => void,
    private write: (record: T) => Promise<void>,
  ) {}
  get pending() {
    return this.dirty.size > 0;
  }
  enqueue(record: T) {
    this.dirty.set(record.id, record);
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
        const [id, r] = this.dirty.entries().next().value!;
        await this.write(r);
        if (this.dirty.get(id)?.revision === r.revision) this.dirty.delete(id);
      }
      this.notify({ status: 'saved' });
    } catch (e) {
      this.failed = true;
      this.notify({ status: 'error', message: (e as Error).message });
    } finally {
      this.running = false;
    }
  }
}
