import React, { useEffect, useRef, useState } from 'react';
import { library } from '../../content/library';
import { kindLabel, sessionRows, type SessionKind, type SessionRow } from '../../engine/sessions';
import { deleteSession, restoreSession, snapshot } from '../../storage/backups';
import type { Family as AnyFamily } from '../../storage/recovery';
import { useActivity } from '../../storage/activity';
import { useRemembered } from '../../storage/remembered';
import { SaveBadge } from '../../components/SaveBadge';
import type { SaveState } from '../../storage/attempts';
import { Icon } from '../../components/Icon';
import { StatusBadge } from '../../components/StatusBadge';
const FILTERS = [
  ['all', 'All'],
  ['open', 'In Progress'],
  ['done', 'Completed'],
] as const;
type Family = Exclude<AnyFamily, 'study'>; // study card progress is not a session
const FAMILY: Record<SessionKind, Family> = {
  practice: 'attempts',
  timed_section: 'exams',
  full_test: 'exams',
  retry: 'drills',
  practice_set: 'drills',
  essay: 'essays',
  ielts: 'ielts',
};
const PREVIEW = 5;
type Records = Awaited<ReturnType<typeof snapshot>>;
interface Deleted {
  row: SessionRow;
  family: Family;
  record: Records[Family][number];
}
const plural = (n: number) => `${n} ${n === 1 ? 'session' : 'sessions'}`;
const describe = (r: SessionRow) => `${r.title}, ${kindLabel[r.kind]}, ${r.detail}`;

