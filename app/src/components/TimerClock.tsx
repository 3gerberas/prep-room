import React from 'react';
import { COUNTDOWN_SECONDS, useCues, useTicks } from './cues';

/**
 * The clock of a timed test or practice. In the last 30 seconds it ticks, one tick a second, unless Sounds is turned off (Progress, Settings).
 * It is shown only while the clock runs, so ticking is just being on screen. `text` is the time as the screen writes it; `left` is the seconds.
 */
export function TimerClock({ left, text }: { left: number; text: string }) {
  const { cue } = useCues();
  useTicks(left, true, cue, COUNTDOWN_SECONDS);
  return (
    <div className={`clock ${left <= 60 ? 'urgent' : ''}`} role="timer" aria-label="Time remaining">
      <strong>{text}</strong>
    </div>
  );
}
