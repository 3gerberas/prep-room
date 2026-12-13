import { createHash } from 'node:crypto';
import { responseContract } from './responseContract';
import { resolveChoices } from './choices';
import { sectionLabel, tidyTitle } from './sectionLabel';
import type { SourceChoice } from './types';

/** The title and short label a section shows; a quiz letter and the word "Words" are capitalized here, after the version has been taken from the files. */
const tidySection = (item: any, sourceLabel: string, id: string) => {
  const title = item.title && tidyTitle(item.title);
  return { title, label: sectionLabel(title, sourceLabel, id) };
};

/** Node-side only: turns source files into the library payload. It reads no disk, so tests can feed it small fixtures. */
export const COLLECTIONS = ['tests', 'sections', 'questions', 'passages', 'answers', 'explanations', 'assets'] as const;
export type Collection = (typeof COLLECTIONS)[number];

/** Files kept beside a source's seven data files; loading them never changes the source's version. Paths are from the workspace root. */
export interface SourceExtraPaths {
  testDefinition?: string;
  scoreConversion?: string;
  writingSamples?: string;
}
export type SourceExtras = { [K in keyof SourceExtraPaths]: string };
export interface SourceDefinition {
  id: string;
  title: string;
  label?: string;
  order?: number;
  format: 'adaptive' | 'fixed' | 'practice';
  dataRoot: string;
  assetRoot: string;
  extras?: SourceExtraPaths;
}
export interface SourceFiles {
  definition: SourceDefinition;
  files: Record<Collection, string>;
  /** The text of the files named by `definition.extras`. */ extras?: SourceExtras;
}

/** The hash GregMat has always had: its seven files, in this order, joined by newlines. Changing it would orphan saved sessions. */
export function sourceVersion(files: Record<Collection, string>): string {
  return createHash('sha256')
    .update(COLLECTIONS.map(name => files[name]).join('\n'))
    .digest('hex');
}

export function assembleLibrary(
  sources: SourceFiles[],
  meta: {
    questions?: string;
    tags?: string;
    difficulty?: string;
    topics?: string;
    keywords?: string;
    writingPrompts?: string;
    compatibleVersions?: string;
    choices?: SourceChoice[];
  } = {},
) {
  if (!sources.length) throw new Error('At least one source is required.');
  const library: Record<string, any> = { sources: {} };
  for (const name of COLLECTIONS) library[name] = {};
  library.scoreTables = {};
  library.writingSamples = {};
  for (const { definition, files, extras } of sources) {
    if (library.sources[definition.id]) throw new Error(`Duplicate source "${definition.id}".`);
    const label = definition.label ?? definition.title,
      { extras: _paths, ...plain } = definition;
    library.sources[definition.id] = { ...plain, label, order: definition.order ?? 99, version: sourceVersion(files) };
    for (const name of COLLECTIONS) {
      const items = JSON.parse(files[name]).items as Record<string, any>;
      for (const [id, item] of Object.entries(items)) {
        if (id in library[name]) throw new Error(`Duplicate ${name} id "${id}" in source "${definition.id}".`);
        library[name][id] =
          name === 'tests' || name === 'sections'
            ? { ...item, sourceId: definition.id, ...(name === 'sections' ? tidySection(item, label, id) : {}) }
            : item;
      }
    }
    if (extras?.testDefinition) addFixedTests(library, definition.id, extras.testDefinition);
  }
  library.tags = meta.questions ? questionRecords(library, meta.questions) : layeredTags(library, meta);
  library.keywords = {};
  for (const [id, record] of Object.entries(meta.keywords ? (JSON.parse(meta.keywords).items as Record<string, any>) : {})) {
    if (!(id in library.questions) || record.questionId !== id || !record.targets?.length)
      throw new Error(`Keywords "${id}" do not match a question.`);
    library.keywords[id] = record;
  }
  library.writingPrompts = {};
  const addPrompt = (prompt: any) => {
    if (prompt.id in library.writingPrompts) throw new Error(`Duplicate writing prompt "${prompt.id}".`);
    if (!(prompt.sourceId in library.sources) || !['issue', 'argument'].includes(prompt.task) || !prompt.content?.html)
      throw new Error(`Writing prompt "${prompt.id}" is incomplete.`);
    library.writingPrompts[prompt.id] = prompt;
  };
  for (const test of Object.values<any>(library.tests))
    if (test.writing?.html)
      addPrompt({
        id: `${test.sourceId}/${test.id}/issue`,
        sourceId: test.sourceId,
        testId: test.id,
        task: 'issue',
        content: { html: test.writing.html, text: test.writing.text },
        durationSeconds: test.writing.durationSeconds ?? null,
      });
  for (const prompt of Object.values(meta.writingPrompts ? (JSON.parse(meta.writingPrompts).items as Record<string, any>) : {}))
    addPrompt(prompt);
  checkFixedTests(library);
  for (const { extras } of sources) {
    if (extras?.scoreConversion) addScoreTable(library, extras.scoreConversion);
    if (extras?.writingSamples) addWritingSamples(library, extras.writingSamples);
  }
  library.compatibleVersions = {};
  for (const [from, record] of Object.entries<any>(meta.compatibleVersions ? JSON.parse(meta.compatibleVersions).items : {})) {
    const source = library.sources[record.sourceId];
    if (
      !/^[a-f0-9]{64}$/.test(from) ||
      record.fromVersion !== from ||
      !source ||
      source.version !== record.toVersion ||
      from === record.toVersion ||
      Object.values<any>(library.sources).some(s => s.version === from) ||
      record.reason !== 'reviewed_presentation_only' ||
      responseContract(library, record.sourceId, record.sectionIds) !== record.responseContractSha256
    )
      throw Error(`Unverified content-version compatibility: ${from}`);
    library.compatibleVersions[from] = record.toVersion;
  }
  library.choices = resolveChoices(library.sources, library.sections, meta.choices);
  markSharedExplanations(library);
  library.version = library.sources[sources[0].definition.id].version;
  return library;
}

