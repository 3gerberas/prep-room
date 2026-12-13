import React, { useEffect, useMemo, useRef, useState } from 'react';
import { library, sectionName } from '../../content/library';
import { setTitle } from '../../content/labels';
import { drillTitle } from '../../content/drillTitle';
import { sectionTitle } from '../../content/titles';
import type { Attempt } from '../../content/types';
import { buildPools } from '../../engine/pools';
import {
  choiceOfTest,
  isPracticeChoice,
  promptsOf,
  realSource,
  sectionFilter,
  sourceKinds,
  sourceLabel,
  validChoice,
} from '../../content/sources';
import { useRemembered } from '../../storage/remembered';
import { SaveBadge } from '../../components/SaveBadge';
import type { SaveState } from '../../storage/attempts';
import { compatibleDrill, createDrill, observations, type Drill, type DrillClock } from '../../engine/progress';
import { kindLabel, sessionRows } from '../../engine/sessions';
import { pickSet, poolStats, seenQuestions, shuffle, type SetRequest, type Subject } from '../../engine/sets';
import { isCurrent } from '../../engine/versions';
import { snapshot } from '../../storage/backups';
import { writeRecovered } from '../../storage/recovery';
import { useActivity } from '../../storage/activity';
import { OriginalSections } from './OriginalSections';
import { SetupPanel } from './SetupPanel';
import { AreaTabs, ModeSwitch, SourceNav, type Area, type AreaInfo, type Mode } from './LibraryNav';
import { CollectionPractice, type Order } from './CollectionPractice';
import { WritingPanel } from '../writing/WritingPanel';
import { sectionConfig, useStartDialog, type ExamConfig } from '../exam/ExamSetup';
import { remember } from '../../storage/remembered';
import { StatusBadge } from '../../components/StatusBadge';

/** The first practice area a source has questions for. */
const firstSubject = (source: string): Subject => {
  const p = buildPools(library, realSource(library, source) || undefined, sectionFilter(library, source));
  return (['quant', 'verbal'] as const).find(s => Object.values(p[s]).some(x => x.length)) ?? 'quant';
};
const RECENT = 3;

interface Props {
  attempts: Attempt[];
  save: SaveState['status'];
  blocked: boolean;
  openEssay: (id: string) => void;
  open: (id: string) => void;
  start: (id: string) => void;
  startExam: (config: ExamConfig) => void;
  openExam: (id: string) => void;
  openSet: (id: string) => void;
  seeAll: () => void;
}

