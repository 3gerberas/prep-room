import { describe, expect, it } from 'vitest';
import { library as full } from '../src/content/library';
import { routeOnly } from './routeOnly';
const library = routeOnly(full);
import { grade } from '../src/engine/grading';
import { buildPools } from '../src/engine/pools';
import { candidates, topicCounts } from '../src/engine/sets';
import { versionOfSection } from '../src/engine/versions';
import { realLibrary } from './realLibrary';

const all = Object.values(library.sections).filter(s => s.sourceId === 'ets-verbal');
const sections = all.filter(s => s.id.includes('text-completion')),
  selectTwo = all.filter(s => s.id.includes('sentence-equivalence'));
const positions = sections.flatMap(s => s.positions);

describe('ETS Verbal book: Text Completion', () => {
  it.skipIf(!realLibrary)('has three ordered practice sets of 9, 8 and 8 questions, without inventing a test or a rating', () => {
    expect(sections.map(s => s.positions.length)).toEqual([9, 8, 8]);
    expect(sections.every(s => s.kind === 'practice_set' && !s.testId && s.subject === 'verbal' && s.durationSeconds === null)).toBe(true);
    expect(Object.values(library.tests).every(t => t.sourceId === 'gregmat' || t.sourceId.startsWith('ets-official-guide'))).toBe(true); // the only book with a full test is the Official Guide
    for (const p of positions) {
      const tag = library.tags[p.questionId];
      expect(tag.tier).toBeNull();
      expect(tag.topic).toBe('text-completion');
      expect(library.questions[p.questionId].type).toBe('multi_blank');
      expect(library.explanations[p.explanationId].content.text.length).toBeGreaterThan(40);
    }
  });
  it('grades all 25 published answers as correct and refuses wrong or partial ones', () => {
    for (const p of positions) {
      const q = library.questions[p.questionId],
        key = library.answers[q.id];
      expect(grade(q, key, { kind: 'blanks', values: { ...key.selections! } }).status).toBe('correct');
      const blank = q.blanks[0],
        other = blank.choices.find(c => c.id !== key.selections![blank.id])!;
      expect(grade(q, key, { kind: 'blanks', values: { ...key.selections!, [blank.id]: other.id } }).status).toBe('incorrect');
      if (q.blanks.length > 1)
        expect(grade(q, key, { kind: 'blanks', values: { [blank.id]: key.selections![blank.id] } }).status).toBe('incomplete');
    }
  });
  it.skipIf(!realLibrary)('is its own source: random practice from it draws only these 150, under three topics', () => {
    const pools = buildPools(library, 'ets-verbal');
    expect(candidates(library, pools, { subject: 'verbal', tier: 'unrated', topic: null })).toHaveLength(150);
    expect(candidates(library, pools, { subject: 'quant', tier: 'unrated', topic: null })).toHaveLength(0);
    expect(topicCounts(library, pools, 'verbal', 'unrated').byTopic).toEqual({
      'text-completion': 47,
      'sentence-equivalence': 35,
      'reading-comprehension': 68,
    });
    expect(versionOfSection(library, sections[0].id)).toBe(library.sources['ets-verbal'].version);
    expect(library.sources['ets-verbal'].version).not.toBe(library.sources.gregmat.version);
  });
});

describe('ETS Verbal book: Sentence Equivalence', () => {
  const picks = selectTwo.flatMap(s => s.positions);
  it.skipIf(!realLibrary)('has three ordered sets of 5, 8 and 7 questions, each a select-two question with six choices', () => {
    expect(selectTwo.map(s => s.positions.length)).toEqual([5, 8, 7]);
    for (const p of picks) {
      const q = library.questions[p.questionId],
        key = library.answers[q.id],
        tag = library.tags[q.id];
      expect(q.type).toBe('multiple_select');
      expect(q.choices).toHaveLength(6);
      expect(key.choiceIds).toHaveLength(2);
      expect(tag.topic).toBe('sentence-equivalence');
      expect(tag.tier).toBeNull();
      expect(library.explanations[p.explanationId].content.text.length).toBeGreaterThan(40);
    }
  });
  it('credits only the exact pair: one right answer, a wrong pair or a third choice is not correct', () => {
    for (const p of picks) {
      const q = library.questions[p.questionId],
        key = library.answers[q.id],
        right = key.choiceIds!,
        wrong = q.choices.map(c => c.id).filter(id => !right.includes(id));
      const g = (selected: string[]) => grade(q, key, { kind: 'choices', selected }).status;
      expect(g(right)).toBe('correct');
      expect(g([right[1], right[0]])).toBe('correct');
      expect(g([right[0]])).toBe('incorrect');
      expect(g([right[0], wrong[0]])).toBe('incorrect');
      expect(g([...right, wrong[0]])).toBe('incorrect');
    }
  });
});

