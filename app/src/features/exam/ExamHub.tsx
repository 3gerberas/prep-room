import { setActivity } from '../../storage/activity';
import { useEffect, useRef, useState } from 'react';
import { library } from '../../content/library';
import { SaveBadge } from '../../components/SaveBadge';
import { compatibleExam, createExam, examAction, expireExam, type Exam, type ExamAction } from '../../engine/exam';
import { ExamSaveQueue, readExams, writeExam } from '../../storage/exams';
import { adopt } from '../../storage/recovery';
import { pushRoute } from '../../routing';
import type { SaveState } from '../../storage/attempts';
import { ExamRunner } from './ExamRunner';
import type { ExamStart } from './ExamSetup';
import { saveFailureText } from '../../storage/saveFailure';

/**
 * GRE full tests and timed sections: saving, the running clocks and the runner. A test is begun on the GRE page's Tests board, which confirms it and
 * hands its setup here (`start`); the runner opens at once (#exam=<id>), and leaving it goes back to the GRE page (`home`). Saved tests are in My Sessions.
 */
export function ExamHub({
  visible,
  show,
  onFocus,
  start,
  onStarted,
  home,
}: {
  visible: boolean;
  show: () => void;
  onFocus: (on: boolean) => void;
  start: ExamStart | null;
  onStarted: () => void;
  home: () => void;
}) {
  const [rows, setRows] = useState<Exam[]>([]),
    rowsRef = useRef<Exam[]>([]);
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(location.hash.slice(1)).get('exam'));
  const [ready, setReady] = useState(false),
    [error, setError] = useState('');
  const [save, setSave] = useState<SaveState>({ status: 'saved' }),
    [now, setNow] = useState(Date.now());
  const queue = useRef<ExamSaveQueue | null>(null);
  if (!queue.current) queue.current = new ExamSaveQueue(writeExam, setSave);
  function update(next: Exam[]) {
    const sorted = [...next].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    rowsRef.current = sorted;
    setRows(sorted);
  }
  function store(exam: Exam) {
    update([exam, ...rowsRef.current.filter(e => e.id !== exam.id)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    queue.current!.enqueue(exam);
  }
  async function load() {
    try {
      const loaded = await readExams();
      adopt('exams', loaded);
      update(
        loaded.map(e => {
          const reconciled = compatibleExam(e, library) ? expireExam(e, library) : e;
          if (reconciled !== e) queue.current!.enqueue(reconciled);
          return reconciled;
        }),
      );
      setReady(true);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
    const tick = () => {
      const time = Date.now();
      setNow(time);
      let changed = false;
      const next = rowsRef.current.map(e => {
        if (!compatibleExam(e, library)) return e;
        const next = expireExam(e, library, time);
        if (next !== e) {
          changed = true;
          queue.current!.enqueue(next);
        }
        return next;
      });
      if (changed) update(next);
    };
    const timer = window.setInterval(tick, 500);
    const unload = (e: BeforeUnloadEvent) => {
      if (queue.current?.pending) e.preventDefault();
    };
    const hash = () => setSelected(new URLSearchParams(location.hash.slice(1)).get('exam'));
    window.addEventListener('beforeunload', unload);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('hashchange', hash);
    window.addEventListener('popstate', hash);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('hashchange', hash);
      window.removeEventListener('popstate', hash);
    };
  }, []);
  function open(id: string) {
    setSelected(id);
    show();
    pushRoute(`#exam=${id}`);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    // a test confirmed on the Tests board: created, saved and opened at once
    if (!start || !ready) return;
    const exam = createExam(library, start.config);
    store(exam);
    open(exam.id);
    onStarted();
  }, [start?.id, ready]);
  function dispatch(id: string, action: ExamAction) {
    const current = rowsRef.current.find(e => e.id === id);
    if (!current || !compatibleExam(current, library)) return;
    const next = examAction(current, action, library);
    if (next !== current) store(next);
  }
  useEffect(() => {
    const imported = () => {
      if (!queue.current?.pending) void load();
    };
    window.addEventListener('gre-imported', imported);
    return () => window.removeEventListener('gre-imported', imported);
  }, []);
  useEffect(() => {
    setActivity('exams', {
      pending: save.status === 'saving',
      error: save.status === 'error',
      active: rows.some(e => e.status === 'in_progress' && compatibleExam(e, library)),
      timed: rows.some(
        e => e.status === 'in_progress' && !e.untimed && e.stages[e.currentStage].status === 'active' && compatibleExam(e, library),
      ),
    });
  }, [rows, save]);
  const exam = rows.find(e => e.id === selected);
  const active = exam && compatibleExam(exam, library) ? exam : undefined;
  const unsaved = save.status !== 'saved';
  const badge = (
    <SaveBadge
      status={ready ? save.status : 'saving'}
      labels={{
        saved: 'Full tests saved on this device',
        saving: ready ? 'Saving your test…' : 'Loading your tests…',
        error: 'Test not saved',
      }}
    />
  );
  return (
    <div hidden={!visible} className="exam-hub">
      {error && (
        <div className="error" role="alert">
          <strong>Your saved tests are unavailable.</strong>
          <p>{error}</p>
          <button onClick={() => void load()}>Retry Loading Tests</button>
        </div>
      )}
      {save.status === 'error' && (
        <div className="error" role="alert">
          <strong>Your latest changes to a test have not been saved.</strong>
          <p>{saveFailureText(save.message, 'Keep this tab open. A running clock continues.')}</p>
          <button onClick={() => queue.current!.retry()}>Retry Save</button>
        </div>
      )}
      {ready && active && (
        <ExamRunner
          key={`${active.id}:${active.currentStage}:${active.status}`}
          exam={active}
          now={now}
          home={home}
          dispatch={action => dispatch(active.id, action)}
          blocked={unsaved}
          status={badge}
          onFocus={onFocus}
        />
      )}
      {ready && !active && (
        <div className="empty" role="status">
          <p>This test is not on this device, or it belongs to an earlier library version. Saved records are kept as they are.</p>
          <button onClick={home}>Back to GRE</button>
        </div>
      )}
    </div>
  );
}
