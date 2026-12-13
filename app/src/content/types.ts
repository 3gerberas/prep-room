export type RichContent = { html: string; text: string };
export type QuestionType =
  'single_select' | 'multiple_select' | 'quantitative_comparison' | 'multi_blank' | 'numeric_entry' | 'synonym_pairs';
export interface Choice {
  id: string;
  content: RichContent;
}
export interface Question {
  id: string;
  fingerprint: string;
  subject: 'quant' | 'verbal';
  type: QuestionType;
  passageIds: string[];
  promptBlocks: RichContent[];
  choices: Choice[];
  blanks: { id: string; label: string; choices: Choice[] }[];
  quantities?: { label: string; content: RichContent }[];
  entryFormat?: 'number' | 'fraction';
  /** A unit the book prints after the answer box, such as "seconds". */
  unit?: string;
  interaction?: 'matching';
  provenance?: {
    book: string;
    chapter: string;
    section?: number;
    question: number;
    pdfPage: number;
    printedPage?: number;
    answerKeyPrintedPage?: number;
  };
}
export interface AnswerKey {
  questionId: string;
  type: QuestionType;
  choiceIds?: string[];
  selections?: Record<string, string>;
  capturedValues?: string[];
  rational?: { numerator: string; denominator: string };
}
export interface Position {
  id: string;
  number: number;
  questionId: string;
  explanationId: string;
  sourceRecord: string;
}
/** One body of questions with its own files and its own version. Records saved against a source stay valid while its files are unchanged. */
export interface Source {
  id: string;
  title: string;
  /** Display name in Title Case. */ label: string;
  order: number;
  format: 'adaptive' | 'fixed' | 'practice';
  dataRoot: string;
  assetRoot: string;
  version: string;
}
/** One button of the Question Source toggle: a source, or some of its quiz groups. */
/** One entry of the Question Source list. `kind` is the heading it sits under (Tests, Quizzes, Books); a choice without one is its own kind. */
export interface SourceChoice {
  id: string;
  label: string;
  sourceId: string;
  kind: string;
  groups?: string[];
  excludeGroups?: string[];
}
export type Tier = 'easy' | 'medium' | 'hard';
/** Where a tier comes from: a test route or the book's own label (facts), a stated GregMat level mapped to a tier, or an estimate made for this app. */
export type TierBasis = 'route' | 'published' | 'stated' | 'estimated' | 'unrated';
/** Facts about a question that are not part of its content, so correcting one never changes a saved session. */
export interface Tag {
  questionId: string;
  subject: 'quant' | 'verbal';
  /** From the route a question sits in. Null means unrated; it is never guessed. */
  tier: Tier | null;
  tierBasis: TierBasis;
  routes: Tier[];
  /** Only for an estimated tier: how sure the estimate is, and the one-line reason. */
  tierConfidence?: 'clear' | 'borderline';
  tierReason?: string;
  /** The Level 1 to 5 an explanation states, kept as a fact and not converted to a tier. */
  statedLevel: number | null;
  /** Quant: arithmetic, algebra, geometry, data-analysis (ETS's four areas). Verbal: reading-comprehension, text-completion, sentence-equivalence; quiz questions take sentence-equivalence or vocabulary from their quiz group. */
  topic: string | null;
  topicBasis: 'shape' | 'classified' | 'quiz-group' | 'estimated' | 'decided' | 'unclassified';
  topicConfidence?: 'clear' | 'borderline';
  topicReason?: string;
}
/** An essay prompt. GregMat's come from each test; others (a book's prompts) live in content/meta/writing-prompts.json. */
export interface WritingPrompt {
  id: string;
  sourceId: string;
  testId?: string;
  task: 'issue' | 'argument';
  /** A ready-made toggle label, for prompts that belong to no GregMat test. */ label?: string;
  content: RichContent;
  durationSeconds: number | null;
}
/** A word or phrase a question points at. `occurrence` counts from 1 within the region's text. */
export interface KeywordTarget {
  region: 'passage' | 'question';
  text: string;
  occurrence: number;
}
export interface Keywords {
  questionId: string;
  kind: string;
  targets: KeywordTarget[];
}
export interface Section {
  id: string;
  sourceId: string;
  /** Missing means a normal section of a full test. A practice set, such as a book chapter, belongs to no test and has a `title`. */
  kind?: 'test_section' | 'practice_set';
  testId?: string;
  title?: string;
  /** Display only: the title without the source prefix. */ label: string;
  group?: string;
  key: string;
  subject: 'quant' | 'verbal';
  stage: number;
  difficulty: 'shared' | 'easy' | 'medium' | 'hard';
  durationSeconds: number | null;
  positions: Position[];
}
/** A full test. A `fixed` one (a book's practice test) runs its flow in order, with a time on every step and no second-section routing. */
export interface TestDefinition {
  id: string;
  sourceId: string;
  title: string;
  format?: 'fixed';
  sectionIds: string[];
  writing?: RichContent;
  flow: TestFlow[];
  /** Fixed tests only: the whole test in seconds. */ durationSeconds?: number;
}
/** A scored example essay from a book, with the readers' comments. */
export interface WritingSample {
  id: string;
  promptId: string;
  score: number;
  response: RichContent;
  readerCommentary: RichContent;
}
/** The scaled scores (130 to 170) a raw count of correct answers earns on one test, as the book's own table prints them. */
export type ScoreTable = Record<string, { verbal: number; quant: number }>;
export interface Explanation {
  id: string;
  sharedBy?: number;
  content: RichContent;
  videos: { url: string; requiresInternet: boolean }[];
}
export interface Library {
  /** Explicit build-verified presentation-only upgrades. Unknown old versions stay incompatible. */
  compatibleVersions?: Record<string, string>;
  /** The version of the primary source (GregMat). Use `versionOfSection` and friends for per-source checks. */
  version: string;
  sources: Record<string, Source>;
  /** The Question Source toggle, in order. */ choices: SourceChoice[];
  tags: Record<string, Tag>;
  keywords: Record<string, Keywords>;
  writingPrompts: Record<string, WritingPrompt>;
  tests: Record<string, TestDefinition>;
  sections: Record<string, Section>;
  questions: Record<string, Question>;
  passages: Record<string, { id: string; content: RichContent }>;
  answers: Record<string, AnswerKey>;
  explanations: Record<string, Explanation>;
  assets: Record<string, { id: string; path: string; sha256: string; mediaType: string }>;
  /** Fixed tests only: raw correct to scaled score, by test id. */ scoreTables: Record<string, ScoreTable>;
  /** Example essays by writing prompt id, best score first. */ writingSamples: Record<string, WritingSample[]>;
}
/** Highlighted character ranges, by position and then by region. Offsets count the region's content text only. */
export type Span = [start: number, end: number];
export type Region = 'passage' | 'question';
export type Highlights = Record<string, Partial<Record<Region, Span[]>>>;
export type Response =
  { kind: 'choices'; selected: string[] } | { kind: 'blanks'; values: Record<string, string> } | { kind: 'numeric'; values: string[] };
export type GradeStatus = 'correct' | 'incorrect' | 'unanswered' | 'incomplete' | 'invalid';
export interface Grade {
  status: GradeStatus;
  correct: boolean;
  message?: string;
}
export interface Attempt {
  schemaVersion: 1;
  id: string;
  datasetVersion: string;
  sectionId: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  currentIndex: number;
  currentPositionId: string | null;
  responses: Record<string, Response>;
  marked: string[];
  highlights?: Highlights;
  status: 'in_progress' | 'submitted';
  submittedAt?: string;
}

export type TestFlow =
  | { kind: 'writing'; promptId?: string; durationSeconds?: number }
  | { kind: 'section'; sectionId: string; durationSeconds?: number }
  | { kind: 'adaptive_section'; subject: 'quant' | 'verbal'; routes: Record<'easy' | 'medium' | 'hard', string> };