export function PracticeLibrary({ attempts, save, blocked, openEssay, open, start, startExam, openExam, openSet, seeAll }: Props) {
  const { ask, dialog } = useStartDialog(startExam),
    [tools] = useRemembered<'on' | 'off'>('exam-tools', 'off', v => v === 'on' || v === 'off');
  const [error, setError] = useState('');
  const [order, setOrder] = useRemembered<Order>('library-order', 'book', v => v === 'book' || v === 'shuffled');
  const [source, setSource] = useRemembered<string>('library-source', 'gregmat', validChoice(library)),
    sourceId = realSource(library, source),
    keep = sectionFilter(library, source);
  const isBook = !!sourceId && isPracticeChoice(library, source);
  const [storedPanel, setPanel] = useRemembered<Area>('library-panel', 'quant', v => v === 'quant' || v === 'verbal' || v === 'writing'),
    [storedMode, setMode] = useRemembered<Mode>('library-mode', 'pick', v => v === 'pick' || v === 'random');
  const starting = useRef(false),
    [startingSet, setStartingSet] = useState(false);
  const [records, setRecords] = useState<Awaited<ReturnType<typeof snapshot>>>({
    attempts: [],
    exams: [],
    drills: [],
    essays: [],
    ielts: [],
    study: [],
  });
  const activity = useActivity(),
    pools = useMemo(() => buildPools(library, sourceId || undefined, keep), [source]);
  useEffect(() => {
    if (activity.pending) return;
    snapshot()
      .then(setRecords)
      .catch(e => setError((e as Error).message));
  }, [activity.pending]);
  const rows = useMemo(() => observations(records.attempts, records.exams, records.drills, library), [records]);
  const stats = useMemo(() => poolStats(library, pools, rows), [pools, rows]);
  const seen = useMemo(() => seenQuestions(rows), [rows]);

  /** Create a practice set, save it and open it, one at a time; if it fails, say so and allow another try. */
  async function launchSet(create: () => Drill) {
    if (starting.current || blocked) return;
    starting.current = true;
    setStartingSet(true);
    setError('');
    try {
      const set = create();
      await writeRecovered('drills', set);
      openSet(set.id);
    } catch (e) {
      starting.current = false;
      setStartingSet(false);
      setError(`The set could not be started. ${(e as Error).message}`);
    }
  }

  const startSet = (request: SetRequest, minutes: number | null) =>
    launchSet(() => {
      const ids = pickSet(library, pools, request, seen),
        plan = { subject: request.subject, tier: request.tier, topic: request.topic },
        now = Date.now();
      const clock: DrillClock | undefined = minutes
        ? { durationSeconds: minutes * 60, startedAt: now, deadline: now + minutes * 60_000 }
        : undefined;
      const prefix = source === 'gregmat' ? '' : source ? `${sourceLabel(library, source)} · ` : 'All Sources · ';
      return createDrill(ids, library, new Date(now).toISOString(), undefined, {
        title: prefix + setTitle(plan),
        plan,
        origin: { kind: 'random', choice: source },
        ...(clock ? { clock } : {}),
      });
    });

  /** A fixed-order section started with its questions in random order: a practice set over the same positions. */
  const startShuffled = (sectionId: string) =>
    launchSet(() => {
      const s = library.sections[sectionId],
        now = new Date().toISOString();
      const plan = { subject: s.subject, tier: s.difficulty === 'shared' ? ('unrated' as const) : s.difficulty, topic: null };
      const title = s.kind === 'practice_set' ? `${s.title} (Shuffled)` : `${sectionTitle(library, s)} · ${sectionName(s)} (Shuffled)`;
      return createDrill(shuffle(s.positions.map(p => p.id)), library, now, undefined, {
        title,
        plan,
        origin: { kind: 'section', choice: source, shuffled: true, sectionId },
      });
    });

  const unfinished = [
    ...attempts
      .filter(a => a.status === 'in_progress' && isCurrent(library, a, a.sectionId))
      .map(a => ({
        at: a.updatedAt,
        title: sectionTitle(library, library.sections[a.sectionId]),
        detail: `${sectionName(library.sections[a.sectionId])} · question ${a.currentIndex + 1} of ${library.sections[a.sectionId].positions.length}`,
        go: () => open(a.id),
      })),
    ...records.drills
      .filter(d => d.plan && d.status === 'in_progress' && compatibleDrill(d, library))
      .map(d => ({
        at: d.updatedAt,
        title: drillTitle(d, library),
        detail: `Practice set · question ${d.currentIndex + 1} of ${d.positionIds.length}${d.clock ? ' · timed' : ''}`,
        go: () => openSet(d.id),
      })),
    ...sessionRows(records, library)
      .filter(r => (r.kind === 'full_test' || r.kind === 'timed_section') && !r.done && r.usable)
      .map(r => ({ at: r.updatedAt, title: r.title, detail: `${kindLabel[r.kind]} · ${r.detail}`, go: () => openExam(r.id) })), // a full test or timed section left open: saved tests are no longer listed on a page of their own
  ].sort((a, b) => b.at.localeCompare(a.at))[0];
  const recent = sessionRows(records, library)
    .filter(r => ['practice', 'practice_set', 'full_test', 'timed_section'].includes(r.kind))
    .slice(0, RECENT);
  const hasQuestions = (s: Subject) => Object.values(pools[s]).some(p => p.length);
  const prompts = promptsOf(library, source); // the essay prompts of this source; a source with none has no Writing area
  const areas: AreaInfo[] = [
    ...(['quant', 'verbal'] as const).filter(hasQuestions).map(subject => ({
      subject,
      total: Object.values(stats[subject]).reduce((n, x) => n + x.total, 0),
      answered: Object.values(stats[subject]).reduce((n, x) => n + x.seen, 0),
    })),
    ...(prompts.length ? [{ subject: 'writing' as const, total: prompts.length }] : []),
  ];
  const panel: Subject = storedPanel !== 'writing' && hasQuestions(storedPanel) ? storedPanel : firstSubject(source);
  const hasSets = source !== '',
    mode: Mode = hasSets ? storedMode : 'random';
  /** The sources with whole tests to run section by section (GregMat's tests, each book's own test) form the Tests kind: one board shows all their tests, grouped. Quizzes and books are lists. */
  const kinds = sourceKinds(library),
    kind = kinds.find(k => k.choices.some(([id]) => id === source));
  const boardTests =
      hasSets && kind?.tests
        ? Object.values(library.tests)
            .filter(t => kind.choices.some(([id]) => realSource(library, id) === t.sourceId))
            .map(t => t.id)
        : [],
    usesBoard = boardTests.length > 0;
  const showAreas = mode === 'random' || (isBook && !usesBoard);

  const inWriting = storedPanel === 'writing' && prompts.length > 0 && showAreas,
    hasBar = !inWriting && (mode === 'random' || usesBoard);
  return (
    <div className={`library ${hasBar ? 'has-bar' : ''}`}>
      {dialog}
      <div className="page-top">
        <h1>GRE</h1>
        <SaveBadge status={save} />
      </div>
      <p className="lede">Quantitative, Verbal and Writing practice, and every full test, from GregMat and the ETS books.</p>
      {unfinished && (
        <div className="continue">
          <div>
            <h2>{unfinished.title}</h2>
            <p>{unfinished.detail}</p>
          </div>
          <button className="primary" disabled={blocked} onClick={unfinished.go}>
            Continue Where You Left Off
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className="error">
          <p>{error}</p>
        </div>
      )}
      <div className="lib-body">
        <SourceNav
          value={source}
          kinds={kinds}
          onChange={setSource}
          picking={mode === 'pick'}
          mode={
            <ModeSwitch
              value={inWriting ? 'none' : mode}
              onChange={setMode}
              off={inWriting ? 'Writing has its own prompts' : !hasSets ? 'All Sources is always a random mix' : ''}
            />
          }
        />
        <div className="lib-main">
          {showAreas && (
            <div className="lib-bar with-tabs">
              <AreaTabs areas={areas} value={inWriting ? 'writing' : panel} onChange={setPanel} />
            </div>
          )}
          {inWriting && <WritingPanel prompts={prompts} blocked={blocked} openEssay={openEssay} />}
          {!inWriting && mode === 'pick' && !usesBoard && isBook && (
            <CollectionPractice
              choice={source}
              subject={panel}
              onSubject={setPanel}
              attempts={attempts}
              blocked={blocked || startingSet}
              start={start}
              open={open}
              order={order}
              onOrder={setOrder}
              startShuffled={id => void startShuffled(id)}
              startTimed={(testId, sectionId) =>
                ask(sectionConfig(testId, sectionId, 1, { quant: 'medium', verbal: 'medium', tools }), false)
              }
              seeFullTests={testId => {
                remember('board-run', 'full');
                setSource(choiceOfTest(library, testId));
              }}
            />
          )}
          {!inWriting && mode === 'pick' && usesBoard && (
            <OriginalSections
              exams={records.exams}
              tests={boardTests}
              sourceId={sourceId}
              onTest={id => setSource(choiceOfTest(library, id))}
              openEssay={openEssay}
              attempts={attempts}
              open={open}
              start={start}
              blocked={blocked || startingSet}
              ask={ask}
              order={order}
              onOrder={setOrder}
              startShuffled={id => void startShuffled(id)}
            />
          )}
          {!inWriting && mode === 'random' && (
            <SetupPanel
              key={`${source}:${panel}`}
              subject={panel}
              pools={pools}
              rows={rows}
              blocked={blocked || startingSet}
              onStart={(r, m) => void startSet(r, m)}
            />
          )}
        </div>
      </div>
      <h2 className="page-heading">Recent Practice</h2>
      {recent.length === 0 ? (
        <p className="empty">No sessions yet. Choose an area above and start practicing.</p>
      ) : (
        <>
          <ul className="sessions">
            {recent.map(r => (
              <li className="session-row" key={r.key}>
                <div>
                  <strong>{r.title}</strong>
                  <p>
                    {kindLabel[r.kind]} · {r.detail} · {new Date(r.updatedAt).toLocaleDateString()}
                  </p>
                </div>
                <StatusBadge score={r.score} done={r.done} />
                <button
                  disabled={!r.usable || blocked}
                  onClick={() => (r.kind === 'practice' ? open(r.id) : r.kind === 'practice_set' ? openSet(r.id) : openExam(r.id))}
                >
                  {r.done ? 'Review' : 'Resume'}
                </button>
              </li>
            ))}
          </ul>
          <button className="text-button see-all" onClick={seeAll}>
            See All Sessions
          </button>
        </>
      )}
    </div>
  );
}
