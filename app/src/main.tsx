import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { library } from './content/library';
import type { Attempt } from './content/types';
import { createAttempt, transition } from './engine/attempts';
import { isCurrent, versionOfSection } from './engine/versions';
import { readAttempts, SaveQueue, writeAttempt, type SaveState } from './storage/attempts';
import { adopt } from './storage/recovery';
import { Icon } from './components/Icon';
import { useUpdateAvailable } from './offline/useUpdateAvailable';
import { wantUpdate } from './offline/updateIntent';
import type { SessionRow } from './engine/sessions';
import { PracticeLibrary } from './features/library/PracticeLibrary';
import { ExamHub } from './features/exam/ExamHub';
import { WritingDesk } from './features/writing/WritingDesk';
import type { ExamStart } from './features/exam/ExamSetup';
import { remember, useRemembered } from './storage/remembered';
import { Practice } from './features/practice/Practice';
import { ProgressHub } from './features/progress/ProgressHub';
import { SessionsPage } from './features/sessions/SessionsPage';
import { IeltsHub } from './features/ielts/IeltsHub';
import { BandDescriptors } from './features/ielts/BandDescriptors';
import { Study } from './features/study/Study';
import { getUnsavedEssay, getUnsavedIelts, setActivity } from './storage/activity';
import { arrived, pushRoute, stepsBack } from './routing';
import { startAutoSync } from './storage/sync';
import './styles.css';
import { saveFailureText } from './storage/saveFailure';

type View = 'library' | 'sessions' | 'exams' | 'progress' | 'settings' | 'ielts' | 'bands' | 'study';
const HOME_TITLE = document.title,
  PAGE_TITLES: Partial<Record<View, string>> = {
    sessions: 'My Sessions',
    progress: 'Progress',
    settings: 'Settings',
    ielts: 'IELTS',
    bands: 'Band Descriptors',
    study: 'Study',
  };
if (location.hash === '#exams') {
  remember('board-mode', 'full');
  history.replaceState(null, '', location.pathname);
} // the old Full Tests page: its tests begin on the GRE page's board now
const viewFromHash = (): View => {
  const h = location.hash;
  return h.startsWith('#exam=')
    ? 'exams'
    : h.startsWith('#progress') || h.startsWith('#retry')
      ? 'progress'
      : h.startsWith('#settings')
        ? 'settings'
        : h.startsWith('#sessions')
          ? 'sessions'
          : h === '#ielts-bands'
            ? 'bands'
            : h === '#ielts-study'
              ? 'study'
              : h.startsWith('#ielts')
                ? 'ielts'
                : 'library';
};
const attemptFromHash = () => new URLSearchParams(location.hash.slice(1)).get('attempt');
const essayFromHash = () => new URLSearchParams(location.hash.slice(1)).get('essay');

