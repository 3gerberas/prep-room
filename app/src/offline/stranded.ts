import type { Attempt, Library } from '../content/types';
import { drillTitle } from '../content/drillTitle';
import { sectionTitle } from '../content/titles';
import type { Drill } from '../engine/progress';
import type { Exam } from '../engine/exam';

type Records = { attempts: Attempt[]; exams: Exam[]; drills: Drill[] };
const covers = (versions: readonly string[], saved: string) => !!saved && saved.split('+').every(part => versions.includes(part));

/** Titles of unfinished sessions that open today but would not open after an update that accepts only `next`. */
export function strandedSessions(records: Records, data: Library, current: readonly string[], next: readonly string[]): string[] {
  const open = [
    ...records.attempts
      .filter(a => a.status === 'in_progress')
      .map(a => ({
        version: a.datasetVersion,
        title: data.sections[a.sectionId] ? sectionTitle(data, data.sections[a.sectionId]) : 'Practice session',
      })),
    ...records.exams
      .filter(e => e.status === 'in_progress')
      .map(e => ({ version: e.datasetVersion, title: data.tests[e.testId]?.title ?? 'Full Test' })),
    ...records.drills.filter(d => d.status === 'in_progress').map(d => ({ version: d.datasetVersion, title: drillTitle(d, data) })),
  ];
  return open.filter(s => covers(current, s.version) && !covers(next, s.version)).map(s => s.title);
}
