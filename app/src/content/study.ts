/** The study sheets of IELTS Writing Task 2, from the five files the user gave (`content/ielts-study/writing/task-2/`), as written there. */
export type Family = { word: string; family: string[] };
export type WordList = { source: string; sublists: { sublist: number; words: Family[] }[] };
/** Each Word List family by part of speech, with its irregular forms (`word-parts.json`, from WordNet and hand fixes; not in the list itself). */
export type Part = 'verb' | 'noun' | 'adjective' | 'adverb';
/** A form's place in its family (`study_forms.py`): no role for a base form; an opposite names its word (`of`), as does another spelling. */
export type FormRole = '-s form' | 'past tense' | 'past participle' | '-ing form' | 'plural' | 'opposite';
export type FormItem = { form: string; role?: FormRole; of?: string };
export type OtherSpelling = { form: string; role: 'US spelling' | 'other spelling'; of: string };
/** The family sorted into forms: a row per part, each base form followed by its own forms, then opposites; other spellings apart. */
export type FamilyForms = {
  parts: Partial<Record<Part, string[]>>;
  irregular?: string[];
  head: string[];
  rows: { part: Part; items: FormItem[] }[];
  other?: OtherSpelling[];
};
export type WordParts = { source: string; words: Record<string, FamilyForms> };
/** Each headword's everyday meanings (`word-meanings.json`, WordNet's own definitions, picked by `build_study_meanings.py`): `fits` are the other words that share a meaning. */
export type Meaning = { pos: Part; def: string; fits: string[] };
export type WordMeanings = { note: string; words: Record<string, Meaning[]> };
/** The Word List's packs (`word-packs.json`, made by `build_study_packs.py`): every headword's family as one card a word, WordNet's own meaning and synonyms, antonyms from WordNet, the family's prefix words and ours; `us` maps a British form (`part:form`) to its American spelling. */
export type PackCard = { w: string; pos: Part; def: string; also: string[]; syn: string[]; ant: string[] };
export type WordPacks = {
  note: string;
  packs: Record<string, { name: string; cards: PackCard[] }>;
  us: Record<string, Record<string, string>>;
};
export type Pair = { n: number; informal: string; formal: string };
export type FormalWords = { source: string; pairs: Pair[] };
export type Connector = { type: string; connectors: string; example: string };
export type MarkerRow = { meaning: string; levels: [string[], string[], string[]] };
export type LinkingWords = {
  source: string;
  title: string;
  intro: string[];
  examples: { markers: string; note: string; examples: string[] }[];
  connectors: Connector[][];
  levels: [string, string, string];
  table: MarkerRow[];
};
export type RuleBlock =
  | { p: string }
  | { h: string }
  | { list: string[] }
  | { example: string }
  | { table: { head: string[]; rows: string[][] } }
  | { words: { title: string; words: string[]; examples: string[] } };
export type Rule = { n: number; title: string; aside?: string; blocks: RuleBlock[]; from?: string }; // from: a rule made from a poster item names the poster
export type EssayRules = { source: string; title: string; rules: Rule[] };
/** Pauline Cullen's sheet. Answer and correction paragraphs use a small markup: [b56]…[/] band 5 and 6 language, [b7]…[/] band 7, [cN]…[/] the words her comment N is about, [-]…[/] taken out, [+]…[/] added. */
export type Band6 = {
  source: string;
  title: string;
  author: string;
  intro: string;
  language: string;
  caption: string;
  answer: string[];
  answerNotes: Record<string, string>;
  cohesion: string;
  betterOrder: string[];
  currentOrder: string[];
  paragraphing: string;
  check: string;
  corrected: string[];
  correctedNotes: Record<string, string>;
};
/** The study sheets of IELTS Writing Task 1 (`content/ielts-study/writing/task-1/`), from the user's files. A `**` pair marks the words to highlight. */
export type Example = { w: string; eg?: string[] };
export type Structure = {
  source: string[];
  budget: { name: string; words: string; sentences: string }[];
  total: string;
  totalSentences: string;
  build: Record<'Start' | 'Presentation' | 'Verb' | 'Description', string[]>;
  steps: {
    title: string;
    aside?: string;
    text: string;
    build?: boolean;
    instead?: string;
    write?: string;
    chips?: string[];
    examples?: [string, string][];
    none?: boolean;
  }[];
};
export type TrendGroup = { shape: Shape; name: string; parts: { name: string; words: Example[] }[]; note?: string };
export type Shape =
  'up' | 'upLot' | 'upSteady' | 'top' | 'down' | 'downLot' | 'downSteady' | 'bottom' | 'wave' | 'flat' | 'steep' | 'slight' | 'gradual';
