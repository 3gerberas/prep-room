import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { library } from '../src/content/library';
import { createAttempt, transition } from '../src/engine/attempts';
import { createExam } from '../src/engine/exam';
import { createDrill } from '../src/engine/progress';
import { writeAttempt } from '../src/storage/attempts';
import { writeExam } from '../src/storage/exams';
import { writeRecovered } from '../src/storage/recovery';
import { deleteSession, restoreSession, snapshot } from '../src/storage/backups';

const section = library.sections['test-1/quant-first'],
  first = section.positions[0].id;
type Id = ReturnType<typeof crypto.randomUUID>;
const attempt = (id: Id) => createAttempt(section.id, library.version, id);
const exam = (id: Id) =>
  createExam(library, { testId: 'test-1', routes: { quant: 'easy', verbal: 'easy' }, multiplier: 1 }, Date.now(), id);

describe('deleting a saved session', () => {
  it('removes a practice session from its own store and from the recovery copy, leaving every other session alone', async () => {
    const f = new IDBFactory(),
      a = attempt('del-attempt-a-case-1'),
      b = attempt('del-attempt-b-case-1');
    await writeAttempt(a, f);
    await writeAttempt(b, f);
    await writeRecovered('attempts', transition(a, { type: 'mark', positionId: first }), f);
    await deleteSession('attempts', a.id, f);
    expect((await snapshot(f)).attempts.map(r => r.id)).toEqual([b.id]);
  });
  it('removes a timed test and a practice set or retry', async () => {
    const f = new IDBFactory(),
      e = exam('del-exam-a-case-1'),
      keep = exam('del-exam-b-case-1'),
      d = createDrill([first], library, undefined, 'del-drill-a-case-1'),
      d2 = createDrill([first], library, undefined, 'del-drill-b-case-1');
    await writeExam(e, f);
    await writeExam(keep, f);
    await writeRecovered('exams', e, f);
    await writeRecovered('drills', d, f);
    await writeRecovered('drills', d2, f);
    await deleteSession('exams', e.id, f);
    await deleteSession('drills', d.id, f);
    const left = await snapshot(f);
    expect(left.exams.map(r => r.id)).toEqual([keep.id]);
    expect(left.drills.map(r => r.id)).toEqual([d2.id]);
  });
  it('is harmless for a session that is already gone, and one session of another kind with the same id stays', async () => {
    const f = new IDBFactory(),
      a = attempt('del-same-id-case-1');
    await writeAttempt(a, f);
    await deleteSession('attempts', 'never-saved-case-1', f);
    await deleteSession('drills', a.id, f);
    expect((await snapshot(f)).attempts).toHaveLength(1);
  });
  it('can be undone: the restored session is exactly what was deleted', async () => {
    const f = new IDBFactory(),
      a = transition(attempt('del-undo-attempt-case-1'), { type: 'mark', positionId: first }),
      e = exam('del-undo-exam-case-1'),
      d = createDrill([first], library, undefined, 'del-undo-drill-case-1');
    await writeAttempt(a, f);
    await writeExam(e, f);
    await writeRecovered('drills', d, f);
    const before = await snapshot(f);
    await deleteSession('attempts', a.id, f);
    await deleteSession('exams', e.id, f);
    await deleteSession('drills', d.id, f);
    expect(await snapshot(f)).toEqual({ attempts: [], exams: [], drills: [], essays: [], ielts: [], study: [] });
    await restoreSession('attempts', a, f);
    await restoreSession('exams', e, f);
    await restoreSession('drills', d, f);
    expect(await snapshot(f)).toEqual(before);
  });
});
