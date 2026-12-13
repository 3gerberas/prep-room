import { describe, expect, it } from 'vitest';
import { library as full } from '../src/content/library';
import { routeOnly } from './routeOnly';
const library = routeOnly(full);
import { createAttempt, isAttempt, transition } from '../src/engine/attempts';
import { validateBackup, type Backup } from '../src/engine/backup';
import { createExam, examAction, isExam } from '../src/engine/exam';
import { buildPools } from '../src/engine/pools';
import { createDrill, drillAction, isDrill } from '../src/engine/progress';
import { candidates, MAX_SET, pickSet } from '../src/engine/sets';
import {
  cleanHighlights,
  keywordSpans,
  normalize,
  toggleAcross,
  toggleSpan,
  trimSpan,
  validHighlights,
  withSpans,
} from '../src/engine/highlights';
import type { Span } from '../src/content/types';

describe('highlight spans', () => {
  it('adds a span, merging any that overlap or touch', () => {
    expect(toggleSpan([], 2, 5)).toEqual([[2, 5]]);
    expect(toggleSpan([[2, 5]], 5, 8)).toEqual([[2, 8]]);
    expect(
      toggleSpan(
        [
          [2, 5],
          [9, 12],
        ],
        4,
        10,
      ),
    ).toEqual([[2, 12]]);
    expect(
      normalize([
        [8, 9],
        [1, 3],
        [2, 4],
      ]),
    ).toEqual([
      [1, 4],
      [8, 9],
    ]);
  });
  it('highlighting the same letters or words twice removes the highlight', () => {
    expect(toggleSpan(toggleSpan([], 3, 9), 3, 9)).toEqual([]);
  });
  it('removing part of a highlight leaves the rest, and a middle piece splits it in two', () => {
    expect(toggleSpan([[2, 10]], 2, 5)).toEqual([[5, 10]]);
    expect(toggleSpan([[2, 10]], 7, 10)).toEqual([[2, 7]]);
    expect(toggleSpan([[2, 10]], 4, 6)).toEqual([
      [2, 4],
      [6, 10],
    ]);
  });
  it('a selection that is only partly highlighted becomes fully highlighted', () => {
    expect(toggleSpan([[2, 5]], 3, 8)).toEqual([[2, 8]]);
    expect(
      toggleSpan(
        [
          [2, 5],
          [7, 9],
        ],
        1,
        10,
      ),
    ).toEqual([[1, 10]]);
  });
  it('ignores empty or backwards ranges and stops adding past the cap', () => {
    expect(toggleSpan([[2, 5]], 4, 4)).toEqual([[2, 5]]);
    expect(toggleSpan([[2, 5]], 9, 3)).toEqual([[2, 5]]);
    const full: Span[] = Array.from({ length: 200 }, (_, i) => [i * 3, i * 3 + 1]);
    expect(toggleSpan(full, 1000, 1001)).toBe(full);
  });
  it('trims whitespace from both ends of a selection', () => {
    expect(trimSpan('  hello world  ', 0, 15)).toEqual([2, 13]);
    expect(trimSpan('a b', 1, 2)).toBeNull();
  });
});

describe('keyword spans', () => {
  const text = 'abuse it, then abuse it again. Not abusive.';
  it('finds the requested occurrence of the text in a region', () => {
    expect(keywordSpans(text, [{ region: 'passage', text: 'abuse', occurrence: 1 }], 'passage')).toEqual([[0, 5]]);
    expect(keywordSpans(text, [{ region: 'passage', text: 'abuse', occurrence: 2 }], 'passage')).toEqual([[15, 20]]);
  });
  it('skips other regions and occurrences that do not exist', () => {
    const targets = [
      { region: 'question' as const, text: 'abuse', occurrence: 1 },
      { region: 'passage' as const, text: 'abuse', occurrence: 9 },
    ];
    expect(keywordSpans(text, targets, 'passage')).toEqual([]);
    expect(keywordSpans(text, targets, 'question')).toEqual([[0, 5]]);
  });
});

