import bands from 'virtual:ielts-bands';

/**
 * The IELTS band descriptors as the library's file summarises them (not the official wording): bands 9 to 5 for Speaking and both Writing tasks
 * (Task 1 Academic), and the approximate score-to-band tables for Listening and Academic Reading. A reference only: the app never
 * turns your own score into a band. Read from the library folder (`ielts-band-descriptors.json`); the sample library holds placeholder text.
 */
export const DESCRIBED_BANDS = ['9', '8', '7', '6', '5'] as const;
export type DescribedBand = (typeof DESCRIBED_BANDS)[number];
export type Criterion = { name: string; bands: Record<DescribedBand, string[]> };
/** A band and the scores out of 40 that reach it. */
export type Conversion = [band: string, score: string];

const data = bands as Record<'speaking' | 'task1' | 'task2' | 'listening' | 'reading' | 'note' | 'tableNote', unknown>;

export const descriptors: { speaking: Criterion[]; task1: Criterion[]; task2: Criterion[] } = {
  speaking: data.speaking as Criterion[],
  task1: data.task1 as Criterion[],
  task2: data.task2 as Criterion[],
};
export const conversions = { listening: data.listening, reading: data.reading } as Record<'listening' | 'reading', Conversion[]>;
/** Where the summaries come from, shown under the descriptors and under the score tables. */
export const bandNotes = { descriptors: data.note as string, tables: data.tableNote as string };
