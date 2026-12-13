import type { ListeningPart } from '../content/ielts';

/**
 * The timing of an audioscript against its recording (`content/<book>/audio/test-N/part-M.words.json`, made by `tools/data/ielts_align_words.py` with a speech recogniser):
 * for each turn, the start second of each of its words, and the examiner's spoken instructions, which the book does not print, each placed before a turn or, where the
 * book prints one turn across the narrator's break, inside it (`at`: how many of that turn's words come first). `silent` lists stretches where the recording has no sound
 * although printed words belong there.
 */
export interface WordTimes {
  coverage: number;
  turns: number[][];
  narrator: { before: number; at?: number; start: number; end: number; text: string; words: number[] }[];
  silent?: { from: number; to: number }[];
}

/** One line of the audioscript as shown: a turn of the book, or a narrator line from the recording. `offset` is where its words begin in the whole part's word list. */
export interface Line {
  speaker?: string;
  narrator?: boolean;
  text: string;
  starts: number[];
  offset: number;
  /** The line begins inside a bold stretch (a turn split around a narrator line). */ bold?: boolean;
}

/**
 * The words of a turn as the timing files count them: the text with the {n} answer marks taken out, split on spaces. A bold stretch (the book's underlined proof) is written
 * with `**` stuck to its first and last word, which adds no word.
 */
export const wordsOf = (text: string): string[] => text.split(/\{\d+\}/).flatMap(piece => piece.split(/\s+/).filter(Boolean));

/** The character position just after the first `count` words of a text and the answer marks that follow them. */
function cutAfter(text: string, count: number): number {
  const re = /\{\d+\}|[^\s{]+/g;
  let seen = 0,
    end = 0,
    m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (!m[0].startsWith('{')) {
      if (seen === count) break;
      seen++;
    }
    end = m.index + m[0].length;
  }
  return end;
}

/** Whether a timing file belongs to this audioscript (the same turns, the same number of words in each): a file made for older text is ignored. */
export function fits(times: unknown, transcript: ListeningPart['transcript']): times is WordTimes {
  const t = times as Partial<WordTimes> | null;
  if (!t || !Array.isArray(t.turns) || !Array.isArray(t.narrator) || t.turns.length !== transcript.length) return false;
  const numbers = (a: unknown) => Array.isArray(a) && a.every(x => typeof x === 'number' && Number.isFinite(x));
  return (
    t.turns.every((starts, i) => numbers(starts) && starts.length === wordsOf(transcript[i].text).length) &&
    t.narrator.every(
      n =>
        numbers(n.words) &&
        n.words.length === n.text.split(/\s+/).filter(Boolean).length &&
        n.before >= 0 &&
        n.before <= transcript.length &&
        (n.at === undefined ||
          (Number.isInteger(n.at) &&
            n.at >= 0 &&
            (n.at === 0 || (n.before < transcript.length && n.at < wordsOf(transcript[n.before].text).length)))),
    ) &&
    (t.silent === undefined || (Array.isArray(t.silent) && t.silent.every(g => numbers([g.from, g.to]) && g.from < g.to)))
  );
}

/**
 * The lines to show, in order: the book's turns, with each narrator line before the turn it was heard before, or, where it has `at`, inside the turn it interrupts (the
 * turn then shows as two lines of the same speaker). Without timings, only the book's turns, with no times.
 */
export function linesOf(transcript: ListeningPart['transcript'], times: WordTimes | null): Line[] {
  const lines: Line[] = [];
  let offset = 0;
  const add = (line: Omit<Line, 'offset'>) => {
    lines.push({ ...line, offset });
    offset += line.starts.length || wordsOf(line.text).length;
  };
  const narrate = (n: WordTimes['narrator'][number]) => add({ speaker: 'Narrator', narrator: true, text: n.text, starts: n.words });
  transcript.forEach((turn, i) => {
    const starts = times?.turns[i] ?? [];
    let text = turn.text,
      first = 0,
      bold = false;
    for (const n of (times?.narrator ?? []).filter(n => n.before === i).sort((a, b) => (a.at ?? 0) - (b.at ?? 0) || a.start - b.start)) {
      if (n.at && n.at > first) {
        const cut = cutAfter(text, n.at - first);
        const head = text.slice(0, cut).trim();
        add({ speaker: turn.speaker, text: head, starts: starts.slice(first, n.at), bold });
        text = text.slice(cut).trim();
        first = n.at;
        if ((head.match(/\*\*/g) ?? []).length % 2 === 1) bold = !bold; // the stretch goes on after the narrator
      }
      narrate(n);
    }
    add({ speaker: turn.speaker, text, starts: starts.slice(first), bold });
  });
  for (const n of times?.narrator ?? []) if (n.before >= transcript.length) narrate(n);
  return lines;
}

/** The index of the word being said at second `t`: the last word that has started, or -1 before the first. `starts` is every word's start, in order. */
export function wordAt(starts: number[], t: number): number {
  let lo = 0,
    hi = starts.length - 1,
    found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}