describe('one selection across several regions (IELTS)', () => {
  it('highlights every picked piece, joining what is there', () => {
    expect(
      toggleAcross({ '0': [[0, 4]] }, [
        ['0', [2, 9]],
        ['1', [0, 3]],
      ]),
    ).toEqual({ '0': [[0, 9]], '1': [[0, 3]] });
  });
  it('removes only when every piece is already highlighted, and drops an emptied region', () => {
    const marks = { '0': [[0, 9]] as Span[], '10001': [[3, 6]] as Span[] };
    expect(
      toggleAcross(marks, [
        ['0', [2, 4]],
        ['10001', [3, 6]],
      ]),
    ).toEqual({
      '0': [
        [0, 2],
        [4, 9],
      ],
    });
    expect(
      toggleAcross(marks, [
        ['0', [2, 4]],
        ['1', [0, 2]],
      ]),
    ).toEqual({ '0': [[0, 9]], '10001': [[3, 6]], '1': [[0, 2]] });
    expect(marks['0']).toEqual([[0, 9]]);
  });
  it('reads overlapping highlights saved by the earlier IELTS tool as one', () => {
    expect(
      toggleAcross(
        {
          '0': [
            [5, 12],
            [0, 8],
          ],
        },
        [['0', [6, 10]]],
      ),
    ).toEqual({
      '0': [
        [0, 6],
        [10, 12],
      ],
    });
  });
});

describe('saved highlights', () => {
  it('accepts well-formed highlights for the session positions only', () => {
    const good = {
      p1: {
        passage: [
          [0, 4],
          [6, 9],
        ],
        question: [[1, 2]],
      },
    };
    expect(validHighlights(good, ['p1', 'p2'])).toBe(true);
    expect(validHighlights(good, ['p2'])).toBe(false);
    expect(validHighlights({})).toBe(true);
  });
  it('rejects overlapping, reversed, fractional, negative, oversized or unknown-region spans', () => {
    for (const bad of [
      [
        [0, 4],
        [3, 6],
      ],
      [
        [0, 4],
        [4, 6],
      ],
      [[5, 2]],
      [[1.5, 3]],
      [[-1, 3]],
      [[0, 2_000_000]],
      [[0, 0]],
      [[0]],
      'x',
    ])
      expect(validHighlights({ p: { passage: bad } }), JSON.stringify(bad)).toBe(false);
    expect(validHighlights({ p: { footer: [[0, 1]] } })).toBe(false);
    expect(validHighlights([])).toBe(false);
    expect(validHighlights({ p: { passage: Array.from({ length: 201 }, (_, i) => [i * 3, i * 3 + 1]) } })).toBe(false);
  });
  it('replaces one region, and drops empty regions and positions', () => {
    let h = withSpans(undefined, 'p1', 'passage', [[0, 3]]);
    h = withSpans(h, 'p1', 'question', [[2, 4]]);
    expect(h).toEqual({ p1: { passage: [[0, 3]], question: [[2, 4]] } });
    h = withSpans(h, 'p1', 'passage', []);
    expect(h).toEqual({ p1: { question: [[2, 4]] } });
    expect(withSpans(h, 'p1', 'question', [])).toBeUndefined();
  });
  it('cleaning copies the spans so a backup shares nothing with the live record', () => {
    const live = { p: { passage: [[0, 3]] as Span[] } },
      copy = cleanHighlights(live);
    expect(copy).toEqual(live);
    expect(copy.p.passage).not.toBe(live.p.passage);
  });
});

