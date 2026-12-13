import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type {
  LinkingGaps,
  LinkingWords,
  MapGaps,
  MapSheet,
  Numbers,
  TrendGaps,
  Trends,
  WordList,
  WordPacks,
  WordParts,
} from '../src/content/study';
import {
  answer,
  comesBack,
  counts,
  dayStart,
  dueTomorrow,
  moreNew,
  newProgress,
  nextCard,
  packDeckId,
  scheduled,
  stage,
  undone,
  withPerDay,
  type CardState,
  type Grade,
} from '../src/engine/study';
import { linkingGapCards } from '../src/engine/studyLinkingGaps';
import { directionGapCards, mapDecks, mapWordCards } from '../src/engine/studyMaps';
import { packGapCards } from '../src/engine/studyPacks';
import {
  askedWord,
  checkGap,
  gapFirst,
  numberCards,
  numberPhraseCards,
  trendFlipCards,
  trendGapCards,
  type GapCard,
} from '../src/engine/studyTask1';
import { DEFAULT_KINDS, wordQuestions } from '../src/engine/studyWrite';
import { contentFile, realLibrary } from './realLibrary';

/** The flashcard check of 2026-12-11: the scheduler against Anki's classic rules, and every deck's cards as the Study page builds them. */
const t1 = <T>(n: string) => JSON.parse(readFileSync(contentFile(`ielts-study/writing/task-1/${n}.json`), 'utf8')) as T;
const t2 = <T>(n: string) => JSON.parse(readFileSync(contentFile(`ielts-study/writing/task-2/${n}.json`), 'utf8')) as T;
const trends = t1<Trends>('trends'),
  gaps = t1<TrendGaps>('trend-gaps'),
  numbers = t1<Numbers>('numbers'),
  maps = t1<MapSheet>('maps'),
  mapGaps = t1<MapGaps>('map-gaps');
const words = t2<WordList>('words'),
  parts = t2<WordParts>('word-parts'),
  packs = t2<WordPacks>('word-packs'),
  linking = t2<LinkingWords>('linking'),
  linkingGaps = t2<LinkingGaps>('linking-gaps');
const heads = words.sublists.flatMap(s => s.words.map(w => w.word));

const MIN = 60_000,
  now = new Date(2026, 11, 11, 10, 0).getTime();
const day = (n: number) => {
  const d = new Date(dayStart(now));
  d.setDate(d.getDate() + n);
  return d.getTime();
};
const after = (card: CardState | undefined, ...grades: Grade[]) =>
  grades.reduce<CardState | undefined>((c, g) => scheduled(c, g, now), card)!;
const review = (ivl: number, ease = 2.5): CardState => ({ type: 'review', due: now, ivl, ease, step: 0, reps: 3, lapses: 0 });

describe('the scheduler, button by button', () => {
  it('a new card: Again 1m, Hard 6m (between the steps), Good 10m, Easy 4 days', () => {
    expect([1, 2, 3, 4].map(g => comesBack(scheduled(undefined, g as Grade, now), now))).toEqual(['1m', '6m', '10m', '4d']);
    expect(scheduled(undefined, 2, now).due - now).toBe(5.5 * MIN);
    expect(scheduled(undefined, 4, now)).toMatchObject({ type: 'review', ivl: 4, ease: 2.5, due: day(4) });
  });
  it('on the 10-minute step: Again back to 1m, Hard repeats 10m, Good graduates to 1 day, Easy to 4', () => {
    const step1 = after(undefined, 3);
    expect(step1).toMatchObject({ type: 'learn', step: 1 });
    expect([1, 2, 3, 4].map(g => comesBack(scheduled(step1, g as Grade, now), now))).toEqual(['1m', '10m', '1d', '4d']);
    expect(scheduled(step1, 1, now).step).toBe(0);
    expect(scheduled(step1, 3, now)).toMatchObject({ type: 'review', ivl: 1, due: day(1) });
  });
  it('a learned card: Hard ×1.2 (one day more at least), Good × ease, Easy × ease × 1.3, each at least a day past the one before', () => {
    expect([2, 3, 4].map(g => scheduled(review(1), g as Grade, now).ivl)).toEqual([2, 3, 4]);
    expect([2, 3, 4].map(g => scheduled(review(10), g as Grade, now).ivl)).toEqual([12, 25, 33]);
    expect(scheduled(review(10), 2, now).ease).toBeCloseTo(2.35);
    expect(scheduled(review(10), 3, now).ease).toBe(2.5);
    expect(scheduled(review(10), 4, now).ease).toBeCloseTo(2.65);
    expect(scheduled(review(36500), 4, now).ivl).toBe(36500);
  });
  it('a card answered late grows by the days it waited, as in Anki: Good by half of them, Easy by all, Hard by none', () => {
    const late = { ...review(10), due: day(-4) };
    expect([2, 3, 4].map(g => scheduled(late, g as Grade, now).ivl)).toEqual([12, 30, 46]);
    expect(scheduled({ ...review(10), due: day(0) }, 3, now).ivl).toBe(25);
  });
  it('Again on a learned card: relearn in 10m, ease down 0.2 (not below 1.3), a lapse; then Good is back in 1 day, Easy in 2, Hard 15m', () => {
    const lapsed = scheduled(review(30), 1, now);
    expect(lapsed).toMatchObject({ type: 'relearn', ivl: 1, lapses: 1, due: now + 10 * MIN });
    expect(lapsed.ease).toBeCloseTo(2.3);
    expect(scheduled(review(30, 1.4), 1, now).ease).toBe(1.3);
    expect([1, 2, 3, 4].map(g => comesBack(scheduled(lapsed, g as Grade, now), now))).toEqual(['10m', '15m', '1d', '2d']);
  });
  it('the study day starts at 4 a.m., and a 1-day card comes back at 4 a.m. tomorrow', () => {
    const late = new Date(2026, 11, 11, 23, 30).getTime(),
      early = new Date(2026, 11, 12, 3, 0).getTime();
    expect(dayStart(late)).toBe(dayStart(early));
    const c = scheduled(after(undefined, 3), 3, late);
    expect(new Date(c.due).getHours()).toBe(4);
    expect(new Date(c.due).getDate()).toBe(12);
  });
});

