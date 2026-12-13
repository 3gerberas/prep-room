import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { library } from '../../content/library';
import { EssaySamples } from '../../components/EssaySamples';
import { FocusBar } from '../../components/FocusBar';
import { Rich } from '../../components/Question';
import { SaveBadge } from '../../components/SaveBadge';
import {
  essayTitle,
  essayWords,
  isExpired,
  isTimed,
  remainingSeconds,
  transitionEssay,
  type Essay,
  type EssayAction,
} from '../../engine/essays';
import { formatTime } from '../../engine/exam';
import type { SaveState } from '../../storage/attempts';
import { EssayQueue, readEssays } from '../../storage/essays';
import { adopt } from '../../storage/recovery';
import { setUnsavedEssay } from '../../storage/activity';
import { TimerClock } from '../../components/TimerClock';
import { saveFailureText } from '../../storage/saveFailure';

function PromptText({ essay }: { essay: Essay }) {
  const built = essay.promptId ? library.writingPrompts[essay.promptId] : undefined;
  return built ? (
    <Rich content={built.content} />
  ) : (
    <>
      {essay.promptText.split(/\n{2,}/).map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </>
  );
}

/** Writing one essay: the prompt on one side, the text box on the other. Everything is saved on this device as you type. */
export function WritingDesk({ id, home }: { id: string; home: () => void }) {
  const [essay, setEssay] = useState<Essay | null>(null),
    [missing, setMissing] = useState(false),
    [error, setError] = useState('');
  const [save, setSave] = useState<SaveState>({ status: 'saved' }),
    [now, setNow] = useState(Date.now()),
    [stuck, setStuck] = useState(false);
  const latest = useRef<Essay | null>(null),
    queue = useRef<EssayQueue | null>(null),
    dialog = useRef<HTMLDialogElement>(null);
  if (!queue.current) queue.current = new EssayQueue(setSave);

  const apply = (action: EssayAction) => {
    const current = latest.current;
    if (!current) return;
    const next = transitionEssay(current, action);
    if (next === current) return;
    latest.current = next;
    setEssay(next);
    queue.current!.enqueue(next);
  };

  useEffect(() => {
    readEssays()
      .then(rows => {
        const found = rows.find(r => r.id === id);
        if (!found) {
          setMissing(true);
          return;
        }
        adopt('essays', [found]);
        latest.current = found;
        setEssay(found);
        if (isExpired(found)) apply({ type: 'expire' });
      })
      .catch(e => setError((e as Error).message));
  }, [id]);

  const timed = !!essay && isTimed(essay) && essay.status === 'writing';
  useEffect(() => {
    if (!timed) return;
    const tick = setInterval(() => {
      setNow(Date.now());
      if (latest.current && isExpired(latest.current)) apply({ type: 'expire' });
    }, 1000);
    return () => clearInterval(tick);
  }, [timed]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (queue.current?.pending) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  /** Until the latest text is saved (still saving, or the save failed), browser Back is held too (see main.tsx), and the page says so. */
  useLayoutEffect(() => {
    // with the screen, as in IeltsReading: Back never asks while the badge already says saved
    setUnsavedEssay(save.status !== 'saved' ? id : null);
    return () => setUnsavedEssay(null);
  }, [save.status, id]);
  useEffect(() => {
    const blocked = () => setStuck(true);
    window.addEventListener('gre-leave-blocked', blocked);
    return () => window.removeEventListener('gre-leave-blocked', blocked);
  }, []);

  /** Finishing locks the essay, so a Finish Writing question still open (for example when the clock ran out) has no meaning any more. */
  const locked = essay?.status === 'finished';
  useEffect(() => {
    if (locked) dialog.current?.close();
  }, [locked]);

  /** Leave only once the last edit is saved. If it cannot be saved, stay: the draft is still here and can be retried. */
  async function leave() {
    for (let waited = 0; queue.current?.pending && save.status !== 'error' && waited < 3000; waited += 25)
      await new Promise(done => setTimeout(done, 25));
    if (queue.current?.pending) {
      setStuck(true);
      return;
    }
    window.dispatchEvent(new Event('gre-essays'));
    home();
  }

  if (error)
    return (
      <div className="page">
        <div role="alert" className="error">
          <p>{error}</p>
        </div>
        <button className="text-button" onClick={home}>
          ← Writing
        </button>
      </div>
    );
  if (missing)
    return (
      <div className="page">
        <h1>Essay Not Found</h1>
        <p>This essay is no longer saved on this device.</p>
        <button className="text-button" onClick={home}>
          ← Writing
        </button>
      </div>
    );
  if (!essay)
    return (
      <div className="page">
        <p>Loading your essay…</p>
      </div>
    );

  const finished = essay.status === 'finished',
    left = remainingSeconds(essay, now);
  const finishedHint =
    save.status === 'saved'
      ? ''
      : save.status === 'saving'
        ? 'Finished and locked. Saving to this device…'
        : 'Finished and locked, but the latest text is not saved yet. Use Retry Save above.';
  return (
    <div className="focus">
      <FocusBar
        exitText="← Writing"
        exitLabel="Back to Writing"
        onExit={() => void leave()}
        title={essayTitle(essay)}
        badge={finished ? 'Finished' : timed ? 'Timed Essay' : 'Untimed Essay'}
      >
        {timed && left !== null && <TimerClock left={left} text={formatTime(left)} />}
        <SaveBadge status={save.status} />
        {!finished && (
          <button className="primary" onClick={() => dialog.current?.showModal()}>
            Submit
          </button>
        )}
      </FocusBar>
      {(save.status === 'error' || (stuck && save.status !== 'saved')) && (
        <div role="alert" className="error">
          <strong>Your latest changes have not been saved.</strong>
          <p>
            {save.message
              ? saveFailureText(save.message, 'Keep this tab open and retry, or copy your essay first.')
              : 'Saving is taking longer than expected. Keep this tab open and retry, or copy your essay first.'}
          </p>
          <button onClick={() => queue.current!.retry()}>Retry Save</button>
          <button
            onClick={() => {
              setUnsavedEssay(null);
              home();
            }}
          >
            Leave Without Saving
          </button>
        </div>
      )}
      <div className="desk">
        <div className="desk-main split">
          <aside className="desk-passage" aria-label="Writing prompt" tabIndex={0}>
            <h2>{essay.task === 'argument' ? 'Analyze an Argument' : 'Analyze an Issue'}</h2>
            <PromptText essay={essay} />
          </aside>
          <div className="desk-question essay">
            <div className="desk-head">
              <label htmlFor="essay" className="desk-count">
                Your Essay
              </label>
              <span className="muted">{essayWords(essay).toLocaleString('en-US')} words</span>
            </div>
            <textarea
              id="essay"
              aria-label="Your Essay"
              value={essay.text}
              readOnly={finished}
              spellCheck={false}
              onChange={e => apply({ type: 'write', text: e.target.value })}
              placeholder="Develop your position and support it with reasons and examples…"
            />
            {finished && finishedHint && <p className="hint">{finishedHint}</p>}
            {finished && <EssaySamples key={essay.id} promptId={essay.promptId ?? undefined} />}
          </div>
        </div>
      </div>
      <dialog ref={dialog} aria-label="Finish Writing">
        <h2>Finish Writing?</h2>
        <p>Your essay has {essayWords(essay).toLocaleString('en-US')} words.</p>
        <p>
          The essay will lock.
          {essay.promptId && library.writingSamples[essay.promptId] ? ' The book’s sample essays will appear under it.' : ''}
          {timed && ' The clock continues while this dialog is open.'}
        </p>
        <div className="dialog-actions">
          <button onClick={() => dialog.current?.close()}>Keep Working</button>
          <button
            className="primary"
            onClick={() => {
              dialog.current?.close();
              apply({ type: 'finish' });
            }}
          >
            Confirm Finish
          </button>
        </div>
      </dialog>
    </div>
  );
}