function App() {
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [selected, setSelected] = useState<string | null>(null),
    [essayId, setEssayId] = useState<string | null>(essayFromHash());
  const [view, setView] = useState<View>(viewFromHash);
  const [ready, setReady] = useState(false),
    [loadError, setLoadError] = useState('');
  const [hubFocus, setHubFocus] = useState(false),
    [examStart, setExamStart] = useState<ExamStart | null>(null),
    updateReady = useUpdateAvailable();
  const [save, setSave] = useState<SaveState>({ status: 'saved' });
  const queue = useRef<SaveQueue | null>(null);
  if (!queue.current) queue.current = new SaveQueue(writeAttempt, setSave);
  const compatible = (a: Attempt) => isCurrent(library, a, a.sectionId);
  const load = async () => {
    try {
      const rows = await readAttempts();
      adopt('attempts', rows);
      setAttempts(rows);
      setLoadError('');
      setReady(true);
      const id = attemptFromHash();
      if (id && rows.some(a => a.id === id && compatible(a))) setSelected(id);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Saved sessions could not be loaded.');
    }
  };
  useEffect(() => {
    void load();
    const unload = (e: BeforeUnloadEvent) => {
      if (queue.current?.pending) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, []);
  useEffect(() => {
    let restoring = false;
    const change = () => {
      const unsaved = getUnsavedEssay() || getUnsavedIelts();
      if (unsaved) {
        const steps = stepsBack();
        if (!steps) restoring = false;
        else if (!restoring) {
          restoring = true;
          history.go(steps);
          window.dispatchEvent(new Event('gre-leave-blocked'));
        }
        return;
      }
      restoring = false;
      arrived();
      setView(viewFromHash());
      setEssayId(essayFromHash());
      const id = attemptFromHash();
      setSelected(attempts.some(a => a.id === id && compatible(a)) ? id : null);
    };
    window.addEventListener('hashchange', change);
    window.addEventListener('popstate', change);
    return () => {
      window.removeEventListener('hashchange', change);
      window.removeEventListener('popstate', change);
    };
  }, [attempts]);
  const open = (id: string | null) => {
    setView('library');
    setSelected(id);
    pushRoute(id ? `#attempt=${id}` : location.pathname);
    window.scrollTo(0, 0);
  };
  const goTo = (hash: string) => {
    pushRoute(hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  };
  const store = (a: Attempt) => {
    const positions = library.sections[a.sectionId].positions;
    const saved = { ...a, currentPositionId: positions[a.currentIndex]?.id || positions[0].id };
    setAttempts(rows => [saved, ...rows.filter(row => row.id !== a.id)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    queue.current!.enqueue(saved);
  };
  useEffect(() => startAutoSync(library), []);
  useEffect(() => {
    const imported = () => {
      if (!queue.current?.pending) void load();
    };
    window.addEventListener('gre-imported', imported);
    return () => window.removeEventListener('gre-imported', imported);
  }, []);
  useEffect(() => {
    setActivity('practice', {
      pending: save.status === 'saving',
      error: save.status === 'error',
      timed: false,
      active: attempts.some(a => a.status === 'in_progress' && isCurrent(library, a, a.sectionId)),
    });
  }, [save, attempts]);
  useEffect(() => {
    document.title = PAGE_TITLES[view] ? `${PAGE_TITLES[view]} · Prep Room` : HOME_TITLE;
  }, [view]); // each page names itself in the tab; the GRE page keeps the app's own title
  const active = attempts.find(a => a.id === selected);
  const startSection = (id: string) => {
    const a = createAttempt(id, versionOfSection(library, id)!);
    store(a);
    open(a.id);
  };
  const onLibrary = !active && view === 'library';
  const practiceFocus = !!active && view === 'library';
  const essayFocus = !!essayId && view === 'library';
  const focus =
    practiceFocus || essayFocus || (hubFocus && (view === 'exams' || view === 'progress' || view === 'ielts' || view === 'study'));
  // The sidebar folds to a strip of icons (the user, 2026-12-05); the names then show as tooltips. A computer only: a narrow window has the tab bar.
  const [folded, setFoldedNow] = useRemembered<'0' | '1'>('sidebar-folded', '0', v => v === '0' || v === '1');
  const [sliding, setSliding] = useState(false); // the sidebar slides only when folded or opened, never as a full-screen page comes or goes
  const setFolded = (v: '0' | '1') => {
    setSliding(true);
    setFoldedNow(v);
    window.setTimeout(() => setSliding(false), 250);
  };
  const nav = (label: string, short: string, icon: React.ComponentProps<typeof Icon>['name'], on: boolean, click: () => void) => (
    <button
      aria-label={label}
      title={folded === '1' ? label : undefined}
      aria-current={on ? 'page' : undefined}
      className={`nav-item ${on ? 'nav-active' : ''}`}
      onClick={click}
    >
      <Icon name={icon} />
      <span className="nav-full">{label}</span>
      <span className="nav-short" aria-hidden="true">
        {short}
      </span>
    </button>
  );
  const openSession = (row: SessionRow) =>
    row.kind === 'practice'
      ? open(row.id)
      : goTo(
          row.kind === 'retry' || row.kind === 'practice_set'
            ? `#retry=${row.id}`
            : row.kind === 'essay'
              ? `#essay=${row.id}`
              : row.kind === 'ielts'
                ? `#ielts=${row.id}`
                : `#exam=${row.id}`,
        );
  return (
    <div className={`app ${focus ? 'is-focus' : ''} ${folded === '1' ? 'nav-folded' : ''}${sliding ? ' sliding' : ''}`}>
      {!focus && (
        <aside className="sidebar">
          <div className="brand-row">
            {folded === '1' ? (
              // Folded, the logo itself opens the sidebar (the user, 2026-12-05): no separate button.
              <button
                className="brand brand-open"
                aria-label="Open Sidebar"
                title="Open Sidebar"
                aria-expanded={false}
                onClick={() => setFolded('0')}
              >
                <img className="brand-mark" src="/icon.svg" alt="" />
                <span className="brand-name" aria-hidden="true">
                  Prep Room
                </span>
              </button>
            ) : (
              <>
                <a
                  className="brand"
                  href="#"
                  aria-label="Prep Room"
                  onClick={e => {
                    e.preventDefault();
                    open(null);
                  }}
                >
                  <img className="brand-mark" src="/icon.svg" alt="" />
                  <span className="brand-name">Prep Room</span>
                </a>
                <button className="fold" aria-label="Close Sidebar" title="Close Sidebar" aria-expanded onClick={() => setFolded('1')}>
                  <Icon name="panel" />
                </button>
              </>
            )}
          </div>
          <nav className="nav" aria-label="Main">
            {nav('GRE', 'GRE', 'gre', onLibrary || view === 'exams', () => open(null))}
            {nav('IELTS', 'IELTS', 'ielts', view === 'ielts' || view === 'bands' || view === 'study', () => goTo('#ielts'))}
            <hr className="nav-rule" />
            {nav('My Sessions', 'Sessions', 'sessions', view === 'sessions', () => goTo('#sessions'))}
            {nav('Progress', 'Progress', 'progress', view === 'progress', () => goTo('#progress'))}
            {nav('Settings', 'Settings', 'settings', view === 'settings', () => goTo('#settings'))}
          </nav>
          {updateReady && (
            <button
              className="update-app"
              title={folded === '1' ? 'Update App' : undefined}
              onClick={() => {
                wantUpdate();
                window.dispatchEvent(new Event('gre-open-updates'));
                goTo('#settings');
                window.dispatchEvent(new Event('gre-update-requested'));
              }}
            >
              <span className="update-disc">
                <Icon name="update" />
              </span>
              <span className="update-text">
                <strong>Update App</strong>
                <small>A new version is ready</small>
              </span>
            </button>
          )}
        </aside>
      )}
      <div className="main-shell">
        <div className="notices">
          {loadError && (
            <div role="alert" className="error">
              <h3>Saved Sessions Are Unavailable</h3>
              <p>{loadError}</p>
              <button onClick={() => void load()}>Retry Loading</button>
            </div>
          )}
          {save.status === 'error' && (
            <div role="alert" className="error">
              <strong>Your latest changes have not been saved.</strong>
              <p>{saveFailureText(save.message)}</p>
              <button onClick={() => queue.current!.retry()}>Retry Save</button>
            </div>
          )}
        </div>
        {practiceFocus && (
          <Practice
            key={active!.id}
            attempt={active!}
            home={() => open(null)}
            save={save.status}
            startSection={startSection}
            dispatch={action => store(transition(active!, action))}
          />
        )}
        {essayFocus && (
          <WritingDesk
            key={essayId}
            id={essayId!}
            home={() => {
              setEssayId(null);
              pushRoute(location.pathname);
              window.scrollTo(0, 0);
            }}
          />
        )}
        <main hidden={practiceFocus || essayFocus} className={focus && !practiceFocus ? 'main-bare' : ''}>
          {!ready && !loadError && <p>Loading your practice library…</p>}
          {ready && (
            <ExamHub
              visible={view === 'exams'}
              show={() => setView('exams')}
              onFocus={setHubFocus}
              start={examStart}
              onStarted={() => setExamStart(null)}
              home={() => open(null)}
            />
          )}
          {ready && (
            <ProgressHub
              visible={view === 'progress' || view === 'settings'}
              page={view === 'settings' ? 'settings' : 'progress'}
              onFocus={setHubFocus}
              toLibrary={() => open(null)}
              openIelts={id => goTo(`#ielts=${id}`)}
              openIeltsTests={() => goTo('#ielts')}
            />
          )}
          {ready && view === 'ielts' && (
            <IeltsHub
              onFocus={setHubFocus}
              onSeeAll={() => goTo('#sessions')}
              onBands={() => {
                goTo('#ielts-bands');
                window.scrollTo(0, 0);
              }}
              onStudy={() => {
                goTo('#ielts-study');
                window.scrollTo(0, 0);
              }}
            />
          )}
          {ready && view === 'bands' && (
            <BandDescriptors
              back={() => {
                goTo('#ielts');
                window.scrollTo(0, 0);
              }}
            />
          )}
          {ready && view === 'study' && (
            <Study
              onFocus={setHubFocus}
              back={() => {
                goTo('#ielts');
                window.scrollTo(0, 0);
              }}
            />
          )}
          {ready && view === 'sessions' && (
            <SessionsPage save={save.status} open={openSession} blocked={save.status === 'error'} toLibrary={() => open(null)} />
          )}
          {ready && onLibrary && (
            <PracticeLibrary
              attempts={attempts}
              save={save.status}
              blocked={save.status === 'error'}
              openEssay={id => goTo(`#essay=${id}`)}
              open={open}
              openSet={id => goTo(`#retry=${id}`)}
              seeAll={() => goTo('#sessions')}
              startExam={config => setExamStart({ id: Date.now(), config })}
              openExam={id => goTo(`#exam=${id}`)}
              start={startSection}
            />
          )}
        </main>
      </div>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
