/**
 * Linking Words as gap cards, like Trend Words' (the user, 2026-12-07): the file's own example sentence with the linking word left out and its first letter
 * showing. The file's own sentence is used where it has one; for the other markers there is an example sentence of ours (`linking-gaps.json`, `ours`). A sentence's
 * marker group in the file ("moreover, furthermore, in addition") says which other markers fit, and ours list theirs; the back of the card shows the word's job at each level.
 */
import type { LinkingGaps, LinkingWords } from '../content/study';
import { markerKey, markerJobs } from './study';
import type { GapCard } from './studyTask1';
import type { WriteQuestion } from './studyWrite';

/** The short names of the table's three levels, as the card's rows. */
export const LEVEL_NAMES = ['Basic', 'More Formal', 'Most Formal'] as const;

const whole = (m: string) => new RegExp(`(?<![\\w’-])${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w’-])`, 'i');
const listed = (text: string) =>
  text
    .split(',')
    .map(x => x.replace(/\([^)]*\)/g, '').trim())
    .filter(Boolean);

export function linkingGapCards(d: LinkingWords, extra: LinkingGaps): GapCard[] {
  const jobs = markerJobs(d.table),
    sources = [
      ...d.examples.map(g => ({ markers: g.markers, sentences: g.examples })),
      ...d.connectors.flat().map(c => ({ markers: c.connectors, sentences: [c.example] })),
    ];
  const back = (m: string) => {
    const mine = [...new Set(jobs.get(m)!.map(j => j.meaning))];
    return {
      group: mine.join(', '),
      link: mine.map(name => ({
        name,
        levels: LEVEL_NAMES.map((level, i) => ({ name: level, words: d.table.find(r => r.meaning === name)!.levels[i] })),
      })),
    };
  };
  const fit = (list: readonly string[], m: string) => list.filter(o => o !== m && jobs.has(o) && !o.includes('…'));
  return [...jobs.keys()]
    .filter(m => !m.includes('…'))
    .flatMap<GapCard>(m => {
      const at = whole(m),
        src = sources.find(s => listed(s.markers).includes(m) && s.sentences.some(x => at.test(x))),
        own = extra.gaps[m];
      if (src) {
        const sentence = src.sentences.find(x => at.test(x))!,
          hit = at.exec(sentence)!;
        return [
          {
            key: `s:${markerKey(m)}`,
            word: m,
            ...back(m),
            before: sentence.slice(0, hit.index),
            after: sentence.slice(hit.index + hit[0].length),
            gap: hit[0],
            accepted: [m],
            others: fit(listed(src.markers), m),
            ours: false,
          },
        ];
      }
      if (!own) return [];
      const at2 = own.sentence.indexOf(own.gap);
      return [
        {
          key: `s:${markerKey(m)}`,
          word: m,
          ...back(m),
          before: own.sentence.slice(0, at2),
          after: own.sentence.slice(at2 + own.gap.length),
          gap: own.gap,
          accepted: own.accepted ?? [m],
          others: fit(own.fits ?? [], m),
          ours: true,
        },
      ];
    });
}

export const linkingGapQuestions = (d: LinkingWords, extra: LinkingGaps): WriteQuestion[] =>
  linkingGapCards(d, extra).map(c => ({
    key: c.key,
    prompt: `${c.before}____${c.after}`,
    ask: ['', '', ''],
    accepted: c.accepted,
    answer: c.gap,
    label: 'Answer',
    gap: c,
  }));