describe('ETS Verbal book: Reading Comprehension', () => {
  const sets = Object.values(library.sections).filter(s => s.id.includes('reading-comprehension')),
    picks = sets.flatMap(s => s.positions);
  it.skipIf(!realLibrary)('has three ordered sets of 9, 11 and 10 questions, every one tied to its passage', () => {
    expect(sets.map(s => s.positions.length)).toEqual([9, 11, 10]);
    for (const p of picks) {
      const q = library.questions[p.questionId],
        tag = library.tags[q.id];
      expect(['single_select', 'multiple_select']).toContain(q.type);
      expect(q.passageIds.length).toBeGreaterThan(0);
      for (const id of q.passageIds) expect(library.passages[id].content.text.length).toBeGreaterThan(100);
      expect(tag.topic).toBe('reading-comprehension');
      expect(tag.tier).toBeNull();
      expect(library.explanations[p.explanationId].content.text.length).toBeGreaterThan(40);
    }
  });
  it('grades all 30 published answers as correct, and a changed or partial answer as incorrect', () => {
    for (const p of picks) {
      const q = library.questions[p.questionId],
        key = library.answers[q.id],
        right = key.choiceIds!,
        wrong = q.choices.map(c => c.id).find(id => !right.includes(id));
      const g = (selected: string[]) => grade(q, key, { kind: 'choices', selected }).status;
      expect(g(right)).toBe('correct');
      if (wrong) expect(g([...right.slice(1), wrong])).toBe('incorrect');
      if (right.length > 1) expect(g(right.slice(1))).toBe('incorrect');
    }
  });
  it.skipIf(!realLibrary)('underlines the quoted word or phrase some questions ask about', () => {
    const records = Object.values(library.keywords).filter(k => k.questionId.includes('reading-comprehension'));
    expect(records).toHaveLength(4);
    for (const k of records) for (const t of k.targets) expect(t.occurrence).toBeGreaterThanOrEqual(1);
  });
});

describe('ETS Verbal book: Mixed Practice Sets', () => {
  const mixed = Object.values(library.sections).filter(s => s.id.startsWith('ets-verbal/mixed-')),
    picks = mixed.flatMap(s => s.positions);
  it.skipIf(!realLibrary)('has three ordered sets of 25 mixed questions, each tagged by its shape', () => {
    expect(mixed.map(s => s.positions.length)).toEqual([25, 25, 25]);
    for (const p of picks) {
      const q = library.questions[p.questionId],
        topic = library.tags[q.id].topic;
      if (q.type === 'multi_blank') expect(topic).toBe('text-completion');
      else if (q.passageIds.length) expect(topic).toBe('reading-comprehension');
      else {
        expect(q.choices).toHaveLength(6);
        expect(topic).toBe('sentence-equivalence');
      }
      expect(library.explanations[p.explanationId].content.text.length).toBeGreaterThan(40);
    }
  });
  it('grades all 75 published answers as correct and a changed answer as incorrect', () => {
    for (const p of picks) {
      const q = library.questions[p.questionId],
        key = library.answers[q.id];
      if (q.type === 'multi_blank') {
        expect(grade(q, key, { kind: 'blanks', values: { ...key.selections! } }).status).toBe('correct');
        const blank = q.blanks[0],
          other = blank.choices.find(c => c.id !== key.selections![blank.id])!;
        expect(grade(q, key, { kind: 'blanks', values: { ...key.selections!, [blank.id]: other.id } }).status).toBe('incorrect');
      } else {
        const right = key.choiceIds!,
          wrong = q.choices.map(c => c.id).find(id => !right.includes(id));
        expect(grade(q, key, { kind: 'choices', selected: right }).status).toBe('correct');
        const changed = wrong ? [...right.slice(1), wrong] : right.slice(1); // when every choice is correct, leaving one out is the change
        expect(grade(q, key, { kind: 'choices', selected: changed.length ? changed : [q.choices[0].id] }).status).toBe(
          changed.length ? 'incorrect' : 'correct',
        );
      }
    }
  });
});
