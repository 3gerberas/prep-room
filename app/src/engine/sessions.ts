import { sectionName, stageSectionName } from '../content/library';
import type { Attempt, Library } from '../content/types';
import { compatibleExam, examResults, testShape, type Exam } from './exam';
import { grade, sectionResults } from './grading';
import { isCurrent } from './versions';
import { sectionTitle } from '../content/titles';
import { drillTitle } from '../content/drillTitle';
import { compatibleDrill, positionMap, type Drill } from './progress';
import { essayTitle, essayWords, isTimed, type Essay } from './essays';
import type { IeltsSession } from './ieltsSessions';
import { scoreTest } from './ielts';
import { ieltsBooks } from '../content/ielts';

export type SessionKind = 'practice' | 'timed_section' | 'full_test' | 'retry' | 'practice_set' | 'essay' | 'ielts';
export interface SessionRow {
  key: string;
  kind: SessionKind;
  id: string;
  title: string;
  detail: string;
  updatedAt: string;
  done: boolean;
  usable: boolean;
  score?: { correct: number; total: number };
}
export const kindLabel: Record<SessionKind, string> = {
  practice_set: 'Practice Set',
  practice: 'Practice',
  timed_section: 'Timed Section',
  full_test: 'Full Test',
  retry: 'Retry',
  essay: 'Essay',
  ielts: 'IELTS',
};

const total = (rows: { correct: number; total: number }[]) => ({
  correct: rows.reduce((n, r) => n + r.correct, 0),
  total: rows.reduce((n, r) => n + r.total, 0),
});

function practiceRow(a: Attempt, data: Library): SessionRow {
  const section = data.sections[a.sectionId],
    usable = !!section && isCurrent(data, a, a.sectionId),
    done = a.status === 'submitted';
  return {
    key: `practice:${a.id}`,
    kind: 'practice',
    id: a.id,
    title: section ? sectionTitle(data, section) : 'Earlier library',
    detail: section ? sectionName(section) : a.sectionId,
    updatedAt: a.updatedAt,
    done,
    usable,
    ...(usable && done ? { score: total([sectionResults(section, a, data)]) } : {}),
  };
}
function examRow(e: Exam, data: Library): SessionRow {
  const usable = compatibleExam(e, data),
    done = e.status === 'completed',
    full = e.kind === 'full_test';
  const detail = full
    ? (done ? testShape(data.tests[e.testId], data) : `Stage ${e.currentStage + 1} of ${e.stages.length}`) + (e.untimed ? ' · untimed' : '')
    : usable
      ? stageSectionName(data.sections[e.stages[0].id])
      : e.stages[0].id;
  return {
    key: `exam:${e.id}`,
    kind: e.kind,
    id: e.id,
    title: data.tests[e.testId]?.title || e.testId,
    detail,
    updatedAt: e.updatedAt,
    done,
    usable,
    ...(usable && done ? { score: total(examResults(e, data)) } : {}),
  };
}
function drillRow(d: Drill, data: Library): SessionRow {
  const usable = compatibleDrill(d, data),
    done = d.status === 'submitted';
  const score =
    usable && done
      ? {
          correct: d.positionIds.filter(id => {
            const q = data.questions[positionMap(data).get(id)!.position.questionId];
            return grade(q, data.answers[q.id], d.responses[id]).correct;
          }).length,
          total: d.positionIds.length,
        }
      : undefined;
  return {
    key: `${d.plan ? 'set' : 'retry'}:${d.id}`,
    kind: d.plan ? 'practice_set' : 'retry',
    id: d.id,
    title: drillTitle(d, data),
    detail: `${d.positionIds.length} questions`,
    updatedAt: d.updatedAt,
    done,
    usable,
    ...(score ? { score } : {}),
  };
}

function essayRow(e: Essay): SessionRow {
  return {
    key: `essay:${e.id}`,
    kind: 'essay',
    id: e.id,
    title: essayTitle(e),
    detail: `${essayWords(e).toLocaleString('en-US')} words${isTimed(e) ? ' · timed' : ''}`,
    updatedAt: e.updatedAt,
    done: e.status === 'finished',
    usable: true,
  };
}

