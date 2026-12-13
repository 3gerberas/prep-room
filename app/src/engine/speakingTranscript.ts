/**
 * A Speaking answer as the speech model heard it (2026-11-24, the user): each word with when it starts and ends and how sure the model was. The launcher's worker
 * (`tools/data/transcribe_worker.py`) makes them; the same rules mark them here and in the report of `tools/data/transcribe_speaking.py`.
 */
export interface HeardWord {
  w: string;
  s: number;
  e: number;
  p: number;
}

export const PAUSE = 1.2; // seconds of silence between two words that is shown as a pause
export const UNSURE = 0.6; // a word the model gives less than this chance is shown as one it was unsure of
const FILLERS = new Set(['um', 'umm', 'uh', 'uhm', 'er', 'erm', 'ah', 'hmm', 'mm']);

export type Mark = 'filler' | 'repeat' | 'unsure';
export interface ShownWord {
  text: string;
  start: number;
  marks: Mark[];
  pauseBefore?: number;
  unsure?: number;
}

const plain = (word: string) => word.toLowerCase().replace(/[^a-z']/g, '');

/** What to show for each word: its marks (a filler, a word said twice in a row, a word the model was unsure of) and the pause before it, if long. */
export function shownWords(words: HeardWord[]): ShownWord[] {
  let last = '';
  return words.map((w, i) => {
    const norm = plain(w.w),
      gap = i ? w.s - words[i - 1].e : 0;
    const marks: Mark[] = [];
    if (FILLERS.has(norm)) marks.push('filler');
    if (norm && norm === last) marks.push('repeat');
    if (w.p < UNSURE) marks.push('unsure');
    last = norm;
    return {
      text: w.w,
      start: w.s,
      marks,
      ...(gap >= PAUSE ? { pauseBefore: gap } : {}),
      ...(marks.includes('unsure') ? { unsure: 1 - w.p } : {}),
    };
  });
}

/** "28 words, 145 words a minute, 3 fillers, 1 long pause", or that no speech was heard. */
export function figuresOf(words: HeardWord[]): string {
  if (!words.length) return 'No speech was heard.';
  const fillers = words.filter(w => FILLERS.has(plain(w.w))).length,
    pauses = words.filter((w, i) => i && w.s - words[i - 1].e >= PAUSE).length;
  const speaking = Math.max(words[words.length - 1].e - words[0].s, 1);
  return `${words.length} ${words.length === 1 ? 'word' : 'words'}, ${Math.round((words.length / speaking) * 60)} words a minute, ${fillers} ${fillers === 1 ? 'filler' : 'fillers'}, ${pauses} long ${pauses === 1 ? 'pause' : 'pauses'}`;
}