describe('a deck through a day', () => {
  const keys = Array.from({ length: 40 }, (_, i) => `c${i}`);
  it('serves new cards in order up to New Cards a Day, then says nothing is left; Study 10 More opens ten more', () => {
    let p = withPerDay(newProgress('writing-2/formal', now), 10, now);
    for (let i = 0; i < 10; i++) {
      const k = nextCard(p, keys, 'all', now)!;
      expect(k).toBe(`c${i}`);
      p = answer(p, k, 'all', 4, now);
    }
    expect(counts(p, keys, 'all', now)).toEqual({ fresh: 0, learning: 0, due: 0 });
    expect(nextCard(p, keys, 'all', now)).toBeNull();
    p = moreNew(p, 'all', 10, now);
    expect(counts(p, keys, 'all', now).fresh).toBe(10);
    expect(nextCard(p, keys, 'all', now)).toBe('c10');
  });
  it('a learning card comes back when due, and up to 20 minutes early once nothing else is left', () => {
    let p = withPerDay(newProgress('writing-2/formal', now), 10, now);
    p = answer(p, 'c0', 'all', 3, now); // back in 10 minutes
    expect(nextCard(p, keys, 'all', now)).toBe('c1');
    expect(counts(p, keys, 'all', now).learning).toBe(1);
    for (let i = 1; i < 10; i++) p = answer(p, `c${i}`, 'all', 4, now);
    expect(nextCard(p, keys, 'all', now)).toBe('c0'); // early, as nothing else is left
    expect(nextCard(p, keys, 'all', now - 11 * MIN)).toBeNull();
  });
  it('the new-card allowance is per deck, and a new day gives a fresh one', () => {
    let p = withPerDay(newProgress('writing-2/formal', now), 10, now);
    for (let i = 0; i < 10; i++) p = answer(p, `c${i}`, 'a', 4, now);
    expect(counts(p, keys, 'a', now).fresh).toBe(0);
    expect(counts(p, keys, 'b', now).fresh).toBe(10);
    expect(counts(p, keys, 'a', day(1) + MIN).fresh).toBe(10);
  });
  it('Easy cards are due in 4 days; Done for Today counts what comes tomorrow; Undo puts the card back as new', () => {
    let p = withPerDay(newProgress('writing-2/formal', now), 10, now);
    const before = p;
    p = answer(p, 'c0', 'all', 3, now);
    p = answer(p, 'c0', 'all', 3, now + 10 * MIN);
    expect(stage(p, 'c0')).toBe('learned');
    expect(dueTomorrow(p, keys, now)).toBe(1);
    expect(counts(p, keys, 'all', day(1)).due).toBe(1);
    const back = undone(before, p, now);
    expect(stage(back, 'c0')).toBe('new');
    expect(back.revision).toBeGreaterThan(p.revision);
  });
  it('a deck id for packs stays within 40 characters however many are chosen', () => {
    expect(packDeckId('kr', heads).length).toBeLessThanOrEqual(40);
    expect(packDeckId('f', [])).toBe('f');
  });
});

/** Every gap card: the sentence holds the gap, its first letter is written, the word is right, another word that fits is counted, the first letter alone is not right. */
const checkGaps = (cards: GapCard[]) => {
  expect(new Set(cards.map(c => c.key)).size).toBe(cards.length);
  for (const c of cards) {
    expect(c.gap.length, c.key).toBeGreaterThan(1);
    expect(gapFirst(c.gap), c.key).toBe(c.gap[0]);
    expect(checkGap(c, c.gap).verdict, c.key).toBe('right');
    expect(checkGap(c, c.gap.toUpperCase()).verdict, c.key).toBe('right');
    expect(checkGap(c, gapFirst(c.gap)).verdict, c.key).not.toBe('right');
    for (const o of c.others) expect(['right', 'fits'], `${c.key}: ${o}`).toContain(checkGap(c, o).verdict);
  }
};

