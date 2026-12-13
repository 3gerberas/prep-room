import { IDBFactory } from 'fake-indexeddb';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import {
  notesIn,
  parseMarks,
  plainText,
  type Band6,
  type EssayRules,
  type FormalWords,
  type LinkingWords,
  type WordList,
} from '../src/content/study';
import { parseBackup } from '../src/engine/backup';
import {
  answer,
  cleanCardProgress,
  comesBack,
  counts,
  dayStart,
  dueTomorrow,
  isCardProgress,
  markerJobs,
  markerKey,
  moreNew,
  newProgress,
  nextCard,
  pairKeys,
  quiz,
  scheduled,
  stage,
  undone,
  withPerDay,
  type CardProgress,
  type Grade,
} from '../src/engine/study';
import { mergeSync, type SyncState } from '../src/engine/sync';
import { createHub } from '../src/offline/syncHub';
import { clearSessions, importBackup, makeBackup, snapshot } from '../src/storage/backups';
import { readCardProgress, writeCardProgress } from '../src/storage/study';
import { applySync, localState } from '../src/storage/syncStore';
import { contentFile, realLibrary } from './realLibrary';

const T0 = new Date(2026, 11, 5, 10, 0).getTime(); // 10 a.m. on the device's clock
const MIN = 60_000,
  DAY = 86_400_000;
const fixed = () => 0.5;

