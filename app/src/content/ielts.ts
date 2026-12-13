import payload from 'virtual:ielts-books';

export type IeltsSkill = 'listening' | 'reading' | 'writing' | 'speaking';
/** One test of a Cambridge IELTS book: the titles and short descriptions its screens show. */
export interface IeltsTest {
  number: number;
  reading: string[];
  writing: [task1: string, task2: string];
  speaking: string;
}
/** A lettered choice: a word-list entry, a person, an ending, an answer option. */
export interface Option {
  letter: string;
  text: string;
}
interface GroupBase {
  from: number;
  to: number;
  instruction: string;
  /** "NB You may use any letter more than once." */ note?: string;
}
/** A line of notes: text, or text with indented sub-lines under it. */
export type NoteLine = string | { text: string; sub: string[] };
/** Gaps in the book's notes, summary or flow-chart: `{N}` in a line is question N, answered with words from the passage, or (with a word list) with a letter. `prose` lines are paragraphs, `steps` a flow-chart. */
export interface NotesGroup extends GroupBase {
  kind: 'notes';
  limit: string;
  maxWords?: number;
  style?: 'prose' | 'steps';
  title: string;
  sections: { heading: string; /** Plain lines before the bullets. */ intro?: string[]; lines: NoteLine[] }[];
  options?: Option[];
}
/** A table with gaps: each row is a list of cells, each cell a list of lines (`{N}` is a gap); the `bulleted` columns show their lines as bullets. */
export interface TableGroup extends GroupBase {
  kind: 'table';
  limit: string;
  maxWords?: number;
  title: string;
  columns: string[];
  bulleted?: number[];
  rows: string[][][];
}
/** Statements answered T (true), F (false) or NG (not given); `ynng` are Y (yes), N (no) or NG about the writer's views. */
export interface StatementsGroup extends GroupBase {
  kind: 'tfng' | 'ynng';
  statements: Record<string, string>;
}
/** A letter for each item, from the passage's lettered sections (`letters`) or a shared list (`options`, under `optionsTitle`). */
export interface PickGroup extends GroupBase {
  kind: 'pick';
  letters: string[];
  optionsTitle?: string;
  options?: Option[];
  /** Listening prints the lettered list before the items, as the book does. */ optionsFirst?: boolean;
  /** A heading over the items ("Duties"). */ itemsTitle?: string;
  /** A map or plan the letters belong to, shown above the items (`src` is the URL of the picture). */ figure?: {
    src: string;
    alt: string;
  };
  items: Record<string, string>;
}
/** Multiple choice: each item has its own options. */
export interface ChoiceGroup extends GroupBase {
  kind: 'choice';
  /** A heading for the questions ("Working as a makeup trainee"). */ title?: string;
  items: Record<string, { stem: string; options: Option[] }>;
}
/** "Choose TWO letters": one stem and its options, with two questions sharing them (the answers may come in either order). */
export interface ChooseGroup extends GroupBase {
  kind: 'choose';
  stem: string;
  options: Option[];
}
export type IeltsGroup = NotesGroup | TableGroup | StatementsGroup | PickGroup | ChoiceGroup | ChooseGroup;
/** A Reading passage. `[N]` in a paragraph marks footnote N; `labels` (when the book letters its sections) gives each paragraph its letter, or '' for a further paragraph of the same section. */
export interface IeltsPassage {
  number: number;
  title: string;
  standfirst?: string;
  labels?: string[];
  paragraphs: string[];
  footnotes: string[];
  groups: IeltsGroup[];
}
/** One test's Reading: its passages and the book's answer key, by question number. A key lists every accepted answer. */
export interface ReadingTest {
  book: string;
  test: number;
  passages: IeltsPassage[];
  answers: Record<string, string[]>;
  /** Pairs of questions whose two answers may come in either order. */ eitherOrder?: [number, number][];
  /** The book's three raw-score ranges for this test, as [low, high] pairs. */ guidance?: [number, number][];
  /** What the book says under each range, in the same order. */ guidanceText?: string[];
}
/** A paragraph of a Listening audioscript: who speaks (when the book says) and the words, with `{n}` where the recording gives the answer to question n. */
export interface TranscriptParagraph {
  speaker?: string;
  text: string;
}
/** A Listening part is a Reading passage without text of its own, plus its audioscript; a Listening test is shaped like a Reading test, so scoring and the question screens serve both. */
export interface ListeningPart extends IeltsPassage {
  transcript: TranscriptParagraph[];
}
export interface ListeningTest extends ReadingTest {
  passages: ListeningPart[];
  /** True when the audioscripts are not Cambridge's own: they mark no answers, and the screen says so. */ copy?: true;
}
/** A candidate's sample answer from the book, with the band it earned and the examiner's comment; `overview` is the book's example overview for a Task 1 answer. */
export interface WritingSample {
  band: string;
  answer: string[];
  comment: string[];
  overview?: string[];
  /** True when the answer and comment come from a copy of the book that is not Cambridge's own typesetting, so the screen says so. */ copy?: true;
}
/** One Writing task: its prompt lines, time and word minimum, Task 1's picture (a URL), and the book's sample answer. */
export interface WritingTask {
  number: 1 | 2;
  minutes: number;
  minWords: number;
  prompt: string[];
  figure?: string;
  sample?: WritingSample;
}
/** One Speaking test: the book's Part 1 topic with its questions, the Part 2 cue card, and the Part 3 discussion topics with their questions. */
export interface SpeakingTest {
  book: string;
  test: number;
  part1: { topic: string; questions: string[] };
  part2: { prompt: string; say: string[]; closing: string };
  part3: { topic: string; questions: string[] }[];
  copy?: true;
}
/** A recorded examiner voice, and what a book has recorded in it: `cards` lists, per test, the card ids that have a clip (every listed voice has all of them). */
export interface SpeakingVoice {
  id: string;
  name: string;
  accent: string;
  gender: string;
}
export interface SpeakingAudio {
  default: string;
  voices: SpeakingVoice[];
  cards: Record<number, string[]>;
}
export interface WritingTest {
  book: string;
  test: number;
  tasks: WritingTask[];
}
/** A Cambridge IELTS book. `answerKey` is false for a book with no Listening and Reading key, which then wait. */
/** One recording: where it is served and how long it is. A test has an intro (test mode only) and four parts, which chained are the whole recording. */
export interface AudioFile {
  url: string;
  seconds: number;
}
export interface ListeningAudio {
  intro: AudioFile;
  parts: (AudioFile & { part: number })[];
}
export interface IeltsBook {
  id: string;
  label: string;
  answerKey: boolean;
  tests: IeltsTest[];
  readingTests: Record<number, ReadingTest>;
  listeningTests: Record<number, ListeningTest>;
  writingTests: Record<number, WritingTest>;
  speakingTests: Record<number, SpeakingTest>;
  /** Each test's recordings, by test number (empty when the audio is not on this Mac). */ listeningAudio: Record<number, ListeningAudio>;
  /** The examiner's recorded voices (empty when none are on this Mac). */ speakingAudio: SpeakingAudio;
}

export const ieltsBooks = payload as IeltsBook[];
export const SKILLS: readonly (readonly [IeltsSkill, string])[] = [
  ['listening', 'Listening'],
  ['reading', 'Reading'],
  ['writing', 'Writing'],
  ['speaking', 'Speaking'],
];
/** Listening and Reading need the book's answer key; Writing and Speaking do not. */
export const needsKey = (skill: IeltsSkill) => skill === 'listening' || skill === 'reading';
export const ready = (book: IeltsBook, skill: IeltsSkill) => book.answerKey || !needsKey(skill);
