import React, { useEffect, useRef, useState } from 'react';
import { library, sectionName } from '../../content/library';
import { SaveBadge } from '../../components/SaveBadge';
import { Toggle } from '../../components/Toggle';
import { useNarrow } from '../../components/useNarrow';
import { remember, useRemembered } from '../../storage/remembered';
import { sourceFilterChoices } from '../../content/sources';
import { drillTitle } from '../../content/drillTitle';
import { OfflinePanel } from '../../offline/OfflinePanel';
import { SettingsPanel } from './SettingsPanel';
import { wantRetry } from '../ielts/retryIntent';
import { IeltsProgress } from './IeltsProgress';
import { Segmented } from '../ielts/SpeakingControls';
import { RetryView } from './RetryView';
import { SyncCard } from './SyncCard';
import { lastBackupLine } from '../../engine/lastBackup';
import { useSync } from '../../storage/sync';
import { PerformanceCharts } from './PerformanceCharts';
import { TOPICS, TOPIC_LABEL } from '../../content/labels';
import {
  compatibleDrill,
  createDrill,
  drillAction,
  expireDrill,
  observations,
  retryCandidates,
  type Drill,
  type DrillAction,
  type Observation,
} from '../../engine/progress';
import { MAX_BACKUP_BYTES, importPlan, parseBackup, type Backup } from '../../engine/backup';
import { clearSessions, importBackup, makeBackup, snapshot } from '../../storage/backups';
import { DrillQueue } from '../../storage/drillQueue';
import { setActivity, useActivity } from '../../storage/activity';
import { adopt } from '../../storage/recovery';
import { pushRoute } from '../../routing';
import type { SaveState } from '../../storage/attempts';
import { StatusBadge } from '../../components/StatusBadge';
import { saveFailureText } from '../../storage/saveFailure';

const sheets = (n: number) => `${n} study sheet${n === 1 ? '' : 's'}`;

const names: Record<string, string> = {
  quant: 'Quantitative',
  verbal: 'Verbal',
  shared: 'First Section',
  book: 'Practice Sets',
  easy: 'Easy Route',
  medium: 'Medium Route',
  hard: 'Hard Route',
  single_select: 'Single Select',
  multiple_select: 'Multiple Select',
  quantitative_comparison: 'Quantitative Comparison',
  multi_blank: 'Multi-Blank',
  numeric_entry: 'Numeric Entry',
  synonym_pairs: 'Synonym Pairs',
};
const PROGRESS_TABS = [
  ['insights', 'Performance'],
  ['retries', 'Retry Questions'],
] as const;
const SETTINGS_TABS = [
  ['general', 'General'],
  ['backup', 'Backups'],
  ['offline', 'Offline Access'],
  ['updates', 'Updates'],
] as const;
/**
 * Two pages that share the saved records: Progress, for both exams (a GRE / IELTS switch: GRE has Performance and Retry Questions, and the retry sets
 * they open; IELTS has its scores), and Settings (General, Backups, Offline Access and Updates), each with its own remembered tab.
 */
