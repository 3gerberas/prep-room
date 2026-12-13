import type { Drill } from '../engine/progress';
import type { SaveState } from './attempts';
import { writeRecovered } from './recovery';
export class DrillQueue {
  private dirty = new Map<string, Drill>();
  private running = false;
  private failed = false;
  constructor(
    private notify: (state: SaveState) => void,
    private write = (d: Drill) => writeRecovered('drills', d),
  ) {}
  get pending() {
    return this.dirty.size > 0;
  }
  enqueue(d: Drill) {
    this.dirty.set(d.id, d);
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
        const [id, d] = this.dirty.entries().next().value!;
        await this.write(d);
        if (this.dirty.get(id)?.revision === d.revision) this.dirty.delete(id);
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