/**
 * A book's full test, kept outside the seven hashed files so that adding it leaves the source's version alone.
 * Each section step takes its time from `sectionDurationSeconds`, so the flow says how long every step is.
 */
function addFixedTests(library: Record<string, any>, sourceId: string, text: string) {
  for (const [id, item] of Object.entries<any>(JSON.parse(text).items)) {
    if (id in library.tests) throw new Error(`Duplicate tests id "${id}" in source "${sourceId}".`);
    // `writing` (the Issue prompt, kept in the file for GregMat's shape) and `writingPromptIds` are dropped: the prompts come from content/meta/writing-prompts.json, and a second copy would add a duplicate prompt.
    const { writing: _legacy, writingPromptIds: _ids, sectionDurationSeconds = {}, ...test } = item;
    const flow = test.flow.map((step: any) =>
      step.kind === 'section' ? { ...step, durationSeconds: sectionDurationSeconds[step.sectionId] } : step,
    );
    library.tests[id] = { ...test, sourceId, flow };
  }
}

/** A fixed test must be complete: every step has a time, every section is its own, every essay has its prompt. */
function checkFixedTests(library: Record<string, any>) {
  for (const test of Object.values<any>(library.tests)) {
    if (test.format !== 'fixed') continue;
    const bad = (why: string) => {
      throw new Error(`Fixed test "${test.id}" is incomplete: ${why}.`);
    };
    const sections = test.flow.flatMap((s: any) => (s.kind === 'section' ? [s.sectionId] : []));
    if (!sections.length || sections.join() !== test.sectionIds.join()) bad('its section steps do not match its sections');
    for (const step of test.flow) {
      if (step.kind === 'adaptive_section') bad('it has an adaptive step');
      if (!Number.isInteger(step.durationSeconds) || step.durationSeconds <= 0) bad('a step has no time');
      if (step.kind === 'section' && library.sections[step.sectionId]?.sourceId !== test.sourceId)
        bad(`section "${step.sectionId}" is not in its source`);
      if (step.kind === 'writing' && !library.writingPrompts[step.promptId]) bad(`prompt "${step.promptId}" is missing`);
    }
  }
}

/** The raw-to-scaled table a book prints for one of its tests. */
function addScoreTable(library: Record<string, any>, text: string) {
  const { testId, items } = JSON.parse(text);
  if (library.tests[testId]?.format !== 'fixed') throw new Error(`Score table for "${testId}" does not match a fixed test.`);
  const outOf = (subject: string) =>
    library.tests[testId].sectionIds.reduce(
      (n: number, id: string) => n + (library.sections[id].subject === subject ? library.sections[id].positions.length : 0),
      0,
    );
  if (outOf('verbal') !== outOf('quant'))
    throw new Error(`Score table for "${testId}" needs the same number of Verbal and Quant questions.`);
  for (let raw = 0; raw <= outOf('verbal'); raw++) {
    const row = items[String(raw)];
    if (!row || ![row.verbal, row.quant].every(n => Number.isInteger(n) && n >= 130 && n <= 170))
      throw new Error(`Score table for "${testId}" has no valid row for ${raw} correct.`);
  }
  library.scoreTables[testId] = items;
}

