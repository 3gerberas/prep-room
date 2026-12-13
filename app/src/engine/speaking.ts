import type { SpeakingAudio, SpeakingTest, SpeakingVoice } from '../content/ielts';

/** One Speaking card: a Part 1 or Part 3 question, or the Part 2 cue card. `id` is stable within a test (`p1-1`, `p2`, `p3-2-1`). */
export interface SpeakingCard {
  id: string;
  part: 1 | 2 | 3;
  topic: string;
  text: string;
  say?: string[];
  closing?: string;
}

/** Part 2 gives 1 minute to prepare and up to 2 minutes to talk (the book's cue card). Parts 1 and 3 have no set length: the app stops a practice answer at a minute. */
export const PREP_SECONDS = 60;
export const SPEAKING_LIMIT: Record<1 | 2 | 3, number> = { 1: 60, 2: 120, 3: 60 };

/** The cards of a test in the order of the exam: Part 1 questions, the Part 2 cue card, then each Part 3 topic's questions. */
export function speakingCards(test: SpeakingTest): SpeakingCard[] {
  const part1 = test.part1.questions.map((text, i): SpeakingCard => ({ id: `p1-${i + 1}`, part: 1, topic: test.part1.topic, text }));
  const part2: SpeakingCard = {
    id: 'p2',
    part: 2,
    topic: 'Cue Card',
    text: test.part2.prompt,
    say: test.part2.say,
    closing: test.part2.closing,
  };
  const part3 = test.part3.flatMap((t, i) =>
    t.questions.map((text, j): SpeakingCard => ({ id: `p3-${i + 1}-${j + 1}`, part: 3, topic: t.topic, text })),
  );
  return [...part1, part2, ...part3];
}

/** The cards a Start opens: every card (part 0, the order of the exam) or just one part's. */
export const speakingDeck = (test: SpeakingTest, part: 0 | 1 | 2 | 3) => speakingCards(test).filter(c => !part || c.part === part);

/** What the examiner reads aloud: the question, or the whole cue card (the prompt, then each point). */
export const spokenText = (card: SpeakingCard) =>
  card.say ? [card.text, 'You should say:', ...card.say, card.closing].join('\n') : card.text;

/** The key a card's recording is stored under. A Timed Test keeps its own (`.../timed/p1-1`), so it never replaces a practice recording. */
export const takeId = (bookId: string, test: number, card: SpeakingCard, timed = false) =>
  `${bookId}/test-${test}/${timed ? 'timed/' : ''}${card.id}`;

/** Whether a stored recording is a practice one (not from a Timed Test). */
export const isPracticeTake = (id: string) => !id.includes('/timed/');

/** Seconds as m:ss. */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** The recorded examiner: the voice choice is `rec:<voice id>`; anything else is one of the browser's own voices (its `voiceURI`). */
export const RECORDED = 'rec:';
/** Where a card's clip is served, by book, voice, test and card, and where a voice's sample is. */
export const clipUrl = (bookId: string, voice: string, test: number, cardId: string) =>
  `/speaking-audio/${bookId}/${voice}/test-${test}/${cardId}.ogg`;
export const sampleUrl = (voice: string) => `/speaking-audio/voices/${voice}.ogg`;

/** The recorded voices the books offer together, in the order of the first book. */
export const recordedVoices = (books: { speakingAudio: SpeakingAudio }[]): SpeakingVoice[] => {
  const seen = new Map<string, SpeakingVoice>();
  for (const b of books) for (const v of b.speakingAudio.voices) if (!seen.has(v.id)) seen.set(v.id, v);
  return [...seen.values()];
};
/** Which examiner a saved choice means: a recorded voice, or one of the browser's. Nothing saved, or a recorded voice that is gone, means the default recorded voice (the browser's when there are none). */
export function resolveVoice(saved: string, recorded: SpeakingVoice[], fallback: string): { recorded?: string; browser?: string } {
  const ids = new Set(recorded.map(v => v.id)),
    pick = saved.startsWith(RECORDED) ? saved.slice(RECORDED.length) : '';
  if (saved && !saved.startsWith(RECORDED)) return { browser: saved };
  const id = ids.has(pick) ? pick : ids.has(fallback) ? fallback : recorded[0]?.id;
  return id ? { recorded: id } : {};
}
/** The clip to play for a card in this book and voice, or undefined when the book has none (the browser's voice reads it then). */
export const clipFor = (book: { id: string; speakingAudio: SpeakingAudio }, voice: string | undefined, test: number, cardId: string) =>
  voice && book.speakingAudio.voices.some(v => v.id === voice) && book.speakingAudio.cards[test]?.includes(cardId)
    ? clipUrl(book.id, voice, test, cardId)
    : undefined;
