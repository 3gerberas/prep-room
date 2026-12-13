/**
 * The cards, the quiz and the Write questions of IELTS Writing Task 1's study sheets (Trend Words, Numbers and Dates, Describing Maps),
 * worked out from the sheets' data. A card's key is what its saved progress is filed under, so it must stay as it is.
 */
import type { Example, Numbers, Shape, TrendGaps, Trends } from '../content/study';
import type { Job } from './study';
import { check, normal, type Verdict, type WriteQuestion } from './studyWrite';

export type WordKind = 'Noun' | 'Verb' | 'Phrase' | 'Adjective' | 'Adverb';
/** One trend word: where it belongs (`group`), what kind of word it is, and its sentences. */
export type TrendCard = { key: string; front: string; group: string; kind: WordKind; eg: string[] };

const singular = (part: string): WordKind => part.replace(/s$/, '') as WordKind;

/** Every word of the eight directions and of the three groups of degree, one card each (no word is in two places). */
export function trendCards(t: Trends): TrendCard[] {
  const card = (e: Example, group: string, kind: WordKind): TrendCard => ({ key: e.w, front: e.w, group, kind, eg: e.eg ?? [] });
  return [
    ...t.groups.flatMap(g => g.parts.flatMap(p => p.words.map(w => card(w, g.name, singular(p.name))))),
    ...t.degree.flatMap(d => [...d.adverbs.map(w => card(w, d.name, 'Adverb')), ...d.adjectives.map(w => card(w, d.name, 'Adjective'))]),
  ];
}

/** Each word's one job for the quiz, as Linking Words' markers have theirs: the group it belongs to. */
export const trendJobs = (cards: readonly TrendCard[]): Map<string, Job[]> =>
  new Map(cards.map(c => [c.key, [{ meaning: c.group, level: 0 }]]));
export const trendGroups = (cards: readonly TrendCard[]) => [...new Set(cards.map(c => c.group))];

export type NumberCard = { key: string; front: string; say: string[] };
/** Numbers and Dates' cards: each number and how to say it in words, the percentages first. */
export const numberCards = (n: Numbers): NumberCard[] => [
  ...n.fractions.map(f => ({ key: `${f.n}%`, front: `${f.n}%`, say: f.say })),
  ...n.big.map(b => ({ key: b.n, front: b.n, say: [b.say] })),
];
const bare = (p: string) => p.replace(/ of$/, '');
export const numberQuestions = (n: Numbers): WriteQuestion[] =>
  numberCards(n).map(c => ({
    key: c.key,
    prompt: c.front,
    ask: ['Write how to ', 'say', ' this number in words'],
    accepted: [...new Set(c.say.flatMap(p => [p, bare(p)]))],
    answer: c.say.join(' / '),
    label: 'Say It as',
  }));

/** An answer-first card (the user, 2026-12-06): the group, or the way to say a number, on the front; what it names at the back. Its key has a prefix of its own, so the term-first cards keep their progress. */
export type AnswerCard = { key: string; front: string; hint?: string; back: string };

/** A movement of Trend Words (a direction, or a group of degree) with all its words by part of speech: what the Read sheet, the flip card and the gap card's answer list. */
export type TrendGroupView = { name: string; shape: Shape; note?: string; parts: { name: string; sub?: string; words: string[] }[] };
export function trendGroupViews(t: Trends): TrendGroupView[] {
  const part = (name: string, words: readonly Example[], sub?: string) =>
    words.length ? [{ name, ...(sub ? { sub } : {}), words: words.map(w => w.w) }] : [];
  return [
    ...t.groups.map(g => ({ name: g.name, shape: g.shape, note: g.note, parts: g.parts.flatMap(p => part(p.name, p.words)) })),
    ...t.degree.map(d => ({
      name: d.name,
      shape: d.shape,
      note: d.note,
      parts: [...part('Adverbs', d.adverbs, 'with verbs'), ...part('Adjectives', d.adjectives, 'with nouns')],
    })),
  ];
}
/** The flip card of a movement (the user, 2026-12-06): its picture and name on the front, every word and phrase at the back; one card for each movement. */
export type FlipCard = { key: string; group: TrendGroupView };
export const trendFlipCards = (t: Trends): FlipCard[] => trendGroupViews(t).map(group => ({ key: `d:${group.name}`, group }));
/** The word a movement is asked by in a Write card when a flip card stands beside it: its first verb, else its first word. */
export const askedWord = (g: TrendGroupView) => (g.parts.find(p => p.name === 'Verbs') ?? g.parts[0]).words[0];

