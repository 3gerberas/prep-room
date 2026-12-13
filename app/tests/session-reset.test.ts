import { it, expect } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { library } from '../src/content/library';
import { createAttempt, transition } from '../src/engine/attempts';
import { createExam } from '../src/engine/exam';
import { createDrill } from '../src/engine/progress';
import { writeAttempt } from '../src/storage/attempts';
import { writeExam } from '../src/storage/exams';
import { writeRecovered } from '../src/storage/recovery';
import { makeBackup, clearSessions, snapshot, importBackup } from '../src/storage/backups';
import { realLibrary } from './realLibrary';
it.skipIf(!realLibrary)('clears primary and recovery stores and permits a complete restore from the exported backup', async () => {
  const f = new IDBFactory(),
    a = createAttempt('test-1/quant-first', library.version);
  const updated = transition(a, { type: 'mark', positionId: library.sections[a.sectionId].positions[0].id });
  const e = createExam(library, { testId: 'test-1', routes: { quant: 'easy', verbal: 'easy' }, multiplier: 1 });
  const d = createDrill([library.sections[a.sectionId].positions[0].id], library);
  await writeAttempt(a, f);
  await writeRecovered('attempts', updated, f);
  await writeExam(e, f);
  await writeRecovered('exams', e, f);
  await writeRecovered('drills', d, f);
  const backup = await makeBackup(library, f);
  await clearSessions(backup, library, f);
  expect(await snapshot(f)).toEqual({ attempts: [], exams: [], drills: [], essays: [], ielts: [], study: [] });
  await importBackup(backup, library, f);
  const restored = await makeBackup(library, f);
  expect(restored.attempts).toEqual(backup.attempts);
  expect(restored.exams).toEqual(backup.exams);
  expect(restored.drills).toEqual(backup.drills);
});
it('refuses a stale backup without deleting newer progress', async () => {
  const f = new IDBFactory(),
    a = createAttempt('test-1/quant-first', library.version);
  await writeAttempt(a, f);
  const backup = await makeBackup(library, f);
  await writeAttempt(transition(a, { type: 'navigate', index: 1 }), f);
  await expect(clearSessions(backup, library, f)).rejects.toThrow('fresh backup');
  expect((await snapshot(f)).attempts[0].currentIndex).toBe(1);
});
