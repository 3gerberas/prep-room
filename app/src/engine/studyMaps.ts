/**
 * Describing Maps' cards and Write round (the user, 2026-12-07): one card for each word, a sentence with the word left out, in a deck for each group of the file,
 * and the compass as two decks of eight (read the compass, or point the needle). Each word's sentence is the file's own; the direction sentences are too,
 * except east and north-west (`MapGaps`).
 */
import type { MapGaps, MapSheet } from '../content/study';
import { COMPASS, type GapCard } from './studyTask1';
import type { WriteQuestion } from './studyWrite';

export type MapDeck = { id: string; name: string };
export const READ_DECK = 'compass-read',
  POINT_DECK = 'compass-point';
/** The decks of the Cards tab, in the order of its list: the two compass decks, then a deck for each group. */
export const mapDecks = (m: MapSheet): MapDeck[] => [
  { id: READ_DECK, name: 'Directions: Read the Compass' },
  { id: POINT_DECK, name: 'Directions: Point the Needle' },
  ...m.groups.map((g, i) => ({ id: `group-${i + 1}`, name: g.name })),
];

const escaped = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A word's card: the sentence with the word cut out; the other words of its group that the sentence takes also fit. */
export const mapWordCards = (m: MapSheet, g: MapGaps): Map<string, GapCard[]> =>
  new Map(
    m.groups.map(group => [
      group.name,
      group.rows.map(r => {
        const at = r.eg.search(new RegExp(`(?<![A-Za-z-])${escaped(r.w)}(?![A-Za-z-])`));
        return {
          key: `s:${group.name}:${r.w}`,
          word: r.w,
          group: group.name,
          before: r.eg.slice(0, at),
          after: r.eg.slice(at + r.w.length),
          gap: r.w,
          accepted: [r.w],
          others: g.fits[`${group.name}/${r.w}`] ?? [],
          ours: false,
          also: true,
        };
      }),
    ]),
  );

/** A direction's card: its compass, the phrase for it ("to the north of") and a sentence that uses it. */
export function directionGapCards(g: MapGaps): GapCard[] {
  return COMPASS.map((name, at) => {
    const e = g.directions[name],
      i = e.sentence.indexOf(e.gap);
    return {
      key: `d:${name}`,
      word: name,
      group: 'Directions',
      before: e.sentence.slice(0, i),
      after: e.sentence.slice(i + e.gap.length),
      gap: e.gap,
      accepted: [e.gap, ...(e.accepted ?? [])],
      others: [],
      ours: !!e.ours,
      compass: at,
    };
  });
}

/** Every Write question: the eight directions, then the words by group. */
export const mapGapQuestions = (m: MapSheet, g: MapGaps): WriteQuestion[] =>
  [...directionGapCards(g), ...[...mapWordCards(m, g).values()].flat()].map(c => ({
    key: c.key,
    prompt: `${c.before}____${c.after}`,
    ask: ['', '', ''],
    accepted: c.accepted,
    answer: c.gap,
    label: 'Answer',
    gap: c,
  }));

/** Whether a saved deck id is one of Describing Maps' decks (an older record may name a deck that is gone). */
export const isMapDeck = (v?: string) => v === READ_DECK || v === POINT_DECK || /^group-[1-4]$/.test(v ?? '');