export function SessionsPage({
  save: appSave,
  open,
  blocked,
  toLibrary,
}: {
  save: SaveState['status'];
  open: (row: SessionRow) => void;
  blocked: boolean;
  toLibrary: () => void;
}) {
  const [records, setRecords] = useState<Records | null>(null),
    [error, setError] = useState('');
  const [filter, setFilter] = useRemembered<'all' | 'open' | 'done'>('sessions-filter', 'all', v => FILTERS.some(([id]) => id === v));
  const [selecting, setSelecting] = useState(false),
    [picked, setPicked] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState(false),
    [deleted, setDeleted] = useState<Deleted[]>([]),
    [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    activity = useActivity();
  const rows = records ? sessionRows(records, library) : null,
    stuck = blocked || busy || activity.pending || activity.error;
  const shown = (rows || []).filter(r => filter === 'all' || (filter === 'done') === r.done);
  const chosen = shown.filter(r => picked.has(r.key)); // only what is on screen counts, so nothing hidden by a filter is deleted
  const load = () =>
    snapshot()
      .then(r => {
        setRecords(r);
        setError('');
      })
      .catch(e => setError((e as Error).message));
  useEffect(() => {
    if (activity.pending) return;
    void load();
  }, [activity.pending]);
  useEffect(() => {
    const imported = () => void load();
    window.addEventListener('gre-imported', imported);
    return () => window.removeEventListener('gre-imported', imported);
  }, []); // a sync or a restore changed the list
  useEffect(() => {
    if (asking) dialog.current?.showModal();
    else dialog.current?.close();
  }, [asking]);
  const changed = async () => {
    window.dispatchEvent(new Event('gre-imported'));
    await load();
  };
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
    setAsking(false);
  };
  const toggle = (key: string) =>
    setPicked(p => {
      const next = new Set(p);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const pickFilter = (f: 'all' | 'open' | 'done') => {
    setFilter(f);
    setPicked(new Set());
  };

  async function removeChosen() {
    const targets = chosen,
      gone: Deleted[] = [];
    setBusy(true);
    setAsking(false);
    try {
      const latest = await snapshot(); // read at the moment of deleting: another tab may have saved since this page loaded, and Undo must bring back that version
      for (const row of targets) {
        const family = FAMILY[row.kind],
          record = latest[family].find(r => r.id === row.id);
        await deleteSession(family, row.id);
        if (record) gone.push({ row, family, record });
      }
      stopSelecting();
    } catch (e) {
      setError(`${gone.length} of ${targets.length} sessions were deleted. ${(e as Error).message}`);
    } finally {
      setDeleted(gone);
      setBusy(false);
      await changed();
    }
  }
  async function undo() {
    setBusy(true);
    try {
      for (const d of deleted) await restoreSession(d.family, d.record);
      setDeleted([]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      await changed();
    }
  }

  return (
    <div className="sessions-page">
      <div className="page-top">
        <h1>My Sessions</h1>
        <SaveBadge status={appSave} />
      </div>
      <p className="lede">Everything you have started, newest first.</p>
      <div className="session-tools">
        <div className="tabs" role="group" aria-label="Show sessions">
          {FILTERS.map(([id, label]) => (
            <button key={id} aria-pressed={filter === id} onClick={() => pickFilter(id)}>
              {label}
            </button>
          ))}
        </div>
        {!selecting && shown.length > 0 && (
          <button
            className="select-toggle icon"
            disabled={stuck}
            onClick={() => setSelecting(true)}
            aria-label="Select Sessions"
            title="Select Sessions"
          >
            <Icon name="select" />
          </button>
        )}
      </div>
      {selecting && (
        <div className="select-bar" role="group" aria-label="Delete sessions">
          <label className="pick-all">
            <input
              type="checkbox"
              checked={chosen.length === shown.length && shown.length > 0}
              onChange={e => setPicked(e.target.checked ? new Set(shown.map(r => r.key)) : new Set())}
            />{' '}
            Select all {shown.length}
          </label>
          <span className="pick-count" aria-live="polite">
            {chosen.length === 0 ? 'Nothing selected' : `${plural(chosen.length)} selected`}
          </span>
          <div className="select-actions">
            <button onClick={stopSelecting}>Cancel</button>
            <button className="danger" disabled={chosen.length === 0 || stuck} onClick={() => setAsking(true)}>
              Delete {chosen.length > 0 ? chosen.length : ''}
            </button>
          </div>
        </div>
      )}
      {error && (
        <div role="alert" className="error">
          <p>{error}</p>
        </div>
      )}
      {deleted.length > 0 && (
        <p role="status" className="undo-note">
          <span>
            Deleted{' '}
            {deleted.length === 1 ? (
              <>
                <strong>{deleted[0].row.title}</strong>, {kindLabel[deleted[0].row.kind]} · {deleted[0].row.detail}
              </>
            ) : (
              plural(deleted.length)
            )}
            .
          </span>{' '}
          <button className="text-button" disabled={busy} onClick={() => void undo()}>
            Undo
          </button>
        </p>
      )}
      {rows === null && !error && <p>Loading your sessions…</p>}
      {rows !== null && shown.length === 0 && (
        <div className="empty">
          <p>
            {rows.length === 0 ? 'No sessions yet. Start a practice section and it will appear here.' : 'No sessions match this filter.'}
          </p>
          {rows.length === 0 && <button onClick={toLibrary}>Go to GRE</button>}
        </div>
      )}
      {shown.length > 0 && (
        <ul className={`sessions ${selecting ? 'is-selecting' : ''}`}>
          {shown.map(r => (
            <li
              className={`session-row ${picked.has(r.key) ? 'is-picked' : ''}`}
              key={r.key}
              onClick={selecting ? () => toggle(r.key) : undefined}
            >
              {selecting && (
                <input
                  type="checkbox"
                  className="pick"
                  checked={picked.has(r.key)}
                  onClick={e => e.stopPropagation()}
                  onChange={() => toggle(r.key)}
                  aria-label={`Select ${describe(r)}`}
                />
              )}
              <div>
                <strong>{r.title}</strong>
                <p>
                  {kindLabel[r.kind]} · {r.detail} · {new Date(r.updatedAt).toLocaleDateString()}
                </p>
                {!r.usable && <small>Saved with a different library version. This session has been preserved.</small>}
              </div>
              <StatusBadge score={r.score} done={r.done} />
              {!selecting && (
                <button
                  disabled={!r.usable || blocked}
                  onClick={() => open(r)}
                  aria-label={`${r.done ? 'Review' : 'Resume'} ${describe(r)}`}
                >
                  {r.done ? 'Review' : 'Resume'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <dialog ref={dialog} aria-label="Delete sessions" onClose={() => setAsking(false)}>
        {asking && (
          <>
            <h2>Delete {chosen.length === 1 ? 'This Session' : `These ${chosen.length} Sessions`}?</h2>
            <ul className="delete-list">
              {chosen.slice(0, PREVIEW).map(r => (
                <li key={r.key}>
                  <div>
                    <strong>{r.title}</strong>
                    <span>
                      {kindLabel[r.kind]} · {r.detail}
                    </span>
                  </div>
                  <StatusBadge score={r.score} done={r.done} />
                </li>
              ))}
              {chosen.length > PREVIEW && <li className="more">and {chosen.length - PREVIEW} more</li>}
            </ul>
            <p>
              Their answers, marks, highlights and results are removed from this device and from your progress totals. You can undo right
              after, but not later. To keep a copy first, export a backup under Settings, Backups.
            </p>
            <div className="dialog-actions">
              <button onClick={() => setAsking(false)}>Keep {chosen.length === 1 ? 'Session' : 'Sessions'}</button>
              <button className="danger" onClick={() => void removeChosen()}>
                Delete {chosen.length} {chosen.length === 1 ? 'Session' : 'Sessions'}
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
