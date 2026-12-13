import { describe, expect, it } from 'vitest';
import type { SpeakingTest } from '../src/content/ielts';
import { isPracticeTake, speakingCards, speakingDeck, takeId } from '../src/engine/speaking';
import { answerSeconds, phaseSeconds, RUN, runSeconds, startRun, step, type RunEvent, type RunState } from '../src/engine/speakingRun';

const test: SpeakingTest = {
  book: 'ielts-cambridge-21',
  test: 1,
  part1: { topic: 'Hairstyles', questions: ['Q1?', 'Q2?'] },
  part2: { prompt: 'Describe a time.', say: ['where', 'what'], closing: 'and explain why.' },
  part3: [{ topic: 'Holidays', questions: ['Q3?'] }],
};
const deck = speakingCards(test); // p1-1, p1-2, p2, p3-1-1
const T0 = 1_000_000;
const sec = (n: number) => n * 1000;
/** Run events in order, each at its time (seconds after the start), and return the state after each. */
const run = (events: [number, RunEvent['type']][], d = deck) =>
  events.reduce<RunState[]>(
    (all, [s, type]) => [...all, step(d, all[all.length - 1] ?? startRun(T0), { type } as RunEvent, T0 + sec(s))],
    [],
  );

describe('the Timed Speaking Test run', () => {
  it('starts with 5 seconds to get ready, then the examiner reads the first question', () => {
    const s = startRun(T0);
    expect(s).toEqual({ index: 0, phase: 'lead', endsAt: T0 + sec(5) });
    expect(step(deck, s, { type: 'tick' }, T0 + sec(4.9))).toBe(s); // not yet
    expect(step(deck, s, { type: 'tick' }, T0 + sec(5))).toEqual({ index: 0, phase: 'listen', endsAt: null });
  });
  it('waits for the voice: Listen has no end time, and a tick does nothing while it reads', () => {
    const listen = step(deck, startRun(T0), { type: 'tick' }, T0 + sec(5));
    expect(step(deck, listen, { type: 'tick' }, T0 + sec(500))).toBe(listen);
  });
  it('goes from the voice ending to a 1 second pause, then your answer of 30 seconds in Part 1', () => {
    const [, listen, pause, answer] = run([
      [0, 'tick'],
      [5, 'tick'],
      [9, 'voiceEnded'],
      [10, 'tick'],
    ]);
    expect(listen.phase).toBe('listen');
    expect(pause).toEqual({ index: 0, phase: 'pause', endsAt: T0 + sec(10) });
    expect(answer).toEqual({ index: 0, phase: 'answer', endsAt: T0 + sec(40) });
  });
  it('ends an answer when its 30 seconds are up, or when you stop, and leaves a 2 second gap before the next question', () => {
    const answering: RunState = { index: 0, phase: 'answer', endsAt: T0 + sec(30) };
    expect(step(deck, answering, { type: 'tick' }, T0 + sec(30))).toEqual({ index: 0, phase: 'gap', endsAt: T0 + sec(32) });
    expect(step(deck, answering, { type: 'stop' }, T0 + sec(12))).toEqual({ index: 0, phase: 'gap', endsAt: T0 + sec(14) }); // early
    const gap: RunState = { index: 0, phase: 'gap', endsAt: T0 + sec(32) };
    expect(step(deck, gap, { type: 'tick' }, T0 + sec(32))).toEqual({ index: 1, phase: 'listen', endsAt: null }); // the next question, same part
  });
  it('announces a new part for 3 seconds before its first card', () => {
    const gap: RunState = { index: 1, phase: 'gap', endsAt: T0 + sec(2) }; // the last Part 1 question done: Part 2 is next
    const announce = step(deck, gap, { type: 'tick' }, T0 + sec(2));
    expect(announce).toEqual({ index: 2, phase: 'announce', endsAt: T0 + sec(5) });
    expect(step(deck, announce, { type: 'tick' }, T0 + sec(5))).toEqual({ index: 2, phase: 'listen', endsAt: null });
  });
  it('gives Part 2 a minute to prepare after the cue card is read, then up to 2 minutes to speak; stopping the preparation starts speaking at once', () => {
    const listen: RunState = { index: 2, phase: 'listen', endsAt: null };
    const prep = step(deck, listen, { type: 'voiceEnded' }, T0 + sec(20));
    expect(prep).toEqual({ index: 2, phase: 'prep', endsAt: T0 + sec(80) }); // no extra pause: the minute begins when the card has been read
    expect(step(deck, prep, { type: 'tick' }, T0 + sec(80))).toEqual({ index: 2, phase: 'answer', endsAt: T0 + sec(200) });
    expect(step(deck, prep, { type: 'stop' }, T0 + sec(30))).toEqual({ index: 2, phase: 'answer', endsAt: T0 + sec(150) });
    expect(answerSeconds(deck[2])).toBe(120);
  });
  it('gives Part 3 answers 45 seconds', () => {
    expect(answerSeconds(deck[3])).toBe(45);
    const pause: RunState = { index: 3, phase: 'pause', endsAt: T0 };
    expect(step(deck, pause, { type: 'tick' }, T0)).toEqual({ index: 3, phase: 'answer', endsAt: T0 + sec(45) });
  });
  it('finishes after the last answer, with no gap, and then nothing moves it', () => {
    const last: RunState = { index: 3, phase: 'answer', endsAt: T0 + sec(45) };
    const done = step(deck, last, { type: 'tick' }, T0 + sec(45));
    expect(done).toEqual({ index: 3, phase: 'done', endsAt: null });
    expect(step(deck, done, { type: 'stop' }, T0 + sec(99))).toBe(done);
    expect(step(deck, done, { type: 'tick' }, T0 + sec(99))).toBe(done);
  });
  it('ignores Stop and the voice ending in the phases they do not belong to', () => {
    for (const phase of ['lead', 'announce', 'listen', 'pause', 'gap'] as const) {
      const s: RunState = { index: 0, phase, endsAt: phase === 'listen' ? null : T0 + sec(9) };
      expect(step(deck, s, { type: 'stop' }, T0)).toBe(s);
    }
    const answering: RunState = { index: 0, phase: 'answer', endsAt: T0 + sec(9) };
    expect(step(deck, answering, { type: 'voiceEnded' }, T0)).toBe(answering);
  });
  it('is late-proof: a late check moves on once, and the next phase counts from when the last was due to end, so lateness never stretches the test', () => {
    const answering: RunState = { index: 0, phase: 'answer', endsAt: T0 + sec(30) };
    expect(step(deck, answering, { type: 'tick' }, T0 + sec(30.15))).toEqual({ index: 0, phase: 'gap', endsAt: T0 + sec(32) }); // not 32.15
    expect(step(deck, answering, { type: 'tick' }, T0 + sec(100))).toEqual({ index: 0, phase: 'gap', endsAt: T0 + sec(32) }); // after a long sleep it catches up one phase per check
    const gap: RunState = { index: 0, phase: 'gap', endsAt: T0 + sec(32) };
    expect(step(deck, gap, { type: 'tick' }, T0 + sec(100))).toEqual({ index: 1, phase: 'listen', endsAt: null });
  });
  it('reports the length of a timed phase for the ring, and none for Listen', () => {
    expect(phaseSeconds(deck[0], 'lead')).toBe(5);
    expect(phaseSeconds(deck[0], 'answer')).toBe(30);
    expect(phaseSeconds(deck[2], 'prep')).toBe(60);
    expect(phaseSeconds(deck[2], 'answer')).toBe(120);
    expect(phaseSeconds(deck[3], 'answer')).toBe(45);
    expect(phaseSeconds(deck[0], 'listen')).toBeNull();
  });
});