describe('every deck as the Study page builds it', () => {
  it.skipIf(!realLibrary)(
    'Trend Words: 13 flip cards; every Write card is checkable; Mixed pairs each flip card with a Write card of its movement',
    () => {
      const flips = trendFlipCards(trends),
        write = trendGapCards(trends, gaps),
        byKey = new Map(write.map(c => [c.key, c]));
      expect(flips).toHaveLength(13);
      expect(write).toHaveLength(135);
      checkGaps(write);
      for (const f of flips) {
        const w = byKey.get(`s:${askedWord(f.group)}`);
        expect(w, f.key).toBeDefined();
        expect(
          f.group.parts.flatMap(p => p.words),
          f.key,
        ).toContain(w!.word);
      }
      for (const c of write)
        expect(c.before + c.gap + c.after, c.key).toMatch(new RegExp(c.gap.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
    },
  );
  it('Numbers and Dates: both fronts have one card per number, each front and back filled', () => {
    const term = numberCards(numbers),
      phrase = numberPhraseCards(numbers);
    expect(phrase).toHaveLength(term.length);
    expect(new Set(term.map(c => c.key)).size).toBe(term.length);
    expect(new Set(phrase.map(c => c.key)).size).toBe(phrase.length);
    for (const c of term) {
      expect(c.front.trim(), c.key).not.toBe('');
      expect(c.say.length, c.key).toBeGreaterThan(0);
    }
    for (const c of phrase) {
      expect(c.front.trim(), c.key).not.toBe('');
      expect(c.back.trim(), c.key).not.toBe('');
    }
  });
  it.skipIf(!realLibrary)('Describing Maps: six decks, eight directions each in the compass decks, and every word card checkable', () => {
    expect(mapDecks(maps).map(d => d.id)).toEqual(['compass-read', 'compass-point', 'group-1', 'group-2', 'group-3', 'group-4']);
    expect(directionGapCards(mapGaps)).toHaveLength(8);
    const byGroup = mapWordCards(maps, mapGaps);
    for (const g of maps.groups) {
      expect(byGroup.get(g.name)!.length, g.name).toBe(g.rows.length);
      checkGaps(byGroup.get(g.name)!);
    }
    checkGaps(directionGapCards(mapGaps));
  });
  it.skipIf(!realLibrary)(
    'Linking Words: a flip card per job, a Write card per marker but the two-part ones, and Mixed finds a Write card for every job',
    () => {
      const write = linkingGapCards(linking, linkingGaps),
        byKey = new Map(write.map(c => [c.key, c]));
      expect(write).toHaveLength(80);
      checkGaps(write);
      for (const r of linking.table)
        expect(
          r.levels.flat().some(w => [...byKey.values()].some(c => c.word === w)),
          r.meaning,
        ).toBe(true);
    },
  );
  it.skipIf(!realLibrary)(
    'Word List, Packs: every pack row counts exactly the cards its deck serves, the keys are unique and every card checkable',
    () => {
      const all = packGapCards(heads, packs);
      expect(new Set(all.map(c => c.key)).size).toBe(all.length);
      expect(heads.filter(h => !packGapCards([h], packs).length)).toEqual(['despite', 'whereas', 'via', 'albeit']); // no forms, so no cards: Cards and Write leave them out
      for (const h of heads) {
        const cards = packGapCards([h], packs);
        expect(
          cards.map(c => c.key),
          h,
        ).toEqual(packs.packs[h].cards.map(c => `k:${h}:${c.pos}:${c.w}`));
        for (const c of cards) {
          expect(c.def!.trim(), c.key).not.toBe('');
          expect(checkGap(c, c.gap).verdict, c.key).toBe('right');
        }
      }
    },
  );
  it('Word List, Forms: one pack’s deck is exactly that pack’s share of all the forms cards, with each front and answer filled', () => {
    const qs = wordQuestions(parts, heads).filter(q => DEFAULT_KINDS.includes(q.kind!));
    expect(new Set(qs.map(q => q.key)).size).toBe(qs.length);
    for (const h of heads) {
      const one = wordQuestions(parts, [h])
        .filter(q => DEFAULT_KINDS.includes(q.kind!))
        .map(q => q.key);
      expect(one, h).toEqual(qs.filter(q => q.family === h).map(q => q.key));
    }
    for (const q of qs) {
      expect(q.prompt.trim(), q.key).not.toBe('');
      expect(q.answer.trim(), q.key).not.toBe('');
    }
  });
});
