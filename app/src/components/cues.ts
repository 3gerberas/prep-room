import { useCallback, useEffect, useRef } from 'react';
import { useRemembered } from '../storage/remembered';

/** The app's sounds, made by the browser (Web Audio), so there are no sound files: the Speaking cues and the clocks' last-seconds ticking. */
export type Cue = 'tick' | 'tock' | 'start' | 'stop';
interface Beep {
  freq: number;
  at: number;
  length: number;
  to?: number;
  volume: number;
}

/** What each cue is made of: a sine beep per entry (`at` seconds from now; `to` slides the pitch). A tick is a short click, a tock the same a little lower. */
export function cuePlan(cue: Cue): Beep[] {
  switch (cue) {
    case 'tick':
      return [{ freq: 1800, at: 0, length: 0.045, volume: 0.35 }];
    case 'tock':
      return [{ freq: 1300, at: 0, length: 0.045, volume: 0.35 }];
    case 'start':
      return [
        { freq: 660, at: 0, length: 0.11, volume: 0.3 },
        { freq: 990, at: 0.13, length: 0.16, volume: 0.3 },
      ];
    case 'stop':
      return [{ freq: 880, at: 0, length: 0.28, to: 520, volume: 0.3 }];
  }
}

/** How long a cue lasts, in seconds. */
export const cueLength = (cue: Cue) => Math.max(...cuePlan(cue).map(b => b.at + b.length));

/** The last seconds of a countdown tick, one a second: Speaking's countdowns tick over 5, 4, 3, 2, 1; the clocks of timed tests and practices over their last 30 seconds. */
export const TICK_SECONDS = 5,
  COUNTDOWN_SECONDS = 30;
export const ticksAt = (left: number, within = TICK_SECONDS) => left >= 1 && left <= within;
/** Tick and tock alternate, like a clock. */
export const tickCue = (left: number): Cue => (left % 2 ? 'tick' : 'tock');

let context: AudioContext | null = null;
function audio(): AudioContext | null {
  const Engine = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Engine) return null;
  context ??= new Engine();
  void context.resume();
  return context;
}
// Some browsers (Safari) only let a sound start from a click or key press, so the first one of either gets the audio ready before a timer needs it.
let armed = false;
function arm() {
  if (armed) return;
  armed = true;
  for (const type of ['pointerdown', 'keydown'] as const)
    window.addEventListener(
      type,
      () => {
        try {
          audio();
        } catch {
          /* no audio: the cues stay silent */
        }
      },
      { once: true, capture: true },
    );
}

/** Plays a cue. A sound is never allowed to get in the way of a recording, so a browser that cannot make one just stays silent. */
function play(cue: Cue): boolean {
  try {
    const ctx = audio();
    if (!ctx) return false;
    const now = ctx.currentTime;
    for (const b of cuePlan(cue)) {
      const osc = ctx.createOscillator(),
        gain = ctx.createGain(),
        at = now + b.at;
      osc.frequency.setValueAtTime(b.freq, at);
      if (b.to) osc.frequency.linearRampToValueAtTime(b.to, at + b.length);
      gain.gain.setValueAtTime(b.volume, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + b.length);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + b.length + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}

/** The Sounds setting (on unless turned off), a function that plays a cue when it is on, and one that also waits until the cue has finished. */
export function useCues() {
  const [sounds, setSounds] = useRemembered<'on' | 'off'>('sounds', 'on', v => v === 'on' || v === 'off');
  arm();
  const on = useRef(sounds === 'on');
  on.current = sounds === 'on';
  const cue = useCallback((c: Cue) => {
    if (on.current) play(c);
  }, []);
  const cueThen = useCallback((c: Cue) => {
    if (!on.current || !play(c)) return Promise.resolve(); // a cue that did not sound is not waited for
    return new Promise<void>(done => setTimeout(done, cueLength(c) * 1000 + 30));
  }, []);
  return { sounds, setSounds, cue, cueThen };
}

/** Ticks as the seconds left run down through the last `within` seconds while the countdown is `active`; each second ticks once. */
export function useTicks(left: number, active: boolean, cue: (c: Cue) => void, within = TICK_SECONDS) {
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!active) {
      last.current = null;
      return;
    }
    if (ticksAt(left, within) && last.current !== left) cue(tickCue(left));
    last.current = left;
  }, [left, active, cue, within]);
}