describe('study cards', () => {
  it('a new card learns over 1 and 10 minutes, then comes back in 1 day; Easy skips to 4 days; the buttons say when', () => {
    const fresh = (g: Grade) => scheduled(undefined, g, T0);
    expect([1, 2, 3, 4].map(g => comesBack(fresh(g as Grade), T0))).toEqual(['1m', '6m', '10m', '4d']);
    const step2 = fresh(3);
    expect([1, 2, 3, 4].map(g => comesBack(scheduled(step2, g as Grade, T0), T0))).toEqual(['1m', '10m', '1d', '4d']);
    const learned = scheduled(step2, 3, T0);
    expect([learned.type, learned.ivl, learned.ease, learned.reps]).toEqual(['review', 1, 2.5, 2]);
    expect(learned.due).toBe(dayStart(T0) + DAY); // 4 a.m. tomorrow
  });
  it('a learned card grows by its ease; Hard and Easy change the ease; Again relearns over 10 minutes and lowers it', () => {
    const card = { type: 'review' as const, due: T0, ivl: 3, ease: 2.5, step: 0, reps: 4, lapses: 0 };
    expect([1, 2, 3, 4].map(g => comesBack(scheduled(card, g as Grade, T0), T0))).toEqual(['10m', '4d', '8d', '10d']);
    expect([scheduled(card, 2, T0).ease, scheduled(card, 4, T0).ease]).toEqual([2.35, 2.65]);
    const lapse = scheduled(card, 1, T0);
    expect([lapse.type, lapse.ease, lapse.lapses, lapse.due - T0]).toEqual(['relearn', 2.3, 1, 10 * MIN]);
    expect(scheduled(lapse, 3, T0).ivl).toBe(1);
    expect(scheduled({ ...card, ivl: 100 }, 3, T0).ivl).toBe(250);
    expect(comesBack(scheduled({ ...card, ivl: 100 }, 3, T0), T0)).toBe('8.3mo');
    expect(scheduled({ ...card, ease: 1.3 }, 1, T0).ease).toBe(1.3);
  });
  it('a day starts at 4 a.m.: at 2 a.m. it is still the day before', () => {
    expect(dayStart(T0)).toBe(new Date(2026, 11, 5, 4).getTime());
    expect(dayStart(new Date(2026, 11, 6, 2).getTime())).toBe(new Date(2026, 11, 5, 4).getTime());
  });
  it('the queue: due learning first, then learned cards due today, then new cards in order up to the day’s limit; Undo puts the record back as newer', () => {
    const deck = ['a', 'b', 'c', 'd'];
    let p = withPerDay(newProgress('writing-2/formal', T0), 10, T0);
    p = { ...p, perDay: 2 } as CardProgress; // a small limit for the test (the screen offers 10, 20 or 30)
    expect(counts(p, deck, 'all', T0)).toEqual({ fresh: 2, learning: 0, due: 0 });
    expect(nextCard(p, deck, 'all', T0)).toBe('a');
    const before = p;
    p = answer(p, 'a', 'all', 3, T0); // a: learning, back in 10 minutes
    expect(counts(p, deck, 'all', T0)).toEqual({ fresh: 1, learning: 1, due: 0 });
    expect(nextCard(p, deck, 'all', T0)).toBe('b');
    p = answer(p, 'b', 'all', 4, T0); // b: learned, 4 days
    expect(counts(p, deck, 'all', T0)).toEqual({ fresh: 0, learning: 1, due: 0 });
    expect(nextCard(p, deck, 'all', T0)).toBe('a'); // nothing else: up to 20 minutes early
    p = answer(p, 'a', 'all', 3, T0 + 10 * MIN);
    expect(nextCard(p, deck, 'all', T0 + 11 * MIN)).toBeNull();
    expect(dueTomorrow(p, deck, T0)).toBe(1);
    p = moreNew(p, 'all', 10, T0);
    expect(nextCard(p, deck, 'all', T0 + 11 * MIN)).toBe('c');
    expect(counts(p, deck, 'all', T0 + DAY)).toEqual({ fresh: 2, learning: 0, due: 1 }); // a new day: new cards again, and a is due
    expect(stage(p, 'a')).toBe('learned');
    expect(stage(p, 'c')).toBe('new');
    const back = undone(before, p, T0);
    expect([back.revision, back.cards]).toEqual([p.revision + 1, {}]);
  });
  it('a marker can do several jobs; the quiz asks only markers with one job, with four different choices including the right one', () => {
    const table = [
      { meaning: 'Addition', levels: [['also'], ['besides'], ['moreover']] },
      { meaning: 'Time', levels: [['also', 'now'], [], []] },
      { meaning: 'Contrast', levels: [['however'], [], []] },
      { meaning: 'Example', levels: [['for example'], [], []] },
    ];
    const jobs = markerJobs(table);
    expect(jobs.get('also')).toEqual([
      { meaning: 'Addition', level: 0 },
      { meaning: 'Time', level: 0 },
    ]);
    const qs = quiz(
      jobs,
      table.map(r => r.meaning),
      10,
      Math.random,
    );
    expect(qs.map(q => q.marker)).not.toContain('also');
    expect(qs).toHaveLength(5);
    for (const q of qs) {
      expect(new Set(q.options).size).toBe(4);
      expect(q.options).toContain(q.job.meaning);
    }
  });
  it('a Linking marker keeps the key it was saved under before its dots were formatted (2026-12-05)', () => {
    expect(markerKey('not only … but also')).toBe('not only... but also');
    expect(markerKey('in addition')).toBe('in addition');
  });
  it('names a pair by the file’s number, with b for a number used twice', () => {
    expect(pairKeys([{ n: 36 }, { n: 37 }, { n: 37 }, { n: 38 }])).toEqual(['36', '37', '37b', '38']);
  });
  it('refuses a malformed record, and reads a version 1 record (Know It / Not Yet) as a fresh start', () => {
    const p = answer(newProgress('writing-2/words', T0), 'area', 'all', 3, T0);
    expect(isCardProgress(p)).toBe(true);
    expect(isCardProgress(withPerDay(newProgress('writing-2/formal', T0), 10, T0))).toBe(true); // New Cards a Day chosen before any answer: no day yet (2026-12-05, it was refused and stopped Settings, My Sessions and the update)
    expect(isCardProgress({ ...p, today: { ...p.today, day: '5 Dec' } })).toBe(false);
    expect(isCardProgress({ ...p, id: '../x' })).toBe(false);
    expect(isCardProgress({ ...p, perDay: 7 })).toBe(false);
    expect(isCardProgress({ ...p, cards: { area: { ...p.cards.area, ease: 0.5 } } })).toBe(false);
    expect(isCardProgress({ ...p, cards: { area: { ...p.cards.area, type: 'other' } } })).toBe(false);
    const old = {
      schemaVersion: 1,
      id: 'writing-2/formal',
      revision: 3,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      known: ['2'],
      notYet: [],
    };
    expect(isCardProgress(old)).toBe(true);
    expect(isCardProgress({ ...old, known: ['a', 'a'] })).toBe(false);
    expect(cleanCardProgress(old as never)).toMatchObject({ schemaVersion: 2, id: 'writing-2/formal', revision: 3, cards: {}, perDay: 20 });
  });
});