export type Degree = { name: string; shape: Shape; adverbs: Example[]; adjectives: Example[]; note?: string };
export type TrendChart = {
  title: string;
  axis: string;
  months: string;
  line: [number, number][];
  labels: [number, string][];
  says: string;
  more: string[];
};
export type Trends = {
  source: string[];
  groups: TrendGroup[];
  degree: Degree[];
  degreeNote: string;
  agreement: { right: string; wrong?: string }[];
  general: Example[];
  compare: { highLow: string[]; comparing: string[] };
  patterns: { title: string; cols: { head: string; rows: string[] }[] }[];
  patternsNote: string;
  charts: TrendChart[];
  chartsNote: string;
  meanings: [string, string][];
};
export type Numbers = {
  source: string[];
  fractionsNote: string;
  fractions: { n: number; say: string[]; eg?: string }[];
  big: { n: string; say: string }[];
  approx: { w: string; eg: string; use: string }[];
  approxNote: string;
  rules: { title: string; text: string[]; eg: string[] }[];
  dates: { phrase: string; eg: string[] }[];
  prepositions: { title: string; eg: string[] }[];
};
export type MapSheet = {
  source: string[];
  directions: string[];
  places: string[];
  placesNote: string;
  groups: { name: string; rows: { w: string; eg: string }[] }[];
};
/** Trend Words' gap cards: for each word, a sentence with the stretch to write (`gap`) in it; `ours` where the sentence is not the file's, `also` other spellings that are right. */
export type TrendGaps = { gaps: Record<string, { sentence: string; gap: string; ours?: boolean; also?: string[] }> };
/** Describing Maps' Cards and Write: a sentence for each compass direction, the words of a group that also fit a card, and a group's short name. */
export type MapGaps = {
  note: string;
  short: Record<string, string>;
  directions: Record<string, { sentence: string; gap: string; ours?: boolean; accepted?: string[] }>;
  read: Record<string, string[]>;
  fits: Record<string, string[]>;
};
export type WritingTask1 = { structure: Structure; trends: Trends; numbers: Numbers; maps: MapSheet; gaps: TrendGaps; mapGaps: MapGaps };
/** Linking Words' gap cards for the markers the file gives no sentence for: our own example, the stretch to write, and the other markers that also fit it. */
export type LinkingGaps = { note: string; gaps: Record<string, { sentence: string; gap: string; accepted?: string[]; fits?: string[] }> };
export type WritingTask2 = {
  words: WordList;
  parts: WordParts;
  meanings: WordMeanings;
  packs: WordPacks;
  formal: FormalWords;
  linking: LinkingWords;
  linkingGaps: LinkingGaps;
  rules: EssayRules;
  band6: Band6;
};

/** Loads the sheets when the Study page first needs them, so the rest of the app does not carry them. */
export async function loadStudy(): Promise<{ one: WritingTask1; two: WritingTask2 }> {
  const { default: data } = await import('virtual:ielts-study');
  const sheets = data as { writing1: WritingTask1; writing2: WritingTask2 };
  return { one: sheets.writing1, two: sheets.writing2 };
}

export type Mark =
  | { kind: 'text'; text: string }
  | { kind: 'b56' | 'b7' | 'del' | 'ins'; children: Mark[] }
  | { kind: 'said'; note: number; children: Mark[] };
/** Reads the essay markup into a tree. An unknown or unclosed tag is an error: the data check (`validate_study.py`) keeps the files clean. */
export function parseMarks(text: string): Mark[] {
  const root: Mark[] = [],
    stack: Mark[][] = [root];
  for (const part of text.split(/(\[(?:b56|b7|c\d+|-|\+|\/)\])/)) {
    if (!part) continue;
    const tag = /^\[(b56|b7|c(\d+)|-|\+|\/)\]$/.exec(part);
    if (!tag) {
      stack[stack.length - 1].push({ kind: 'text', text: part });
      continue;
    }
    if (tag[1] === '/') {
      if (stack.length === 1) throw Error(`Unopened tag in: ${text}`);
      stack.pop();
      continue;
    }
    const children: Mark[] = [];
    stack[stack.length - 1].push(
      tag[2]
        ? { kind: 'said', note: Number(tag[2]), children }
        : { kind: tag[1] === '-' ? 'del' : tag[1] === '+' ? 'ins' : (tag[1] as 'b56' | 'b7'), children },
    );
    stack.push(children);
  }
  if (stack.length !== 1) throw Error(`Unclosed tag in: ${text}`);
  return root;
}
/** The comment numbers a paragraph refers to, in order. */
export const notesIn = (text: string) => [...text.matchAll(/\[c(\d+)\]/g)].map(m => Number(m[1]));
/** The text without anything taken out: the corrected essay. */
export const plainText = (marks: Mark[], keepDeleted: boolean): string =>
  marks.map(m => (m.kind === 'text' ? m.text : m.kind === 'del' && !keepDeleted ? '' : plainText(m.children, keepDeleted))).join('');
