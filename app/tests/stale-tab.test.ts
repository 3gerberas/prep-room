import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { createAttempt, transition } from '../src/engine/attempts';
import { createEssay, transitionEssay } from '../src/engine/essays';
import { createExam, examAction } from '../src/engine/exam';
import { readAttempts, writeAttempt } from '../src/storage/attempts';
import { deleteSession, importBackup, makeBackup, restoreSession } from '../src/storage/backups';
import { readEssays, writeEssay } from '../src/storage/essays';
import { readExams, writeExam } from '../src/storage/exams';
import { adopt, CHANGED_ELSEWHERE, judgeWrite } from '../src/storage/recovery';
import { realLibrary } from './realLibrary';

const T0 = Date.parse('2026-11-09T10:00:00Z');
const newEssay = () =>
  createEssay({ id: 'e', promptId: null, task: 'issue', origin: 'My Own Prompt', promptText: 'A prompt.', timed: false }, T0);
const write = (e: ReturnType<typeof newEssay>, text: string, at: number) => transitionEssay(e, { type: 'write', text }, T0 + at);

describe('judging a save', () => {
  it('accepts a save only while the stored copy is still the one this tab loaded', () => {
    expect(judgeWrite(undefined, { revision: 0 })).toBe('put');
    expect(judgeWrite({ revision: 2 }, { revision: 3 }, 2)).toBe('put');
    expect(judgeWrite({ revision: 3 }, { revision: 3, status: 'x' }, 2)).toBe('refuse'); // another tab saved revision 3 first
    expect(judgeWrite({ revision: 2 }, { revision: 1 }, 2)).toBe('skip'); // a late older save from the same tab
    expect(judgeWrite(undefined, { revision: 1 }, 0)).toBe('refuse'); // deleted in another tab
  });
  it('treats a finished copy as final, and ignores an identical save', () => {
    expect(judgeWrite({ revision: 2, status: 'finished' }, { revision: 3, status: 'writing' })).toBe('refuse');
    expect(judgeWrite({ revision: 2, status: 'finished' }, { revision: 2, status: 'finished' }, 2)).toBe('skip');
  });
  it('keeps the old rule for a record this tab never loaded: the higher revision wins', () => {
    expect(judgeWrite({ revision: 2 }, { revision: 2, status: 'x' })).toBe('put');
    expect(judgeWrite({ revision: 2 }, { revision: 1 })).toBe('skip');
  });
});

describe('an older tab cannot damage saved work', () => {
  it('cannot reopen a finished essay', async () => {
    const f = new IDBFactory(),
      start = newEssay();
    await writeEssay(start, f);
    adopt('essays', [start], f); // tab one and the stale tab both open the essay at revision 0
    const draft = write(start, 'First tab draft', 1000),
      finished = transitionEssay(draft, { type: 'finish' }, T0 + 2000);
    await writeEssay(draft, f);
    await writeEssay(finished, f);
    adopt('essays', [start], f); // the stale tab's view
    await expect(writeEssay(write(start, 'Stale edit', 3000), f)).rejects.toThrow(CHANGED_ELSEWHERE);
    const [kept] = await readEssays(f);
    expect(kept.status).toBe('finished');
    expect(kept.text).toBe('First tab draft');
  });
  it('cannot erase an answer by clicking Next in a stale practice tab', async () => {
    const f = new IDBFactory(),
      first = createAttempt('s', 'v');
    await writeAttempt(first, f);
    adopt('attempts', [first], f);
    const answered = transition(first, { type: 'answer', positionId: 'p1', response: { kind: 'choices', selected: ['a'] } });
    await writeAttempt(answered, f); // tab one saves an answer (revision 1)
    adopt('attempts', [first], f); // the stale tab still shows revision 0
    await expect(writeAttempt(transition(first, { type: 'navigate', index: 1 }), f)).rejects.toThrow(CHANGED_ELSEWHERE);
    expect((await readAttempts(f))[0].responses.p1).toBeDefined();
  });
  it('cannot bring a deleted session back, but Undo still can', async () => {
    const f = new IDBFactory(),
      first = createAttempt('s', 'v');
    await writeAttempt(first, f);
    adopt('attempts', [first], f);
    await deleteSession('attempts', first.id, f);
    adopt('attempts', [first], f); // the stale tab still holds it
    await expect(writeAttempt(transition(first, { type: 'navigate', index: 1 }), f)).rejects.toThrow(CHANGED_ELSEWHERE);
    expect(await readAttempts(f)).toEqual([]);
    await deleteSession('attempts', first.id, f); // the tab that deleted it forgets it ...
    await restoreSession('attempts', first, f); // ... so its Undo brings it back
    expect((await readAttempts(f)).map(a => a.id)).toEqual([first.id]);
  });
  it.skipIf(!realLibrary)('cannot roll back a finished stage of a test that is still running', async () => {
    const f = new IDBFactory(),
      ID = 'ets-official-guide/test-1',
      ISSUE = `writing:${ID}/writing-issue`;
    const start = createExam(library, { testId: ID, untimed: true, multiplier: 1 }, T0, '11111111-1111-4111-8111-111111111111');
    await writeExam(start, f);
    adopt('exams', [start], f);
    const first = examAction(start, { type: 'essay', stageId: ISSUE, text: 'Done with this essay.' }, library, T0 + 1000);
    const moved = examAction(first, { type: 'finish', stageId: ISSUE }, library, T0 + 2000);
    await writeExam(first, f);
    await writeExam(moved, f); // tab one finishes the issue essay
    expect(moved.status).toBe('in_progress'); // the test as a whole is still open
    adopt('exams', [start], f); // the stale tab still shows the essay open
    const stale = examAction(start, { type: 'essay', stageId: ISSUE, text: 'Stale words.' }, library, T0 + 5000);
    await expect(writeExam(stale, f)).rejects.toThrow(CHANGED_ELSEWHERE);
    expect((await readExams(f))[0].revision).toBe(moved.revision);
  });
  it('still lets an imported session be edited and saved', async () => {
    const f = new IDBFactory(),
      a = createAttempt('test-1/quant-first', library.version, '22222222-2222-4222-8222-222222222222', '2026-10-28T10:00:00.000Z');
    const backup = {
      format: 'gre-studio-backup',
      schemaVersion: 1,
      exportedAt: a.createdAt,
      datasetVersion: library.version,
      attempts: [a],
      exams: [],
      drills: [],
      essays: [],
    } as const;
    await importBackup(structuredClone(backup) as never, library, f);
    const [loaded] = await readAttempts(f);
    adopt('attempts', [loaded], f);
    await writeAttempt(transition(loaded, { type: 'navigate', index: 1 }), f);
    expect((await readAttempts(f))[0].currentIndex).toBe(1);
  });
});
