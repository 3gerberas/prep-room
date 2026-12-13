import { describe, expect, it } from 'vitest';
import { COUNTDOWN_SECONDS, cueLength, cuePlan, tickCue, ticksAt, TICK_SECONDS } from '../src/components/cues';

describe("the app's sounds", () => {
  it('tick for the last five seconds only, one a second', () => {
    const ticking = Array.from({ length: 70 }, (_, left) => left).filter(left => ticksAt(left));
    expect(ticking).toEqual([1, 2, 3, 4, 5]);
    expect(TICK_SECONDS).toBe(5);
  });

  it('tick over the last 30 seconds on a timed test or practice', () => {
    const ticking = Array.from({ length: 61 }, (_, left) => left).filter(left => ticksAt(left, COUNTDOWN_SECONDS));
    expect(ticking).toHaveLength(30);
    expect(ticking[0]).toBe(1);
    expect(ticking.at(-1)).toBe(30);
  });

  it('alternate tick and tock like a clock', () => {
    expect([5, 4, 3, 2, 1].map(tickCue)).toEqual(['tick', 'tock', 'tick', 'tock', 'tick']);
  });

  it('tick and tock are one short click each, the tock lower', () => {
    const [tick] = cuePlan('tick'),
      [tock] = cuePlan('tock');
    expect(cuePlan('tick')).toHaveLength(1);
    expect(tick.length).toBeLessThan(0.1);
    expect(tock.freq).toBeLessThan(tick.freq);
  });

  it('a cue lasts until its last beep ends, so recording can begin right after it', () => {
    expect(cueLength('start')).toBeCloseTo(0.29, 2);
    expect(cueLength('tick')).toBeLessThan(0.1);
  });

  it('start is two beeps going up, stop one beep going down', () => {
    const [a, b] = cuePlan('start'),
      [stop] = cuePlan('stop');
    expect(b.freq).toBeGreaterThan(a.freq);
    expect(b.at).toBeGreaterThan(a.at + a.length - 0.001);
    expect(stop.to!).toBeLessThan(stop.freq);
  });
});