/** Example essays with the readers' comments, best score first. */
function addWritingSamples(library: Record<string, any>, text: string) {
  for (const sample of Object.values<any>(JSON.parse(text).items)) {
    if (
      !library.writingPrompts[sample.promptId] ||
      !Number.isInteger(sample.score) ||
      !sample.response?.html ||
      !sample.readerCommentary?.html
    )
      throw new Error(`Writing sample "${sample.id}" is incomplete.`);
    (library.writingSamples[sample.promptId] ??= []).push({
      id: sample.id,
      promptId: sample.promptId,
      score: sample.score,
      response: sample.response,
      readerCommentary: sample.readerCommentary,
    });
  }
  for (const list of Object.values<any[]>(library.writingSamples)) list.sort((a, b) => b.score - a.score);
}

/** The older layers: base tags, then difficulty ratings, then quiz-group topics. Used only when no questions file is given. */
function layeredTags(library: Record<string, any>, meta: { tags?: string; difficulty?: string; topics?: string }) {
  library.tags = {};
  for (const [id, tag] of Object.entries(meta.tags ? (JSON.parse(meta.tags).items as Record<string, any>) : {})) {
    if (!(id in library.questions) || tag.questionId !== id) throw new Error(`Tag "${id}" does not match a question.`);
    library.tags[id] = tag;
  }
  for (const [id, rating] of Object.entries(meta.difficulty ? (JSON.parse(meta.difficulty).items as Record<string, any>) : {})) {
    const tag = library.tags[id];
    if (
      !tag ||
      tag.tier !== null ||
      rating.questionId !== id ||
      !['easy', 'medium', 'hard'].includes(rating.tier) ||
      !['published', 'stated', 'estimated'].includes(rating.basis)
    )
      throw new Error(`Difficulty "${id}" does not fit an unrated question.`);
    library.tags[id] = {
      ...tag,
      tier: rating.tier,
      tierBasis: rating.basis,
      ...(rating.confidence ? { tierConfidence: rating.confidence } : {}),
      ...(rating.reason ? { tierReason: rating.reason } : {}),
    };
  }
  for (const [id, assigned] of Object.entries(meta.topics ? (JSON.parse(meta.topics).items as Record<string, any>) : {})) {
    const tag = library.tags[id];
    if (!tag || tag.topic !== null || assigned.questionId !== id || !assigned.topic || assigned.topicBasis !== 'quiz-group')
      throw new Error(`Topic "${id}" does not fit an unclassified question.`);
    library.tags[id] = { ...tag, topic: assigned.topic, topicBasis: assigned.topicBasis };
  }
  return library.tags;
}

const ALLOWED_TOPICS: Record<string, string[]> = {
  quant: ['arithmetic', 'algebra', 'geometry', 'data-analysis'],
  verbal: ['reading-comprehension', 'text-completion', 'sentence-equivalence', 'vocabulary'],
};

/** The one-file form: a final record for every question, replacing the older layers. */
function questionRecords(library: Record<string, any>, text: string) {
  const records = JSON.parse(text).items as Record<string, any>;
  for (const [id, record] of Object.entries(records)) {
    const question = library.questions[id];
    if (!question || record.questionId !== id) throw new Error(`Question record "${id}" does not match a question.`);
    if (record.subject !== question.subject) throw new Error(`Question record "${id}" has the wrong subject.`);
    if (record.topic !== null && !ALLOWED_TOPICS[record.subject]?.includes(record.topic))
      throw new Error(`Question record "${id}" has unknown topic "${record.topic}".`);
  }
  const missing = Object.keys(library.questions).filter(id => !(id in records));
  if (missing.length) throw new Error(`${missing.length} questions have no record, such as "${missing[0]}".`);
  return records;
}

/** Explanations used by several questions (a passage, a whole quiz) say so, so the review screen can word them correctly. */
function markSharedExplanations(library: Record<string, any>) {
  const uses: Record<string, number> = {};
  for (const section of Object.values<any>(library.sections))
    for (const p of section.positions) uses[p.explanationId] = (uses[p.explanationId] ?? 0) + 1;
  for (const [id, n] of Object.entries(uses)) if (n > 1 && library.explanations[id]) library.explanations[id].sharedBy = n;
}