describe('how long the test can take', () => {
  it('adds up the lead-in, each card and the gaps and announcements between them', () => {
    // 5 + Q1 (4 + 1 + 30) + 2 + Q2 (35) + 2 + 3 + cue (20 + 60 + 120) + 2 + 3 + Q3 (4 + 1 + 45)
    expect(runSeconds(deck)).toBe(5 + 35 + 2 + 35 + 2 + 3 + 200 + 2 + 3 + 50);
  });
  it('is about 11 minutes for a real test of 4, 1 and 6 cards', () => {
    const real = speakingDeck(
      {
        ...test,
        part1: { topic: 'T', questions: ['a?', 'b?', 'c?', 'd?'] },
        part3: [
          { topic: 'x', questions: ['1?', '2?', '3?'] },
          { topic: 'y', questions: ['4?', '5?', '6?'] },
        ],
      },
      0,
    );
    expect(real).toHaveLength(11);
    const minutes = runSeconds(real) / 60;
    expect(minutes).toBeGreaterThan(10);
    expect(minutes).toBeLessThan(12);
  });
  it('is shorter for one part', () => {
    expect(runSeconds(speakingDeck(test, 2))).toBe(RUN.lead + 20 + RUN.prep + RUN.speak);
  });
});

describe('Timed Test recordings', () => {
  it('have their own key, so a practice recording is never replaced', () => {
    expect(takeId('ielts-cambridge-21', 1, deck[0])).toBe('ielts-cambridge-21/test-1/p1-1');
    expect(takeId('ielts-cambridge-21', 1, deck[0], true)).toBe('ielts-cambridge-21/test-1/timed/p1-1');
    expect(isPracticeTake('ielts-cambridge-21/test-1/p1-1')).toBe(true);
    expect(isPracticeTake('ielts-cambridge-21/test-1/timed/p1-1')).toBe(false);
  });
});