export function ProgressHub({
  visible,
  page,
  onFocus,
  toLibrary,
  openIelts,
  openIeltsTests,
}: {
  visible: boolean;
  page: 'progress' | 'settings';
  onFocus: (on: boolean) => void;
  toLibrary: () => void;
  openIelts: (id: string) => void;
  openIeltsTests: () => void;
}) {
  const [records, setRecords] = useState<Awaited<ReturnType<typeof snapshot>>>({
    attempts: [],
    exams: [],
    drills: [],
    essays: [],
    ielts: [],
    study: [],
  });
  const [ready, setReady] = useState(false),
    [error, setError] = useState(''),
    [progressTab, setProgressTab] = useRemembered<string>('progress-tab', 'insights', v => PROGRESS_TABS.some(([id]) => id === v)),
    [loading, setLoading] = useState(false);
  const [settingsTab, setSettingsTab] = useRemembered<string>('settings-tab', 'general', v => SETTINGS_TABS.some(([id]) => id === v));
  useEffect(() => {
    const open = () => setSettingsTab('updates');
    window.addEventListener('gre-open-updates', open);
    return () => window.removeEventListener('gre-open-updates', open);
  }, []); // the sidebar's Update App button
  const [exam, setExam] = useRemembered<'gre' | 'ielts'>('progress-exam', 'gre', v => v === 'gre' || v === 'ielts');
  const settings = page === 'settings',
    ielts = !settings && exam === 'ielts',
    tab = settings ? settingsTab : progressTab,
    setTab = settings ? setSettingsTab : setProgressTab,
    tabs = settings ? SETTINGS_TABS : PROGRESS_TABS;
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(location.hash.slice(1)).get('retry'));
  const [save, setSave] = useState<SaveState>({ status: 'saved' });
  const drillsRef = useRef<Drill[]>([]),
    queue = useRef<DrillQueue | null>(null);
  if (!queue.current) queue.current = new DrillQueue(setSave);
  const activity = useActivity();
  async function load() {
    setLoading(true);
    try {
      const r = await snapshot();
      adopt('drills', r.drills);
      const drills = r.drills.map(d => (compatibleDrill(d, library) ? expireDrill(d) : d)); // a timed set whose time ran out while you were away is closed
      drills.forEach((d, i) => {
        if (d !== r.drills[i]) queue.current!.enqueue(d);
      });
      drillsRef.current = drills;
      setRecords({ ...r, drills });
      setReady(true);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (visible && !queue.current?.pending) void load();
  }, [visible]);
  useEffect(() => {
    const imported = () => {
      if (!queue.current?.pending) void load();
    };
    const hash = () => setSelected(new URLSearchParams(location.hash.slice(1)).get('retry'));
    const unload = (e: BeforeUnloadEvent) => {
      if (queue.current?.pending) e.preventDefault();
    };
    window.addEventListener('gre-imported', imported);
    window.addEventListener('hashchange', hash);
    window.addEventListener('popstate', hash);
    window.addEventListener('beforeunload', unload);
    return () => {
      window.removeEventListener('gre-imported', imported);
      window.removeEventListener('hashchange', hash);
      window.removeEventListener('popstate', hash);
      window.removeEventListener('beforeunload', unload);
    };
  }, []);
  useEffect(() => {
    setActivity('retries', {
      pending: save.status === 'saving',
      error: save.status === 'error',
      active: records.drills.some(d => d.status === 'in_progress' && compatibleDrill(d, library)),
      timed: records.drills.some(d => d.status === 'in_progress' && !!d.clock && compatibleDrill(d, library)),
    });
  }, [save, records.drills]);
  function store(d: Drill) {
    drillsRef.current = [d, ...drillsRef.current.filter(row => row.id !== d.id)];
    setRecords(r => ({ ...r, drills: drillsRef.current }));
    queue.current!.enqueue(d);
  }
  function open(id: string | null) {
    setSelected(id);
    pushRoute(id ? `#retry=${id}` : '#progress');
    window.scrollTo(0, 0);
  }
  const drill = records.drills.find(d => d.id === selected && compatibleDrill(d, library));
  const rows = observations(records.attempts, records.exams, records.drills, library);
  const badge = (
    <SaveBadge
      status={save.status}
      labels={
        drill?.plan
          ? { saved: 'Practice sets saved on this device', saving: 'Saving set…', error: 'Set not saved' }
          : { saved: 'Retry sessions saved on this device', saving: 'Saving retry…', error: 'Retry not saved' }
      }
    />
  );
  useEffect(() => {
    onFocus(!!drill);
    return () => onFocus(false);
  }, [!!drill]);
  return (
    <div hidden={!visible} className="progress-hub">
      {error && (
        <div className="error" role="alert">
          <p>{error}</p>
          <button onClick={() => void load()}>Retry Loading Progress</button>
        </div>
      )}
      {save.status === 'error' && (
        <div className="error" role="alert">
          <p>{saveFailureText(save.message, 'Keep this tab open.')}</p>
          <button onClick={() => queue.current!.retry()}>Retry Saving Practice</button>
        </div>
      )}
      {!ready && !error && <p>Reading saved progress…</p>}
      {ready && selected && loading && !drill && <p>Opening your set…</p>}
      {ready &&
        !(selected && loading && !drill) &&
        (drill ? (
          <RetryView
            key={drill.id}
            drill={drill}
            status={badge}
            home={drill.plan ? toLibrary : () => open(null)}
            dispatch={action => {
              const latest = drillsRef.current.find(d => d.id === drill.id)!;
              store(drillAction(latest, action));
            }}
          />
        ) : (
          <>
            <div className="page-top">
              <h1>{settings ? 'Settings' : 'Progress'}</h1>
              {!settings && (
                <Segmented
                  label="Exam"
                  value={exam}
                  onChange={setExam}
                  options={[
                    ['gre', 'GRE'],
                    ['ielts', 'IELTS'],
                  ]}
                />
              )}
              {!settings && !ielts && badge}
            </div>
            <p className="lede">
              {settings
                ? 'Sounds, the examiner’s voice, backups, offline access and updates. Everything stays on this Mac.'
                : ielts
                  ? 'How your Listening and Reading scores move, and where the marks go.'
                  : 'Review completed GRE work and retry the questions you missed.'}
            </p>
            {ielts && (
              <IeltsProgress
                sessions={records.ielts}
                onOpen={openIelts}
                onPractise={(bookId, test, skill) => {
                  remember('ielts-book', bookId);
                  remember('ielts-cell', `${test - 1}:${skill}:whole`);
                  openIeltsTests();
                }}
                onRetry={r => {
                  wantRetry(r);
                  openIeltsTests();
                }}
              />
            )}
            {!ielts && (
              <>
                <nav className="tabs hub-tabs" aria-label={settings ? 'Settings' : 'Progress tools'}>
                  {tabs.map(([id, label]) => (
                    <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
                      {label}
                    </button>
                  ))}
                </nav>
                {tab === 'insights' && (
                  <Insights
                    rows={rows}
                    retryTopic={(subject, topic, testId) => {
                      remember('progress-retry-subject', subject);
                      remember('progress-retry-test', testId);
                      remember('progress-retry-topic', topic);
                      remember('progress-retry-list', 'missed');
                      setProgressTab('retries');
                    }}
                  />
                )}
                {tab === 'retries' && (
                  <RetrySetup
                    rows={rows}
                    blocked={activity.pending || activity.error}
                    start={ids => {
                      const d = createDrill(ids, library);
                      store(d);
                      open(d.id);
                    }}
                  />
                )}
                {tab === 'backup' && <BackupPanel refresh={load} />}
                {tab === 'offline' && <OfflinePanel view="offline" openOffline={() => setTab('offline')} />}
                {tab === 'updates' && <OfflinePanel view="updates" openOffline={() => setTab('offline')} />}
                {tab === 'general' && <SettingsPanel key={String(visible)} />}{' '}
                {/* read again each time the page opens: the Speaking screen may have changed the voice */}
                {tab === 'retries' && (
                  <>
                    <h2 className="page-heading">Retry Sessions</h2>
                    {records.drills.length === 0 && <p className="empty">Your focused retry sessions will appear here.</p>}
                    <ul className="sessions">
                      {records.drills.map(d => (
                        <li className="session-row" key={d.id}>
                          <div>
                            <strong>{drillTitle(d, library)}</strong>
                            <p>
                              {d.positionIds.length} questions · {new Date(d.updatedAt).toLocaleDateString()}
                            </p>
                            {!compatibleDrill(d, library) && <small>Earlier library version; preserved.</small>}
                          </div>
                          <StatusBadge done={d.status === 'submitted'} />
                          <button disabled={!compatibleDrill(d, library) || save.status === 'error'} onClick={() => open(d.id)}>
                            {d.status === 'submitted' ? 'Review Retry' : 'Resume Retry'}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </>
        ))}
    </div>
  );
}
const SUBJECTS = [
  ['all', 'Both Subjects'],
  ['quant', 'Quantitative'],
  ['verbal', 'Verbal'],
] as const;
/** Every GregMat test, then the practice-set sources (GregMat Quizzes first); the TOEFL quizzes sit under GregMat Quizzes. A book's fixed test has no entry of its own: its results count under its source (for example ETS Official Guide). */
const TESTS = [
  ['all', 'All Tests'],
  ...Object.values(library.tests)
    .filter(t => t.format !== 'fixed')
    .map(t => [t.id, t.title] as const),
  ...sourceFilterChoices(library),
] as readonly (readonly [string, string])[];
/** What the Import Preview calls each family of saved records. */
const RECORD_NAMES = {
  attempts: 'Practice',
  exams: 'Timed Sections and Full Tests',
  drills: 'Retries and Practice Sets',
  essays: 'Essays',
  ielts: 'IELTS Sessions',
  study: 'Study Card Progress',
} as const;
const KINDS = [
  ['all', 'All Completed'],
  ['practice', 'Untimed Practice'],
  ['timed_section', 'Timed Sections'],
  ['full_test', 'Full Tests'],
  ['retry', 'Retries'],
  ['practice_set', 'Practice Sets'],
] as const;
const PERIODS = [
  ['all', 'All Time'],
  ['7', 'Last 7 Days'],
  ['30', 'Last 30 Days'],
] as const;
const MODES = [
  ['missed', 'All Missed'],
  ['incorrect', 'Incorrect or Incomplete'],
  ['unanswered', 'Unanswered'],
  ['marked', 'Marked'],
] as const;
const SIZES = [
  ['5', 'Up to 5'],
  ['10', 'Up to 10'],
  ['20', 'Up to 20'],
  ['100', 'Up to 100'],
] as const;
const known = (options: readonly (readonly [string, string])[]) => (v: string) => options.some(([id]) => id === v);
/** The Retry tab's Topic choices: the topics of the chosen subject, or all eight. */
const topicsFor = (subject: string): (readonly [string, string])[] => [
  ['all', 'All Topics'],
  ...(subject === 'all' ? [...TOPICS.quant, ...TOPICS.verbal] : TOPICS[subject as 'quant' | 'verbal']).map(
    t => [t, TOPIC_LABEL[t]] as const,
  ),
];
const ALL_TOPICS = topicsFor('all');
/** The Subject and Test filters, each remembered under its own key. */
const useFilters = (prefix: string) => ({
  subject: useRemembered<string>(`${prefix}-subject`, 'all', known(SUBJECTS)),
  testId: useRemembered<string>(`${prefix}-test`, 'all', known(TESTS)),
});
function Filters({
  subject,
  setSubject,
  testId,
  setTestId,
}: {
  subject: string;
  setSubject: (s: string) => void;
  testId: string;
  setTestId: (s: string) => void;
}) {
  return (
    <>
      <Toggle label="Subject" value={subject} options={SUBJECTS} onChange={setSubject} />
      <Toggle label="Test" value={testId} options={TESTS} onChange={setTestId} />
    </>
  );
}
const labelOf = (options: readonly (readonly [string, string])[], value: string) => options.find(([id]) => id === value)?.[1] ?? value;
/** What the filters are set to, leaving out the ones still at "all", or "None" when nothing is filtered. */
const changed = (...filters: [options: readonly (readonly [string, string])[], value: string, standard: string][]) =>
  filters
    .filter(([, value, standard]) => value !== standard)
    .map(([options, value]) => labelOf(options, value))
    .join(' · ') || 'None';
/** The filters of a page. On a phone they sit behind one row that says what is chosen, so the results come first; on a computer they show in full. */
function FilterSheet({ summary, children }: { summary: string; children: React.ReactNode }) {
  const narrow = useNarrow('(max-width: 640px)'),
    [open, setOpen] = useState(false);
  if (!narrow) return <div className="progress-filters">{children}</div>;
  return (
    <details className="filter-sheet" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>
        <strong>Filters</strong>
        <span className="filter-summary">{summary}</span>
      </summary>
      <div className="progress-filters">{children}</div>
    </details>
  );
}
function Insights({
  rows,
  retryTopic,
}: {
  rows: Observation[];
  retryTopic: (subject: 'quant' | 'verbal', topic: string, testId: string) => void;
}) {
  const {
    subject: [subject, setSubject],
    testId: [testId, setTestId],
  } = useFilters('progress');
  const [kind, setKind] = useRemembered<string>('progress-kind', 'all', known(KINDS)),
    [days, setDays] = useRemembered<string>('progress-period', 'all', known(PERIODS));
  const filtered = rows.filter(
    r =>
      (subject === 'all' || r.subject === subject) &&
      (testId === 'all' || r.testId === testId) &&
      (kind === 'all' || r.kind === kind) &&
      (days === 'all' || Date.parse(r.at) >= Date.now() - Number(days) * 86400000),
  );
  return (
    <>
      <FilterSheet summary={changed([SUBJECTS, subject, 'all'], [TESTS, testId, 'all'], [KINDS, kind, 'all'], [PERIODS, days, 'all'])}>
        <Filters {...{ subject, setSubject, testId, setTestId }} />
        <Toggle label="Session Type" value={kind} onChange={setKind} options={KINDS} />
        <Toggle label="Period" value={days} onChange={setDays} options={PERIODS} />
      </FilterSheet>
      <PerformanceCharts
        rows={filtered}
        retryRows={rows.filter(r => testId === 'all' || r.testId === testId)}
        sessions={new Set(filtered.map(r => `${r.kind}:${r.sourceId}`)).size}
        names={names}
        onRetry={(s, topic) => retryTopic(s, topic, testId)}
      />
      <p className="hint">
        Completed sessions only. Repeated attempts count separately in accuracy; unanswered questions count as incorrect. First sections are
        grouped separately from selected difficulty routes. Active full-test sections never appear here.
      </p>
    </>
  );
}
function RetrySetup({ rows, start, blocked }: { rows: Observation[]; start: (ids: string[]) => void; blocked: boolean }) {
  const {
    subject: [subject, setSubject],
    testId: [testId, setTestId],
  } = useFilters('progress-retry');
  const [mode, setMode] = useRemembered<'missed' | 'incorrect' | 'unanswered' | 'marked'>('progress-retry-list', 'missed', known(MODES)),
    [limit, setLimit] = useRemembered<string>('progress-retry-size', '10', known(SIZES));
  const topics = topicsFor(subject),
    [storedTopic, setTopic] = useRemembered<string>('progress-retry-topic', 'all', known(ALL_TOPICS)),
    topic = topics.some(([id]) => id === storedTopic) ? storedTopic : 'all';
  const filtered = rows.filter(
    r =>
      (subject === 'all' || r.subject === subject) &&
      (testId === 'all' || r.testId === testId) &&
      (topic === 'all' || library.tags[r.questionId]?.topic === topic),
  );
  const candidates = retryCandidates(filtered, mode);
  return (
    <section className="insight-card">
      <h2>Give the Difficult Ones Another Try</h2>
      <p>
        Each distinct question appears once, using its latest completed result within these filters. A correct retry clears it from the
        missed list. Its original section position keeps the matching explanation.
      </p>
      <FilterSheet
        summary={[
          changed([SUBJECTS, subject, 'all'], [TESTS, testId, 'all'], [topics, topic, 'all']),
          labelOf(MODES, mode),
          labelOf(SIZES, limit),
        ]
          .filter(x => x !== 'None')
          .join(' · ')}
      >
        <Filters {...{ subject, setSubject, testId, setTestId }} />
        <Toggle label="Topic" value={topic} onChange={setTopic} options={topics} />
        <Toggle label="Question List" value={mode} onChange={setMode} options={MODES} />
        <Toggle label="Session Size" value={limit} onChange={setLimit} options={SIZES} />
      </FilterSheet>
      <div className="start-row">
        <span>
          <b>{candidates.length} questions available</b>
          <br />
          <small>Untimed · Answers after submission</small>
        </span>
        <button
          className="primary"
          disabled={blocked || !candidates.length}
          onClick={() => start(candidates.slice(0, Number(limit)).map(r => r.positionId))}
        >
          Start Focused Retry
        </button>
      </div>
    </section>
  );
}

function BackupPanel({ refresh }: { refresh: () => Promise<void> }) {
  const [preview, setPreview] = useState<Backup | null>(null),
    [plan, setPlan] = useState<ReturnType<typeof importPlan>>([]),
    [fileName, setFileName] = useState('');
  const [message, setMessage] = useState(''),
    [at, setAt] = useState<'export' | 'restore' | 'clear'>('export'),
    [good, setGood] = useState(true),
    [busy, setBusy] = useState(false),
    activity = useActivity();
  const [resetBackup, setResetBackup] = useState<Backup | null>(null),
    [resetText, setResetText] = useState('');
  const blocked = busy || activity.pending || activity.error;
  const [lastBackup, setLastBackup] = useRemembered<string>('last-backup', '', v => !Number.isNaN(Date.parse(v)));
  const say = (where: typeof at, text: string, ok = true) => {
    setAt(where);
    setGood(ok);
    setMessage(text);
  };
  const note = (where: typeof at) =>
    message &&
    at === where && (
      <p role="status" className={`backup-note ${good ? '' : 'bad'}`}>
        {message}
      </p>
    );
  async function exportFile() {
    setBusy(true);
    setMessage('');
    try {
      const backup = await makeBackup(library),
        url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `prep-room-backup-${new Date().toISOString().replaceAll(':', '-')}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setResetBackup(backup);
      setResetText('');
      setLastBackup(backup.exportedAt);
      say(
        'export',
        `Backup prepared: ${backup.attempts.length} practice, ${backup.exams.length} timed, ${backup.drills.length} retry sessions, ${backup.essays.length} essays, ${backup.ielts.length} IELTS sessions${backup.study.length ? `, card progress for ${sheets(backup.study.length)}` : ''}. Check your browser downloads.`,
      );
    } catch (e) {
      say('export', (e as Error).message, false);
    } finally {
      setBusy(false);
    }
  }
  async function resetSessions() {
    if (blocked || activity.timed || !resetBackup || resetText !== 'CLEAR') return;
    setBusy(true);
    setMessage('');
    try {
      await clearSessions(resetBackup, library);
      window.location.hash = '#sessions';
      window.location.reload();
    } catch (e) {
      say('clear', (e as Error).message, false);
      setBusy(false);
    }
  }
  async function select(file?: File) {
    setPreview(null);
    setPlan([]);
    setMessage('');
    setFileName(file?.name ?? '');
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > MAX_BACKUP_BYTES) throw Error('Backup exceeds the 20 MB limit.');
      const b = parseBackup(await file.text(), library);
      setPlan(importPlan(b, await snapshot(), library));
      setPreview(b);
    } catch (e) {
      say('restore', (e as Error).message, false);
    } finally {
      setBusy(false);
    }
  }
  async function restore() {
    if (!preview || blocked || activity.timed) return;
    setBusy(true);
    try {
      const counts = await importBackup(preview, library);
      say(
        'restore',
        `Import complete: ${counts.attempts} practice, ${counts.exams} timed, ${counts.drills} retry sessions, ${counts.essays} essays, ${counts.ielts} IELTS sessions added.${counts.study ? ` Card progress for ${sheets(counts.study)} added.` : ''} Existing records were kept.`,
      );
      setPreview(null);
      setPlan([]);
      window.dispatchEvent(new Event('gre-imported'));
      await refresh();
    } catch (e) {
      say('restore', (e as Error).message, false);
    } finally {
      setBusy(false);
    }
  }
  const canClear = !(blocked || activity.timed || !resetBackup);
  const { paired } = useSync();
  return (
    <div className="backup-page">
      <SyncCard />
      <section className="backup-card pair" aria-labelledby="backup-save">
        <h2 id="backup-save">Back Up</h2>
        <p>
          Save your answers, essays, marks, timers and retry sessions to a file on this device. The question library and videos are not
          included.
        </p>
        <p className="hint last-backup">{lastBackupLine(lastBackup)}</p>
        <div className="backup-actions">
          <button className="primary" disabled={blocked} onClick={() => void exportFile()}>
            Export Progress Backup
          </button>
        </div>
        {note('export')}
      </section>
      <section className="backup-card pair" aria-labelledby="backup-restore">
        <h2 id="backup-restore">Restore</h2>
        <p>
          Add the records from a backup file. Records you already have are kept, even when the backup is newer. Use a browser running the
          same library.
        </p>
        <label className="file-pick">
          <input
            aria-label="Choose backup file"
            type="file"
            accept=".json,application/json"
            disabled={blocked || activity.timed}
            onChange={e => {
              void select(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <span className="file-button">Choose Backup File</span>
          <span className="file-name">{fileName || 'No file chosen'}</span>
        </label>
        {activity.timed && (
          <p className="hint">Finish the running timed stage before importing. Export remains available once saving completes.</p>
        )}
        {(activity.pending || activity.error) && <p className="hint">Wait for all sessions to save, or resolve the save warning first.</p>}
        {busy && <p role="status">Working with your backup…</p>}
        {note('restore')}
        {preview && (
          <div className="backup-preview">
            <h3>Import Preview</h3>
            <p>
              Exported {new Date(preview.exportedAt).toLocaleString()}. Conflicting IDs keep the existing local record, even when the backup
              revision is newer.
            </p>
            <table>
              <thead>
                <tr>
                  <th>Record Type</th>
                  <th>Add</th>
                  <th>Keep Local</th>
                  <th>Other Library</th>
                </tr>
              </thead>
              <tbody>
                {plan.map(p => (
                  <tr key={p.family}>
                    <th>{RECORD_NAMES[p.family]}</th>
                    <td>{p.add}</td>
                    <td>{p.conflicts}</td>
                    <td>{p.mismatches}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">
              Other-library records stay preserved and exportable, but cannot run or contribute to this library’s statistics. Expired timed
              stages are reconciled against their original deadlines on restore.
            </p>
            <div className="backup-actions">
              <button className="primary" disabled={blocked || activity.timed} onClick={() => void restore()}>
                Import Without Replacing Local Records
              </button>
              <button
                onClick={() => {
                  setPreview(null);
                  setPlan([]);
                  setFileName('');
                }}
              >
                Cancel Import
              </button>
            </div>
          </div>
        )}
      </section>
      <section className="backup-card danger-zone" aria-labelledby="backup-fresh">
        <h2 id="backup-fresh">Start Fresh</h2>
        <p>
          Remove every saved session, answer, essay, mark and progress record from this site. Your question library and videos stay
          available, and you can restore the exported file through Restore.
        </p>
        <ol className="steps">
          <li className={resetBackup ? 'done' : ''}>
            <span>Export a backup first, and check that it downloaded.</span>
            <b>{resetBackup ? 'Done' : 'Needed'}</b>
          </li>
          <li>
            <span>Close other Prep Room tabs and finish any running timer.</span>
          </li>
          {paired && (
            <li>
              <span>Sync is on, so the copy in your Mac&rsquo;s file is cleared too. Restoring your backup brings the sessions back.</span>
            </li>
          )}
          <li>
            <label>
              <span>Type CLEAR to confirm</span>
              <input
                aria-label="Confirm Clearing All Sessions"
                value={resetText}
                disabled={!canClear}
                onChange={e => setResetText(e.target.value)}
                autoComplete="off"
              />
            </label>
          </li>
        </ol>
        <button className="danger" disabled={!canClear || resetText !== 'CLEAR'} onClick={() => void resetSessions()}>
          Clear All Sessions
        </button>
        {note('clear')}
      </section>
    </div>
  );
}
