import { spokenText, type SpeakingCard } from './speaking';

/**
 * What the Save Recordings to This Mac button writes for one recording (2026-11-24): the audio as recorded, and a small note with the question, so a transcription (the
 * `tools/data/transcribe_speaking.py` tool) can show each answer under its question. The name carries the test, the part, the question, the mode and when it was recorded, so a
 * second take never replaces the first.
 */
export interface TakeInfo {
  type: string;
  seconds: number;
  createdAt: string;
}

/** The file extension that matches how the browser recorded it (Chrome records webm, Safari mp4). */
export function extensionOf(type: string): string {
  const t = type.toLowerCase();
  return t.includes('mp4') || t.includes('m4a') || t.includes('aac')
    ? 'm4a'
    : t.includes('ogg')
      ? 'ogg'
      : t.includes('wav')
        ? 'wav'
        : 'webm';
}

/** "Part 1, Question 2", or "Part 2, Cue Card": counted within the part, Part 3 across its topics, as the Your Answers page counts. */
export function cardLabel(card: SpeakingCard, cards: SpeakingCard[]): string {
  return card.part === 2
    ? 'Part 2, Cue Card'
    : `Part ${card.part}, Question ${cards.filter(c => c.part === card.part).findIndex(c => c.id === card.id) + 1}`;
}

/** `IELTS-21-Test-1-Part-1-Question-2-Practice-20261124-183012.webm` (the time is the recording's, in UTC). */
export function recordingName(
  bookLabel: string,
  test: number,
  card: SpeakingCard,
  cards: SpeakingCard[],
  timed: boolean,
  take: TakeInfo,
  extension: string,
): string {
  const stamp = take.createdAt.replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const book = bookLabel.replace(/^Cambridge /, '').replace(/\s+/g, '-');
  return `${book}-Test-${test}-${cardLabel(card, cards).replace(/, /g, '-').replace(/ /g, '-')}-${timed ? 'Timed' : 'Practice'}-${stamp}.${extension}`;
}

/** The note saved beside the audio (same name, `.json`). The question is what the examiner reads, the whole cue card for Part 2. */
export function recordingNote(
  bookLabel: string,
  test: number,
  card: SpeakingCard,
  cards: SpeakingCard[],
  timed: boolean,
  take: TakeInfo,
  audio: string,
) {
  return {
    book: bookLabel,
    test,
    mode: timed ? 'Timed Test' : 'Practice',
    part: card.part,
    card: card.id,
    label: cardLabel(card, cards),
    topic: card.topic,
    question: spokenText(card),
    seconds: take.seconds,
    recordedAt: take.createdAt,
    audio,
  };
}
