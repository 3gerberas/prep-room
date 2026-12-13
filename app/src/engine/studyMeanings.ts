/**
 * The Word List's Meanings cards (the user, 2026-12-07): a definition in front and the word to give, so a word with several meanings has a card for each.
 * The definitions are WordNet's (`word-meanings.json`, made by `tools/data/build_study_meanings.py`); none are written by us. Another word that shares
 * the meaning (`fits`) also counts in Write. Keys are `m:<headword>:<n>`, the meaning's place in the file.
 */
import type { Part, WordMeanings } from '../content/study';
import type { GapCard } from './studyTask1';
import type { WriteQuestion } from './studyWrite';

export const partName = (p: Part) => p[0].toUpperCase() + p.slice(1);

/** One gap card for each meaning of each headword given, in the order given. */
export function meaningGapCards(heads: string[], m: WordMeanings): GapCard[] {
  return heads.flatMap(head => {
    const all = m.words[head] ?? [],
      list = all.map((x, i) => ({ pos: partName(x.pos), def: x.def, here: false, i }));
    return all.map<GapCard>((x, i) => ({
      key: `m:${head}:${i}`,
      word: head,
      group: partName(x.pos),
      before: '',
      after: '',
      gap: head,
      accepted: [head],
      others: x.fits,
      ours: false,
      def: x.def,
      meanings: list.map(l => ({ pos: l.pos, def: l.def, here: l.i === i })),
    }));
  });
}

export const meaningQuestions = (heads: string[], m: WordMeanings): WriteQuestion[] =>
  meaningGapCards(heads, m).map(c => ({
    key: c.key,
    prompt: c.def!,
    ask: ['', '', ''],
    accepted: c.accepted,
    answer: c.gap,
    label: 'Answer',
    gap: c,
  }));
