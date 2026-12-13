import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { WordList, WordMeanings } from '../src/content/study';
import { meaningGapCards, meaningQuestions } from '../src/engine/studyMeanings';
import { checkGap } from '../src/engine/studyTask1';
import { contentFile, realLibrary } from './realLibrary';

const dir = contentFile('ielts-study/writing/task-2');
const words = JSON.parse(readFileSync(`${dir}/words.json`, 'utf8')) as WordList;
const meanings = JSON.parse(readFileSync(`${dir}/word-meanings.json`, 'utf8')) as WordMeanings;
const heads = words.sublists.flatMap(s => s.words.map(w => w.word));
const cards = meaningGapCards(heads, meanings),
  of = (head: string) => cards.filter(c => c.word === head);

describe('Word List meaning cards (the user, 2026-12-07)', () => {
  it.skipIf(!realLibrary)('has a card for each meaning of each headword, with a key of its own', () => {
    expect(cards).toHaveLength(Object.values(meanings.words).reduce((n, v) => n + v.length, 0));
    expect(new Set(cards.map(c => c.key)).size).toBe(cards.length);
    expect(cards.length).toBeGreaterThan(1000);
  });
  it.skipIf(!realLibrary)('asks a definition and takes the headword, and another word that shares the meaning fits', () => {
    const first = of('process')[0];
    expect(first).toMatchObject({
      key: 'm:process:0',
      def: 'a particular course of action intended to achieve a result',
      group: 'Noun',
      gap: 'process',
    });
    expect(checkGap(first, 'process').verdict).toBe('right');
    expect(checkGap(first, 'procedure').verdict).toBe('fits');
    expect(checkGap(first, 'proces').verdict).toBe('almost');
    expect(checkGap(first, 'product').verdict).toBe('wrong');
  });
  it.skipIf(!realLibrary)("shows a word's every meaning on its back with this card marked", () => {
    const list = of('issue');
    expect(list.length).toBeGreaterThan(1);
    list.forEach((c, i) => {
      expect(c.meanings!.map(m => m.here)).toEqual(list.map((_, k) => k === i));
      expect(c.meanings!.map(m => m.def)).toEqual(list.map(x => x.def));
    });
  });
  it('never gives the word away in its own definition', () => {
    const family = new Map(words.sublists.flatMap(s => s.words.map(w => [w.word, new Set([w.word, ...w.family])] as const)));
    for (const c of cards)
      for (const w of c.def!.toLowerCase().match(/[a-z]+/g)!) expect(family.get(c.word)!.has(w), `${c.word}: ${c.def}`).toBe(false);
  });
  it.skipIf(!realLibrary)('is a Write question too', () => {
    const q = meaningQuestions(['process'], meanings);
    expect(q[0]).toMatchObject({ key: 'm:process:0', answer: 'process', accepted: ['process'] });
    expect(q[0].gap!.def).toBe(q[0].prompt);
  });
});
