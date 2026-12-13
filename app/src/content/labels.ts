import type { SetPlan } from '../engine/progress';

export const SUBJECT_LABEL = { quant: 'Quantitative', verbal: 'Verbal' } as const;
export const TIER_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard', unrated: 'Unrated', mixed: 'Mixed Ramp' } as const;
export const TOPIC_LABEL: Record<string, string> = {
  arithmetic: 'Arithmetic',
  algebra: 'Algebra',
  geometry: 'Geometry',
  'data-analysis': 'Data Analysis',
  'reading-comprehension': 'Reading Comprehension',
  'text-completion': 'Text Completion',
  'sentence-equivalence': 'Sentence Equivalence',
  vocabulary: 'Vocabulary',
};
export const TOPICS = {
  quant: ['arithmetic', 'algebra', 'geometry', 'data-analysis'],
  verbal: ['reading-comprehension', 'text-completion', 'sentence-equivalence', 'vocabulary'],
} as const;

/** The name a set is saved and listed under. */
export const setTitle = (plan: SetPlan) =>
  [SUBJECT_LABEL[plan.subject], TIER_LABEL[plan.tier], plan.topic && TOPIC_LABEL[plan.topic]].filter(Boolean).join(' · ');

/** Sets saved before the Title Case wording keep their stored text; this shows them in today's wording. */
const OLD_WORDING: readonly (readonly [string, string])[] = [
  ['Focused retry', 'Focused Retry'],
  ['(shuffled)', '(Shuffled)'],
  ['Mixed ramp', 'Mixed Ramp'],
  ['Data analysis', 'Data Analysis'],
  ['Reading comprehension', 'Reading Comprehension'],
  ['Text completion', 'Text Completion'],
  ['Sentence equivalence', 'Sentence Equivalence'],
  ['GregMat practice tests', 'GregMat Practice Tests'],
  ['GregMat quizzes', 'GregMat Quizzes'],
  ['ETS Quant book', 'ETS Quant Book'],
  ['ETS Verbal book', 'ETS Verbal Book'],
  ['All sources', 'All Sources'],
];
export const displayTitle = (title: string) => OLD_WORDING.reduce((text, [from, to]) => text.replaceAll(from, to), title);
