import { PREP_SECONDS, type SpeakingCard } from './speaking';

/**
 * The Timed Speaking Test as a small state machine: which card you are on, which phase it is in, and when that phase ends. It is pure (the clock is
 * passed in), so the screen only has to ask what the state is now, and do the speaking and recording the phase calls for.
 *
 * Per question: listen (the examiner reads it) -> a 1 second pause -> your answer (30 s in Part 1, 45 s in Part 3) -> a 2 second gap -> the next one.
 * Part 2: listen to the cue card -> 1 minute to prepare -> up to 2 minutes to speak. A new part is announced for 3 seconds, and the test begins
 * with 5 seconds to get ready. Part 2's times are the book's; the other times are estimates of a real examiner, not printed in the books.
 */
export const RUN = {
  lead: 5,
  announce: 3,
  afterVoice: 1,
  gap: 2,
  prep: PREP_SECONDS,
  speak: 120,
  answer: { 1: 30, 3: 45 } as Record<1 | 3, number>,
};

export type RunPhase = 'lead' | 'announce' | 'listen' | 'pause' | 'prep' | 'answer' | 'gap' | 'done';
/** `endsAt` is when a timed phase ends (a time in ms); null while the voice is reading (that phase ends when the voice does). */
export interface RunState {
  index: number;
  phase: RunPhase;
  endsAt: number | null;
}
export type RunEvent = { type: 'tick' } | { type: 'voiceEnded' } | { type: 'stop' };

const at = (now: number, seconds: number) => now + seconds * 1000;
export const answerSeconds = (card: SpeakingCard) => (card.part === 2 ? RUN.speak : RUN.answer[card.part]);

export const startRun = (now: number): RunState => ({ index: 0, phase: 'lead', endsAt: at(now, RUN.lead) });

/** The length of a timed phase, for a ring that shrinks as it runs down; null for the phases that last as long as the voice. */
export function phaseSeconds(card: SpeakingCard, phase: RunPhase): number | null {
  switch (phase) {
    case 'lead':
      return RUN.lead;
    case 'announce':
      return RUN.announce;
    case 'pause':
      return RUN.afterVoice;
    case 'gap':
      return RUN.gap;
    case 'prep':
      return RUN.prep;
    case 'answer':
      return answerSeconds(card);
    default:
      return null;
  }
}

/** After a card's answer: the gap before the next card, or the end. */
const afterAnswer = (deck: SpeakingCard[], s: RunState, now: number): RunState =>
  s.index >= deck.length - 1 ? { index: s.index, phase: 'done', endsAt: null } : { index: s.index, phase: 'gap', endsAt: at(now, RUN.gap) };

/** The next card: announced first when it starts a new part, otherwise straight to the examiner. */
const nextCard = (deck: SpeakingCard[], s: RunState, now: number): RunState => {
  const index = s.index + 1;
  return deck[index].part !== deck[s.index].part
    ? { index, phase: 'announce', endsAt: at(now, RUN.announce) }
    : { index, phase: 'listen', endsAt: null };
};

/** What happens when a timed phase runs out. The next phase counts from when this one was due to end (`due`), not from when the check noticed, so a check that is a little late does not make the test longer. */
function timedOut(deck: SpeakingCard[], s: RunState, due: number): RunState {
  switch (s.phase) {
    case 'lead':
    case 'announce':
      return { index: s.index, phase: 'listen', endsAt: null };
    case 'pause':
      return { index: s.index, phase: 'answer', endsAt: at(due, answerSeconds(deck[s.index])) };
    case 'prep':
      return { index: s.index, phase: 'answer', endsAt: at(due, RUN.speak) };
    case 'answer':
      return afterAnswer(deck, s, due);
    case 'gap':
      return nextCard(deck, s, due);
    default:
      return s;
  }
}

/** The state after an event at time `now`. A tick moves a phase on once its time is up; the voice ending moves Listen on; Stop ends an answer early (or, in Part 2, skips the preparation). */
export function step(deck: SpeakingCard[], s: RunState, event: RunEvent, now: number): RunState {
  if (s.phase === 'done') return s;
  if (event.type === 'tick') return s.endsAt !== null && now >= s.endsAt ? timedOut(deck, s, s.endsAt) : s;
  if (event.type === 'voiceEnded')
    return s.phase !== 'listen'
      ? s
      : deck[s.index].part === 2
        ? { index: s.index, phase: 'prep', endsAt: at(now, RUN.prep) }
        : { index: s.index, phase: 'pause', endsAt: at(now, RUN.afterVoice) };
  if (s.phase === 'answer') return afterAnswer(deck, s, now);
  if (s.phase === 'prep') return { index: s.index, phase: 'answer', endsAt: at(now, RUN.speak) };
  return s;
}

/** The most the whole test can take, in seconds, if every answer runs to its limit; `reading` is how long the examiner takes over a card (a cue card is longer than a question). */
export function runSeconds(deck: SpeakingCard[], reading = (c: SpeakingCard) => (c.say ? 20 : 4)): number {
  let total = RUN.lead;
  deck.forEach((card, i) => {
    total += reading(card) + (card.part === 2 ? RUN.prep + RUN.speak : RUN.afterVoice + answerSeconds(card));
    if (i < deck.length - 1) total += RUN.gap + (deck[i + 1].part !== card.part ? RUN.announce : 0);
  });
  return total;
}
