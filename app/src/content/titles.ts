import type { Library, Section } from './types';

/** The heading for a section: its test's title, or its own title for a practice set that belongs to no test. */
export const sectionTitle = (data: Library, s: Section) => (s.testId && data.tests[s.testId]?.title) || s.title || s.id;