/** An IELTS passage: its book and test, the passage, and the raw score once submitted. A book or passage no longer in the app makes it unusable. */
export function ieltsRow(s: IeltsSession): SessionRow {
  const row = ieltsRowOf(s);
  return s.sitting ? { ...row, detail: `Full Test · ${row.detail}` } : row; // a section of a Full Test says so
}
function ieltsRowOf(s: IeltsSession): SessionRow {
  if (s.skill === 'writing') {
    // a Writing session has no score: it is read, not graded
    const book = ieltsBooks.find(b => b.id === s.bookId);
    return {
      key: `ielts:${s.id}`,
      kind: 'ielts',
      id: s.id,
      title: `${book?.label ?? s.bookId}, Test ${s.test} Writing`,
      detail: `${s.part === 0 ? 'Both tasks' : `Task ${s.part}`}${s.deadline ? ' · timed' : ''}`,
      updatedAt: s.updatedAt,
      done: s.status === 'submitted',
      usable: !!book?.writingTests[s.test],
    };
  }
  const book = ieltsBooks.find(b => b.id === s.bookId),
    listening = s.skill === 'listening',
    test = listening ? book?.listeningTests[s.test] : book?.readingTests[s.test],
    passage = test?.passages.find(p => p.number === s.part),
    whole = s.part === 0;
  const done = s.status === 'submitted',
    usable = listening ? !!book?.listeningAudio[s.test] && (whole ? test?.passages.length === 4 : !!passage) : whole ? !!test : !!passage; // a Listening part also needs its recording
  if (listening)
    return {
      key: `ielts:${s.id}`,
      kind: 'ielts',
      id: s.id,
      title: `${book?.label ?? s.bookId}, Test ${s.test} Listening`,
      detail: whole ? 'Whole recording' : `Part ${s.part}`,
      updatedAt: s.updatedAt,
      done,
      usable,
      ...(done && usable ? { score: (({ correct, total }) => ({ correct, total }))(scoreTest(test!, s.part, s.responses)) } : {}),
    };
  return {
    key: `ielts:${s.id}`,
    kind: 'ielts',
    id: s.id,
    title: `${book?.label ?? s.bookId}, Test ${s.test} Reading`,
    detail: whole
      ? s.deadline
        ? 'Whole test · 60 minutes'
        : 'Whole test'
      : `Passage ${s.part}${passage ? `: ${passage.title}` : ''}${s.deadline ? ' · timed' : ''}`,
    updatedAt: s.updatedAt,
    done,
    usable,
    ...(done && usable ? { score: (({ correct, total }) => ({ correct, total }))(scoreTest(test!, s.part, s.responses)) } : {}),
  };
}

/** Every saved session of every kind, newest first. */
export function sessionRows(
  records: { attempts: Attempt[]; exams: Exam[]; drills: Drill[]; essays?: Essay[]; ielts?: IeltsSession[] },
  data: Library,
): SessionRow[] {
  return [
    ...records.attempts.map(a => practiceRow(a, data)),
    ...records.exams.map(e => examRow(e, data)),
    ...records.drills.map(d => drillRow(d, data)),
    ...(records.essays ?? []).map(essayRow),
    ...(records.ielts ?? []).map(ieltsRow),
  ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Where a whole GRE test stands, for its button on the board (shaped like an IELTS grid cell): a full test still open is In Progress; else
 * the newest finished full test gives "Last: 38 / 54" (questions right, raw); else the sections practised on their own or timed ("2 Sections Done",
 * In Progress while one is open); else Not Started. */
export type TestState = { kind: 'new' | 'going' | 'done'; text: string };
export function testState(testId: string, records: { attempts: Attempt[]; exams: Exam[] }, data: Library): TestState {
  const exams = records.exams.filter(e => e.testId === testId && compatibleExam(e, data)),
    newest = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt);
  const full = exams.filter(e => e.kind === 'full_test').sort(newest);
  if (full.some(e => e.status === 'in_progress')) return { kind: 'going', text: 'In Progress' };
  const last = full.find(e => e.status === 'completed');
  if (last) {
    const s = total(examResults(last, data));
    return { kind: 'done', text: `Last: ${s.correct} / ${s.total}` };
  }
  const ids = new Set(data.tests[testId].sectionIds),
    attempts = records.attempts.filter(a => ids.has(a.sectionId) && isCurrent(data, a, a.sectionId)),
    timed = exams.filter(e => e.kind === 'timed_section');
  const done = new Set([
    ...attempts.filter(a => a.status === 'submitted').map(a => a.sectionId),
    ...timed.filter(e => e.status === 'completed').map(e => e.stages[0].id),
  ]);
  if (attempts.some(a => a.status === 'in_progress') || timed.some(e => e.status === 'in_progress'))
    return { kind: 'going', text: 'In Progress' };
  return done.size ? { kind: 'done', text: `${done.size} Section${done.size > 1 ? 's' : ''} Done` } : { kind: 'new', text: 'Not Started' };
}
