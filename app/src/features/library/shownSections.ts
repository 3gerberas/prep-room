import type { Section } from '../../content/types';
import type { Subject } from '../../engine/sets';

/** The quiz collections of the chosen area, in order; a collection of the other area is not offered. */
export const groupsOfSubject = (sections: Section[], subject: Subject) => [
  ...new Set(sections.filter(s => s.subject === subject).flatMap(s => (s.group ? [s.group] : []))),
];

/** The sets to show: a book's sets of the chosen area, or the quizzes of one collection. */
export const shownSections = (sections: Section[], isBook: boolean, subject: Subject, group: string) =>
  sections.filter(s => (isBook ? s.subject === subject : s.group === group));
