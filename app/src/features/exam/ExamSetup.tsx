import React, { useRef, useState } from 'react';
import { library } from '../../content/library';
import { createExam, ETS_TIMING_SOURCE, type Difficulty } from '../../engine/exam';

/**
 * What the GRE page's Tests board needs to begin a full test or a timed section (the Full Tests page that once held this was removed, 2026-11-22): the
 * choice lists, the remembered full-test choices, the timing note, and the setup handed to the runner (`ExamHub`), which starts it at once.
 */
export type ExamConfig = Parameters<typeof createExam>[1];
/** A test or timed section the board has confirmed: the runner creates it, saves it and opens it. */
export interface ExamStart {
  id: number;
  config: ExamConfig;
}
/** A full test's choices, kept on this device (the remembered keys `exam-timing`, `exam-second`, `exam-quant`, `exam-verbal`, `exam-preset`, `exam-tools`). */
export interface FullChoice {
  timing: 'timed' | 'untimed';
  second: 'adaptive' | 'manual';
  quant: Difficulty;
  verbal: Difficulty;
  preset: string;
  tools: 'on' | 'off';
}

export const DIFFICULTY = [
  ['easy', 'Easy'],
  ['medium', 'Medium'],
  ['hard', 'Hard'],
] as const;
export const PRESETS = [
  ['1', 'Standard'],
  ['1.5', '1.5×'],
  ['2', '2×'],
] as const;
export const isDifficulty = (v: string) => DIFFICULTY.some(([id]) => id === v);
export const secondNote = (second: FullChoice['second']) =>
  second === 'adaptive' ? 'Your first-section scores choose each second section.' : 'You choose the difficulty of each second section.';
export { ETS_TIMING_SOURCE };

/** "Each essay 30 min, Verbal sections 35 min, Quantitative sections 40 min", read from a book's test's own times. */
export function bookTimes(testId: string): string {
  const test = library.tests[testId],
    minutes = (seconds?: number) => `${Number(((seconds ?? 0) / 60).toFixed(1))} min`,
    parts: string[] = [];
  const essay = test.flow.find(s => s.kind === 'writing');
  if (essay && 'durationSeconds' in essay) parts.push(`Each essay ${minutes(essay.durationSeconds)}`);
  for (const subject of ['verbal', 'quant'] as const) {
    const step = test.flow.find(s => s.kind === 'section' && library.sections[s.sectionId].subject === subject);
    if (step && step.kind === 'section')
      parts.push(`${subject === 'verbal' ? 'Verbal' : 'Quantitative'} sections ${minutes(step.durationSeconds)}`);
  }
  return parts.join(', ');
}

/** The runner's setup for a whole test with these choices (a book's test has fixed sections, so no routes). */
export function fullConfig(testId: string, c: FullChoice): ExamConfig {
  const fixed = library.tests[testId].format === 'fixed',
    adaptive = c.second === 'adaptive',
    untimed = c.timing === 'untimed';
  return {
    testId,
    ...(fixed ? {} : { routes: adaptive ? { quant: 'medium', verbal: 'medium' } : { quant: c.quant, verbal: c.verbal } }),
    ...(adaptive && !fixed ? { adaptive: true } : {}),
    ...(untimed ? { untimed: true } : {}),
    ...(c.tools === 'on' ? { tools: true } : {}),
    multiplier: untimed ? 1 : Number(c.preset),
  };
}

/** The runner's setup for one section of a test on the clock. */
export function sectionConfig(
  testId: string,
  sectionId: string,
  multiplier: number,
  c: Pick<FullChoice, 'quant' | 'verbal' | 'tools'>,
): ExamConfig {
  const fixed = library.tests[testId].format === 'fixed';
  return {
    testId,
    sectionId,
    ...(fixed ? {} : { routes: { quant: c.quant, verbal: c.verbal } }),
    ...(c.tools === 'on' ? { tools: true } : {}),
    multiplier,
  };
}

/**
 * The confirmation before a test or a timed section begins (the one the Full Tests page used to show): `ask` opens it for a setup, and Start hands
 * that setup to `start`. `whole` says it is a full test, whose timed sections have a pause between them.
 */
export function useStartDialog(start: (config: ExamConfig) => void) {
  const ref = useRef<HTMLDialogElement>(null),
    [pending, setPending] = useState<{ config: ExamConfig; whole: boolean } | null>(null);
  const ask = (config: ExamConfig, whole: boolean) => {
    setPending({ config, whole });
    ref.current?.showModal();
  };
  const untimed = !!pending?.config.untimed;
  const dialog = (
    <dialog
      ref={ref}
      aria-label={untimed ? 'Confirm Full Test Start' : 'Confirm Timed Start'}
      className="start-confirm"
      onClose={() => setPending(null)}
    >
      {untimed ? (
        <>
          <h3>Start the Full Test?</h3>
          <p>
            There is no clock. Your progress saves automatically, so you can stop and resume. Each section locks when you finish it, and
            answers stay hidden until the whole test is finished.
          </p>
        </>
      ) : (
        <>
          <h3>Ready to Start the Clock?</h3>
          <p>
            The timer starts immediately and cannot be paused.
            {pending?.whole
              ? ' Between full-test sections, you choose when to start the next clock. This practice app allows those untimed transition screens.'
              : ''}
          </p>
        </>
      )}
      <div className="dialog-actions">
        <button onClick={() => ref.current?.close()}>Cancel Start</button>
        <button
          className="primary"
          onClick={() => {
            const c = pending!.config;
            ref.current?.close();
            start(c);
          }}
        >
          {untimed ? 'Start Test' : 'Start Clock'}
        </button>
      </div>
    </dialog>
  );
  return { ask, dialog };
}
