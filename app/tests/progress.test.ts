import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { createAttempt, transition } from '../src/engine/attempts';
import { createExam, examAction } from '../src/engine/exam';
import { createDrill, drillAction, observations, retryCandidates, summaries } from '../src/engine/progress';

const p = library.sections['test-1/quant-first'].positions;
const time = '2026-10-28T10:00:00.000Z';
function completed() {
  const a = createAttempt('test-1/quant-first', library.version, 'practice-first-test-case-1', time);
  return transition(
    transition(a, { type: 'answer', positionId: p[0].id, response: { kind: 'choices', selected: ['choice-4'] } }, time),
    { type: 'submit' },
    time,
  );
}
describe('completed observations and focused retries', () => {
  it('never leaks active practice, retry, or finished stages of an unfinished full test', () => {
    const a = createAttempt('test-1/quant-first', library.version, 'active-test-case-id-1', time);
    let e = createExam(library, { testId: 'test-1', routes: { quant: 'medium', verbal: 'medium' }, multiplier: 1 }, Date.parse(time));
    e = examAction(e, { type: 'finish', stageId: 'writing' }, library, Date.parse(time) + 1000);
    e = examAction(e, { type: 'start', stageId: e.stages[1].id }, library, Date.parse(time) + 2000);
    e = examAction(e, { type: 'finish', stageId: e.stages[1].id }, library, Date.parse(time) + 3000);
    expect(observations([a], [e], [createDrill([p[0].id], library)], library)).toEqual([]);
  });
  it('counts repeated attempts separately in summaries but uses distinct latest questions for retry', () => {
    const a = completed(),
      b = { ...a, id: 'practice-2', updatedAt: '2026-10-29T10:00:00.000Z', submittedAt: '2026-10-29T10:00:00.000Z' };
    const rows = observations([a, b], [], [], library);
    expect(rows).toHaveLength(24);
    expect(summaries(rows, 'subject')).toEqual([{ label: 'quant', total: 24, correct: 2, unanswered: 22, percent: 8 }]);
    expect(retryCandidates(rows, 'missed')).toHaveLength(11);
    expect(summaries(rows, 'day')).toHaveLength(2);
  });
  it('clears a missed question after a correct retry, preserving the original result', () => {
    const a = completed(),
      rows = observations([a], [], [], library),
      target = p[1].id;
    let d = createDrill([target], library, '2026-10-29T10:00:00.000Z');
    d = drillAction(d, { type: 'answer', id: target, response: { kind: 'choices', selected: ['choice-3'] } });
    d = drillAction(d, { type: 'submit' }, '2026-10-29T10:01:00.000Z');
    const after = observations([a], [], [d], library);
    expect(retryCandidates(rows, 'unanswered').some(r => r.positionId === target)).toBe(true);
    expect(retryCandidates(after, 'missed').some(r => r.positionId === target)).toBe(false);
    expect(a.responses[target]).toBeUndefined();
    expect(drillAction(d, { type: 'navigate', index: 0 })).toBe(d);
  });
  it('deduplicates the repeated Test 3 question without mixing its two explanations', () => {
    const medium = library.sections['test-3/verbal-second-medium'].positions[14],
      hard = library.sections['test-3/verbal-second-hard'].positions[13];
    const a = transition(createAttempt('test-3/verbal-second-medium', library.version, 'a-test-case-id-1', time), { type: 'submit' }, time);
    const b = transition(
      createAttempt('test-3/verbal-second-hard', library.version, 'b-test-case-id-1', time),
      { type: 'submit' },
      '2026-10-29T10:00:00.000Z',
    );
    const candidates = retryCandidates(observations([a, b], [], [], library), 'missed').filter(r => r.questionId === hard.questionId);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].positionId).toBe(hard.id);
    expect(hard.explanationId).not.toBe(medium.explanationId);
  });
  it('excludes mismatched libraries, rejects invalid navigation, and saves marks without changing source questions', () => {
    expect(observations([{ ...completed(), datasetVersion: 'older' }], [], [], library)).toEqual([]);
    const d = createDrill([p[0].id], library);
    expect(drillAction(d, { type: 'navigate', index: 1 })).toBe(d);
    expect(drillAction(d, { type: 'answer', id: 'other', response: { kind: 'choices', selected: [] } })).toBe(d);
    const marked = drillAction(d, { type: 'mark', id: p[0].id });
    expect(marked.marked).toEqual([p[0].id]);
    expect(d.marked).toEqual([]);
  });
});
