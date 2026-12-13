import { describe, expect, it } from 'vitest';
import { cleanIeltsSession, createIeltsSession, isIeltsSession, submitted } from '../src/engine/ieltsSessions';
import { sectionSession, sittings } from '../src/engine/ieltsSitting';

const now = Date.parse('2026-11-22T10:00:00Z'),
  base = { sittingId: 'f1', bookId: 'ielts-cambridge-21', test: 2, gap: 'ready' as const };

describe('a Full Test: Listening, Reading and Writing back to back', () => {
  it('begins each section as the whole test: Listening untimed until its recording starts, Reading and Writing on their 60-minute clocks', () => {
    const l = sectionSession({ ...base, id: 'l', skill: 'listening' }, now),
      r = sectionSession({ ...base, id: 'r', skill: 'reading' }, now),
      w = sectionSession({ ...base, id: 'w', skill: 'writing' }, now);
    expect([l.part, r.part, w.part]).toEqual([0, 0, 0]);
    expect(l.deadline).toBeNull();
    expect(r.deadline).toBe(now + 60 * 60 * 1000);
    expect(w.deadline).toBe(now + 60 * 60 * 1000);
    expect(w.essays).toEqual({});
    expect(r.sitting).toEqual({ id: 'f1', gap: 'ready' });
  });
  it('stands where its sections are: the first not submitted is next, and with all three it is done; other sessions are not part of it', () => {
    const l = submitted(sectionSession({ ...base, id: 'l', skill: 'listening' }, now), now + 1000);
    const alone = createIeltsSession(
      { id: 'x', bookId: 'ielts-cambridge-21', test: 2, skill: 'reading', part: 0, first: 1, timed: true },
      now,
    );
    let [f] = sittings([l, alone]);
    expect(f).toMatchObject({ id: 'f1', test: 2, gap: 'ready', next: 'reading' });
    expect(f.sections.reading).toBeUndefined(); // the screen between sections: Reading not begun yet
    const r = sectionSession({ ...base, id: 'r', skill: 'reading' }, now + 2000);
    [f] = sittings([l, r, alone]);
    expect(f.next).toBe('reading');
    expect(f.sections.reading?.id).toBe('r');
    const w = submitted(sectionSession({ ...base, id: 'w', skill: 'writing' }, now + 3000), now + 4000);
    [f] = sittings([l, submitted(r, now + 2500), w]);
    expect(f.next).toBeNull();
  });
  it('lists Full Tests newest first', () => {
    const a = sectionSession({ ...base, id: 'a', skill: 'listening' }, now),
      b = sectionSession({ ...base, sittingId: 'f2', id: 'b', skill: 'listening' }, now + 5000);
    expect(sittings([a, b]).map(f => f.id)).toEqual(['f2', 'f1']);
  });
  it('is kept in backups: a section’s Full Test survives cleaning, and a malformed one is refused', () => {
    const r = sectionSession({ ...base, id: 'r', skill: 'reading' }, now);
    expect(isIeltsSession(r)).toBe(true);
    expect(cleanIeltsSession(r).sitting).toEqual({ id: 'f1', gap: 'ready' });
    expect(isIeltsSession({ ...r, sitting: { id: 'f1', gap: 'later' } })).toBe(false);
    expect(isIeltsSession({ ...r, part: 1 })).toBe(false); // a Full Test's sections are whole tests
  });
});
