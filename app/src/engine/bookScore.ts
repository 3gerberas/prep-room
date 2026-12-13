import type { Library } from '../content/types';
import { examResults, type Exam } from './exam';

/** One subject of a finished fixed test: the number right, out of how many, and the scaled score the book's table gives for it. */
export interface BookSubjectScore {
  raw: number;
  outOf: number;
  scaled: number;
}

/**
 * The 130 to 170 scaled scores for a finished fixed test, read from the conversion table the book prints for that test.
 * Raw is the whole questions answered correctly across the subject's sections; a partly right answer counts as wrong, as the book says.
 * Null when the test has no table or is not finished. These are the book's numbers for this one test, not an official score for the user.
 */
export function bookScaledScores(exam: Exam, data: Library): { verbal: BookSubjectScore; quant: BookSubjectScore } | null {
  const table = data.scoreTables[exam.testId];
  if (!table || exam.kind !== 'full_test' || exam.status !== 'completed') return null;
  const parts = examResults(exam, data);
  const subject = (name: 'verbal' | 'quant'): BookSubjectScore | null => {
    const mine = parts.filter(p => p.section.subject === name),
      raw = mine.reduce((n, p) => n + p.correct, 0),
      row = table[String(raw)];
    return row ? { raw, outOf: mine.reduce((n, p) => n + p.total, 0), scaled: row[name] } : null;
  };
  const verbal = subject('verbal'),
    quant = subject('quant');
  return verbal && quant ? { verbal, quant } : null;
}

/** Whether the test was taken the way the book assumes: on the clock, at standard time, without the practice tools. */
export const standardConditions = (exam: Exam) => !exam.untimed && exam.multiplier === 1 && !exam.tools;