/** Numbers and Dates: how to say it on the front (the other ways under it), the number at the back. */
export const numberPhraseCards = (n: Numbers): AnswerCard[] =>
  numberCards(n).map(c => ({
    key: `p:${c.key}`,
    front: c.say[0],
    hint:
      c.say.length > 1
        ? c.say
            .slice(1)
            .map(s => `or ${s}`)
            .join(' · ')
        : undefined,
    back: c.front,
  }));
/** The compass: eight directions, 45 degrees apart, clockwise from north. */
export const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
/** Which direction a marked phrase names ("to the north-east of" is 1). */
export const compassOf = (phrase: string) =>
  COMPASS.indexOf(/(?:north|south)-(?:east|west)|north|south|east|west/.exec(phrase.toLowerCase())![0] as (typeof COMPASS)[number]);
/** The sentences of the file that use each direction (a sentence that uses two is under both). */
export function compassSentences(sentences: readonly string[], ours: Record<string, readonly string[]> = {}): string[][] {
  const by: string[][] = COMPASS.map(() => []);
  for (const s of sentences)
    for (const m of s.matchAll(/\*\*([^*]+)\*\*/g)) {
      const i = compassOf(m[1]);
      if (!by[i].includes(s)) by[i].push(s);
    }
  return by.map((list, i) => (list.length ? list : [...(ours[COMPASS[i]] ?? [])])); // a direction the file never uses has sentences of ours
}

/** A gap card (the user, 2026-12-06): a picture of the movement and a sentence with one word left out; you write it. `others` are the other words of its
 * group and kind (their gaps), which also fit the picture; the file's sentence is used where it holds the word, and ours (`ours`) where it does not. */
export type GapCard = {
  key: string;
  word: string;
  group: string;
  kind?: WordKind;
  shape?: Shape;
  before: string;
  after: string;
  gap: string;
  accepted: string[];
  others: string[];
  ours: boolean;
  view?: TrendGroupView;
  link?: { name: string; levels: { name: string; words: string[] }[] }[]; // Linking Words' card: the word's jobs, each with its table row
  compass?: number;
  also?: boolean; // Describing Maps' card: a compass (the direction's number) above the sentence; the words that also fit under the answer
  pack?: { name: string; syn: string[]; ant: string[] }; // the Word List's Packs card: the pack's name, and the word's synonyms and antonyms
  def?: string;
  meanings?: { pos: string; def: string; here: boolean }[];
}; // the Word List's Meanings card: the definition asked, and every meaning of the word with this one marked

export function trendGapCards(t: Trends, g: TrendGaps): GapCard[] {
  const views = new Map(trendGroupViews(t).map(v => [v.name, v]));
  const cell = (group: string, kind: WordKind, shape: Shape, words: readonly Example[]): GapCard[] => {
    const spellings = (w: Example) => [g.gaps[w.w].gap, ...(g.gaps[w.w].also ?? [])];
    return words.map(w => {
      const e = g.gaps[w.w],
        at = e.sentence.indexOf(e.gap);
      return {
        key: `s:${w.w}`,
        word: w.w,
        group,
        kind,
        shape,
        before: e.sentence.slice(0, at),
        after: e.sentence.slice(at + e.gap.length),
        gap: e.gap,
        accepted: spellings(w),
        ours: !!e.ours,
        view: views.get(group)!,
        others: words.filter(o => o !== w).flatMap(spellings),
      };
    });
  };
  return [
    ...t.groups.flatMap(x => x.parts.flatMap(p => cell(x.name, singular(p.name), x.shape, p.words))),
    ...t.degree.flatMap(d => [...cell(d.name, 'Adverb', d.shape, d.adverbs), ...cell(d.name, 'Adjective', d.shape, d.adjectives)]),
  ];
}

/** The one letter shown in the blank: the word's first, so the sentence says where to start and not what to write. */
export const gapFirst = (gap: string) => gap[0];

/** Right; also fits (another word of the group that the picture and sentence take, not this card's); almost (a slip of a letter or two); or wrong. */
export type GapVerdict = Omit<Verdict, 'verdict'> & { verdict: Verdict['verdict'] | 'fits' };
export function checkGap(card: Pick<GapCard, 'accepted' | 'others' | 'gap'>, typed: string): GapVerdict {
  const r = check(typed, card.accepted);
  if (r.verdict !== 'right' && normal(typed) && card.others.some(o => normal(o) === normal(typed)))
    return { verdict: 'fits', near: card.gap, close: false };
  return r;
}

/** Trend Words' Write round: each word is a gap card (the picture without figures, the sentence, one letter); another word of the group that fits is also right. */
export const trendGapQuestions = (t: Trends, g: TrendGaps): WriteQuestion[] =>
  trendGapCards(t, g).map(c => ({
    key: c.key,
    prompt: `${c.before}____${c.after}`,
    ask: ['', '', ''],
    accepted: c.accepted,
    answer: c.gap,
    label: 'Answer',
    gap: c,
  }));
