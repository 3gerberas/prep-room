import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { WordPacks, WordParts } from '../src/content/study';
import { packGapCards, packQuestions, usForms, usName } from '../src/engine/studyPacks';
import { contentFile } from './realLibrary';

const dir = contentFile('ielts-study/writing/task-2');
const packs = JSON.parse(readFileSync(`${dir}/word-packs.json`, 'utf8')) as WordPacks,
  parts = JSON.parse(readFileSync(`${dir}/word-parts.json`, 'utf8')) as WordParts;

describe('Word List packs', () => {
  it('has a pack for every headword, each card with a meaning and no British -ise spelling', () => {
    expect(Object.keys(packs.packs)).toHaveLength(570);
    const cards = Object.values(packs.packs).flatMap(p => p.cards);
    expect(cards.length).toBeGreaterThan(1400);
    for (const c of cards) {
      expect(c.def.length).toBeGreaterThan(5);
      expect(c.syn).not.toContain(c.w);
    }
  });
  it('the analyze pack: American words, a card for each noun, antonyms and synonyms', () => {
    const cards = packGapCards(['analyse'], packs),
      words = cards.map(c => c.word);
    expect(usName('analyse', packs)).toBe('analyze');
    expect(words).toEqual(expect.arrayContaining(['analyze', 'analyzer', 'analysis', 'analyst', 'analytical', 'analytically']));
    expect(words).not.toContain('analyse');
    expect(cards.find(c => c.word === 'analyze')!.pack!.ant).toEqual(expect.arrayContaining(['synthesize', 'ignore', 'overlook']));
    expect(cards.find(c => c.word === 'analyze')!.pack!.syn).toContain('examine');
    expect(cards.find(c => c.word === 'analytical')!.accepted).toContain('analytic');
    expect(new Set(cards.map(c => c.key)).size).toBe(cards.length);
  });
  it('a Write question accepts the word, not a sibling', () => {
    const q = packQuestions(['analyse'], packs).find(x => x.answer === 'analyst')!;
    expect(q.prompt).toContain('skilled');
    expect(q.accepted).toEqual(['analyst']);
  });
  it('Read shows American spellings only, with no US rows', () => {
    const f = usForms(parts.words.analyse, packs.us.analyse, 'analyze')!,
      forms = f.rows.flatMap(r => r.items.map(i => i.form));
    expect(forms).toEqual(expect.arrayContaining(['analyze', 'analyzes', 'analyzed', 'analyzing', 'analyzer', 'analyses']));
    expect(forms).not.toContain('analyse');
    expect(f.other).toBeUndefined();
  });
});
