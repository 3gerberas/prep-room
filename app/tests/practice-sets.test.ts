import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import type { Response } from '../src/content/types';
import { validateBackup } from '../src/engine/backup';
import { createDrill, drillAction, expireDrill, isDrill, observations, type DrillClock, type SetPlan } from '../src/engine/progress';
import { kindLabel, sessionRows } from '../src/engine/sessions';

const ids = ['test-1/quant-first-01', 'test-1/quant-first-02', 'test-1/quant-first-03'];
const plan: SetPlan = { subject: 'quant', tier: 'mixed', topic: 'algebra' };
const start = Date.parse('2026-03-01T10:00:00Z');
const clock: DrillClock = { durationSeconds: 300, startedAt: start, deadline: start + 300_000 };
const at = (ms: number) => new Date(ms).toISOString();
const answer: Response = { kind: 'choices', selected: ['x'] };
const timed = () =>
  createDrill(ids, library, at(start), '00000000-0000-0000-0000-000000000001', { title: 'Quant · Mixed · Algebra', plan, clock });

describe('a practice set record', () => {
  it('keeps its title, plan and clock, and still counts as a valid drill', () => {
    const d = timed();
    expect(d).toMatchObject({ title: 'Quant · Mixed · Algebra', plan, clock });
    expect(isDrill(d)).toBe(true);
    expect(createDrill(ids, library).plan).toBeUndefined();
    expect(createDrill(ids, library).title).toBe('Focused Retry');
  });
  it('rejects a bad plan or a clock whose deadline does not match its duration', () => {
    expect(isDrill({ ...timed(), plan: { ...plan, tier: 'extreme' } })).toBe(false);
    expect(isDrill({ ...timed(), plan: { ...plan, subject: 'writing' } })).toBe(false);
    expect(isDrill({ ...timed(), clock: { ...clock, deadline: clock.deadline + 5000 } })).toBe(false);
    expect(isDrill({ ...timed(), clock: { ...clock, durationSeconds: 0 } })).toBe(false);
  });
});

describe('a timed set', () => {
  it('takes answers before the deadline', () => {
    const d = drillAction(timed(), { type: 'answer', id: ids[0], response: answer }, at(start + 299_000));
    expect(d.status).toBe('in_progress');
    expect(d.responses[ids[0]]).toEqual(answer);
  });
  it('ignores an answer that arrives at or after the deadline and submits as of the deadline', () => {
    const late = drillAction(timed(), { type: 'answer', id: ids[0], response: answer }, at(clock.deadline));
    expect(late.status).toBe('submitted');
    expect(late.responses).toEqual({});
    expect(late.submittedAt).toBe(at(clock.deadline));
    expect(drillAction(late, { type: 'answer', id: ids[1], response: answer }, at(clock.deadline + 9000))).toBe(late);
  });
  it('expires only once the deadline has passed, and only a timed set', () => {
    expect(drillAction(timed(), { type: 'expire' }, at(start + 10_000)).status).toBe('in_progress');
    expect(drillAction(timed(), { type: 'expire' }, at(clock.deadline + 1)).status).toBe('submitted');
    const untimed = createDrill(ids, library, at(start), undefined, { plan });
    expect(drillAction(untimed, { type: 'expire' }, at(start + 9e9))).toBe(untimed);
    expect(expireDrill(untimed, start + 9e9)).toBe(untimed);
  });
  it('is closed by expireDrill when you come back after the time ran out', () => {
    const d = expireDrill(timed(), clock.deadline + 86_400_000);
    expect(d).toMatchObject({ status: 'submitted', submittedAt: at(clock.deadline) });
    expect(expireDrill(d, clock.deadline + 1)).toBe(d);
  });
  it('lets a finished set be reviewed and counted under its own kind', () => {
    const done = drillAction(
      drillAction(timed(), { type: 'answer', id: ids[0], response: answer }, at(start + 1000)),
      { type: 'submit' },
      at(start + 2000),
    );
    expect(observations([], [], [done], library).every(r => r.kind === 'practice_set')).toBe(true);
    const [row] = sessionRows({ attempts: [], exams: [], drills: [done] }, library);
    expect(row).toMatchObject({ kind: 'practice_set', title: 'Quant · Mixed · Algebra', done: true });
    expect(kindLabel[row.kind]).toBe('Practice Set');
  });
});

describe('backups', () => {
  it("keep a set's plan and clock through export and restore", () => {
    const backup = validateBackup(
      {
        format: 'gre-studio-backup',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        datasetVersion: library.version,
        attempts: [],
        exams: [],
        drills: [timed()],
      },
      library,
    );
    expect(backup.drills[0]).toMatchObject({ plan, clock, title: 'Quant · Mixed · Algebra' });
  });
  it('still accept a plain retry', () => {
    const retry = createDrill(ids, library);
    const backup = validateBackup(
      {
        format: 'gre-studio-backup',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        datasetVersion: library.version,
        attempts: [],
        exams: [],
        drills: [retry],
      },
      library,
    );
    expect(backup.drills[0].plan).toBeUndefined();
  });
});