describe('study card progress is saved', () => {
  const progress = (id: string, known: string[]) => known.reduce((p, k, i) => answer(p, k, 'all', 4, T0 + i + 1), newProgress(id, T0));
  it('on this device, and an older save never overwrites a newer one', async () => {
    const f = new IDBFactory(),
      p = progress('writing-2/words', ['analyse', 'area']);
    await writeCardProgress(p, f);
    await writeCardProgress(progress('writing-2/words', ['analyse']), f); // revision 1 after revision 2: skipped
    expect(await readCardProgress(f)).toEqual([p]);
  });
  it('in backups, added once on restore; a backup made before study cards existed still loads; Start Fresh clears it', async () => {
    const source = new IDBFactory(),
      target = new IDBFactory(),
      p = progress('writing-2/linking', ['however']);
    await writeCardProgress(p, source);
    const backup = await makeBackup(library, source);
    expect(backup.study).toEqual([p]);
    const parsed = parseBackup(JSON.stringify(backup), library);
    expect((await importBackup(parsed, library, target)).study).toBe(1);
    expect((await importBackup(parsed, library, target)).study).toBe(0);
    expect((await snapshot(target)).study).toEqual([p]);
    const { study: _, ...older } = backup;
    expect(parseBackup(JSON.stringify(older), library).study).toEqual([]);
    expect(() => parseBackup(JSON.stringify({ ...backup, study: [{ ...p, id: 'bad id' }] }), library)).toThrow();
    await clearSessions(backup, library, source);
    expect((await snapshot(source)).study).toEqual([]);
  });
  it('in the Mac’s sync file, and a sync file saved before study cards existed still merges', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gre-sync-study-')),
      a = new IDBFactory(),
      b = new IDBFactory();
    writeFileSync(
      join(dir, 'progress.json'),
      JSON.stringify({ records: { attempts: [], exams: [], drills: [], essays: [], ielts: [] }, markers: [] }),
    );
    const sync = async (f: IDBFactory) => {
      const hub = createHub(dir, () => library),
        answer = hub.sync(hub.code(), '127.0.0.1', { library: library.version, ...(await localState(f)) });
      expect(answer.status).toBe(200);
      return applySync(answer.body as SyncState, f);
    };
    await writeCardProgress(progress('writing-2/words', ['analyse']), a);
    await sync(a);
    expect(JSON.parse(readFileSync(join(dir, 'progress.json'), 'utf8')).records.study).toHaveLength(1);
    expect(await sync(b)).toBe(1);
    const later = answer((await readCardProgress(b))[0], 'area', 'all', 4, T0 + 99);
    await writeCardProgress(later, b);
    await sync(b);
    await sync(a);
    expect(await readCardProgress(a)).toEqual([later]);
    const old = { records: { attempts: [], exams: [], drills: [], essays: [], ielts: [] }, markers: [] } as unknown as SyncState;
    expect(mergeSync(old, await localState(a)).records.study).toEqual([later]);
  });
});

describe('the study sheets as loaded', () => {
  const sheet = <T>(name: string): T => JSON.parse(readFileSync(join(contentFile('ielts-study/writing/task-2'), `${name}.json`), 'utf8'));
  it.skipIf(!realLibrary)('Essay Rules are numbered 1 to 42 in order, the poster folded in (the user, 2026-12-05)', () => {
    const rules = sheet<EssayRules>('rules').rules;
    expect(rules.map(r => r.n)).toEqual(Array.from({ length: 42 }, (_, i) => i + 1));
    expect(rules.filter(r => r.from).map(r => r.n)).toEqual([3, 11, 14, 15, 21, 24, 25, 26]); // the poster's eight new rules
    expect(rules.every(r => r.title.endsWith('.') || r.title.endsWith('.*'))).toBe(true);
  });
  it('every paragraph of Band 6 to 7 parses, and every comment number has its note', () => {
    const b = sheet<Band6>('band6');
    for (const [paragraphs, notes] of [
      [b.answer, b.answerNotes],
      [b.corrected, b.correctedNotes],
    ] as const)
      for (const p of paragraphs) {
        const text = plainText(parseMarks(p), true);
        expect(text).not.toMatch(/\[[a-z0-9+-]*\]/);
        for (const n of notesIn(p)) expect(notes[n]).toBeTruthy();
      }
    expect(plainText(parseMarks('a [-]b [/][+]c [/]d'), false)).toBe('a c d');
  });
  it.skipIf(!realLibrary)('the cards: 570 headwords, one key per formal pair, and every Linking marker job from the table', () => {
    const words = sheet<WordList>('words'),
      formal = sheet<FormalWords>('formal'),
      linking = sheet<LinkingWords>('linking');
    expect(words.sublists.flatMap(s => s.words)).toHaveLength(570);
    const keys = pairKeys(formal.pairs);
    expect(new Set(keys).size).toBe(formal.pairs.length);
    const jobs = markerJobs(linking.table);
    expect([...jobs.values()].flat()).toHaveLength(linking.table.flatMap(r => r.levels.flat()).length);
    expect(
      quiz(
        jobs,
        linking.table.map(r => r.meaning),
        10,
        fixed,
      ),
    ).toHaveLength(10);
  });
});
