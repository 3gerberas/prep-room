import { createIeltsSession, type IeltsSession } from './ieltsSessions';

/**
 * A Full Test: Listening, Reading and Writing of one Cambridge test back to back, as on the test day (Speaking is taken on its own). It is no record of
 * its own: each section is an ordinary IELTS session carrying `sitting` (the Full Test's id and whether the next section waits for Start), created when
 * that section begins. So where a Full Test stands follows from its sections: the first one not yet submitted is next, and with all three it is done.
 */
export const SECTIONS = ['listening', 'reading', 'writing'] as const;
export type SectionSkill = (typeof SECTIONS)[number];
export type Gap = 'ready' | 'straight';
export interface Sitting {
  id: string;
  bookId: string;
  test: number;
  gap: Gap;
  updatedAt: string;
  /** The sections begun so far, by skill. */ sections: Partial<Record<SectionSkill, IeltsSession>>;
  /** The first section not submitted (begun or not), or null when all three are. */ next: SectionSkill | null;
}

/** The Full Tests among the sessions, newest first. */
export function sittings(sessions: IeltsSession[]): Sitting[] {
  const byId = new Map<string, IeltsSession[]>();
  for (const s of sessions) if (s.sitting) byId.set(s.sitting.id, [...(byId.get(s.sitting.id) ?? []), s]);
  return [...byId]
    .map(([id, rows]) => {
      const sections: Sitting['sections'] = {};
      for (const s of [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) sections[s.skill] = s; // the later of two, should a section begin twice
      return {
        id,
        bookId: rows[0].bookId,
        test: rows[0].test,
        gap: rows[0].sitting!.gap,
        updatedAt: rows
          .map(s => s.updatedAt)
          .sort()
          .pop()!,
        sections,
        next: SECTIONS.find(k => sections[k]?.status !== 'submitted') ?? null,
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** A section of a Full Test as it begins: Listening the whole recording (its clock starts with the recording), Reading the whole test on its 60-minute clock, Writing both tasks on theirs. */
export function sectionSession(
  input: { id: string; sittingId: string; bookId: string; test: number; gap: Gap; skill: SectionSkill },
  now = Date.now(),
): IeltsSession {
  return {
    ...createIeltsSession(
      { id: input.id, bookId: input.bookId, test: input.test, skill: input.skill, part: 0, first: 1, timed: input.skill !== 'listening' },
      now,
    ),
    sitting: { id: input.sittingId, gap: input.gap },
  };
}