describe('highlight actions in saved sessions', () => {
  const time = '2026-10-29T10:00:00.000Z',
    section = library.sections['test-1/verbal-first'],
    first = section.positions[0].id;
  const open = () => createAttempt(section.id, library.version, 'hl-attempt-test-case-1', time);
  const act = (a: ReturnType<typeof open>, spans: Span[], positionId = first) =>
    transition(a, { type: 'highlight', positionId, region: 'passage', spans }, time);

  it('an untimed session stores, replaces and clears highlights without touching answers', () => {
    const a = act(open(), [[0, 5]]);
    expect(a.highlights).toEqual({ [first]: { passage: [[0, 5]] } });
    expect(a.revision).toBe(1);
    expect(
      act(a, [
        [0, 5],
        [9, 12],
      ]).highlights![first].passage,
    ).toEqual([
      [0, 5],
      [9, 12],
    ]);
    expect(act(a, []).highlights).toBeUndefined();
    expect(isAttempt(a)).toBe(true);
  });
  it('ignores malformed spans, and a submitted session stays as it was', () => {
    const a = open();
    expect(act(a, [[5, 2]])).toBe(a);
    const done = transition(act(a, [[0, 5]]), { type: 'submit' }, time);
    expect(act(done, [[0, 9]])).toBe(done);
    expect(done.highlights![first].passage).toEqual([[0, 5]]);
  });
  it('a stored session with broken highlights is rejected', () => {
    expect(isAttempt({ ...act(open(), [[0, 5]]), highlights: { x: { passage: [[3, 1]] } } })).toBe(false);
  });
  it('a practice set keeps highlights only for its own questions', () => {
    const ids = section.positions.slice(0, 3).map(p => p.id),
      d = createDrill(ids, library, time, 'hl-drill-test-case-1');
    const next = drillAction(d, { type: 'highlight', id: ids[1], region: 'question', spans: [[2, 6]] }, time);
    expect(next.highlights).toEqual({ [ids[1]]: { question: [[2, 6]] } });
    expect(isDrill(next)).toBe(true);
    expect(isDrill({ ...next, highlights: { elsewhere: { question: [[2, 6]] } } })).toBe(false);
    expect(drillAction(d, { type: 'highlight', id: 'not-in-set', region: 'question', spans: [[2, 6]] }, time)).toBe(d);
  });
  it('a full test has the tools off unless asked, and ignores highlights while they are off', () => {
    const config = { testId: 'test-1', routes: { quant: 'medium', verbal: 'medium' } as const, multiplier: 1 };
    const off = createExam(library, config, Date.parse(time), 'hl-exam-off-test-case-1'),
      on = createExam(library, { ...config, tools: true }, Date.parse(time), 'hl-exam-on-test-case-1');
    expect(off.tools).toBeUndefined();
    expect(on.tools).toBe(true);
    for (const e of [off, on]) {
      expect(isExam(e)).toBe(true);
      expect(isExam({ ...e, tools: false })).toBe(false);
    }
    const toNext = (e: typeof on) => {
      const f = examAction(e, { type: 'finish', stageId: 'writing' }, library, Date.parse(time) + 1000);
      return examAction(f, { type: 'start', stageId: f.stages[f.currentStage].id }, library, Date.parse(time) + 2000);
    };
    const run = (e: typeof on) => {
      const s = toNext(e),
        stage = s.stages[s.currentStage],
        id = library.sections[stage.id].positions[0].id;
      return examAction(
        s,
        { type: 'highlight', stageId: stage.id, positionId: id, region: 'passage', spans: [[0, 4]] },
        library,
        Date.parse(time) + 3000,
      );
    };
    expect(run(off).stages[1].attempt!.highlights).toBeUndefined();
    expect(Object.values(run(on).stages[1].attempt!.highlights!)[0].passage).toEqual([[0, 4]]);
  });
});

describe('highlights in backups', () => {
  const time = '2026-10-29T10:00:00.000Z',
    sectionId = 'test-1/verbal-first',
    first = library.sections[sectionId].positions[0].id;
  const backup = (highlights: unknown, tools = true): Backup => {
    const a = { ...createAttempt(sectionId, library.version, 'hl-backup-attempt-case-1', time), highlights } as never;
    const e = createExam(
      library,
      { testId: 'test-2', routes: { quant: 'hard', verbal: 'easy' }, multiplier: 1, tools },
      Date.parse(time),
      'hl-backup-exam-case-1',
    );
    return {
      format: 'gre-studio-backup',
      schemaVersion: 1,
      exportedAt: time,
      datasetVersion: library.version,
      attempts: [a],
      exams: [e],
      drills: [],
      essays: [],
      ielts: [],
      study: [],
    };
  };
  it('are kept, with the full-test tools setting, through export and import', () => {
    const good = backup({
      [first]: {
        passage: [
          [0, 5],
          [8, 10],
        ],
        question: [[1, 3]],
      },
    });
    const copy = validateBackup(JSON.parse(JSON.stringify(good)), library);
    expect(copy.attempts[0].highlights).toEqual(good.attempts[0].highlights);
    expect(copy.exams[0].tools).toBe(true);
    expect(validateBackup(JSON.parse(JSON.stringify(backup(undefined, false))), library).exams[0].tools).toBeUndefined();
  });
  it('are refused when malformed or when they point outside their session', () => {
    expect(() => validateBackup(backup({ [first]: { passage: [[9, 2]] } }), library)).toThrow();
    expect(() => validateBackup(backup({ 'test-9/elsewhere#1': { passage: [[0, 2]] } }), library)).toThrow(/outside its session|malformed/);
  });
});

describe('the 100 question limit', () => {
  const pools = buildPools(library);
  it('never lets a set or retry hold more than 100 questions, even when more are asked for or available', () => {
    expect(MAX_SET).toBe(100);
    expect(candidates(library, pools, { subject: 'quant', tier: 'mixed', topic: null }).length).toBeGreaterThan(100);
    const picked = pickSet(library, pools, { subject: 'quant', tier: 'mixed', topic: null, count: 500, preferNew: false }, new Set());
    expect(picked).toHaveLength(100);
    expect(new Set(picked).size).toBe(100);
    expect(pickSet(library, pools, { subject: 'quant', tier: 'easy', topic: null, count: 500, preferNew: false }, new Set())).toHaveLength(
      45,
    );
  });
});
