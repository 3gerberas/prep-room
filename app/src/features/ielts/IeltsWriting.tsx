import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { IeltsBook, WritingTask, WritingTest } from '../../content/ielts';
import { Rich } from '../../components/Question';
import { FocusBar } from '../../components/FocusBar';
import { SaveBadge } from '../../components/SaveBadge';
import { MAX_ESSAY_CHARACTERS } from '../../engine/essays';
import { formatTime, wordCount } from '../../engine/exam';
import { changed, secondsLeft, submitted as submitSession, type IeltsSession } from '../../engine/ieltsSessions';
import { setUnsavedIelts } from '../../storage/activity';
import type { SaveState } from '../../storage/attempts';
import { TimerClock } from '../../components/TimerClock';
import { saveFailureText } from '../../storage/saveFailure';

const escape = (text: string) => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** What to paste into Claude: the task first, then the answer, in plain text. */
/** The book's sample answer for a task: a candidate's answer, the band it earned, the examiner's comment, and the example overview when the book gives one. */
function Sample({ task }: { task: WritingTask }) {
  const s = task.sample;
  if (!s) return null;
  return (
    <section className="samples" aria-label="The book’s sample answer">
      <h3>Compare With the Book&rsquo;s Sample Answer</h3>
      <p className="hint">
        A candidate&rsquo;s answer from the book, with the band the examiners gave it and their comment. The app does not score yours.
      </p>
      {s.copy && <p className="hint">Not from Cambridge.</p>}
      <h4>Sample Answer, Band {s.band}</h4>
      {s.answer.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      <h4>Examiner&rsquo;s Comment</h4>
      {s.comment.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {s.overview && (
        <>
          <h4>Example Overview</h4>
          {s.overview.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </>
      )}
    </section>
  );
}

/** One IELTS Writing session: a task (or both) with its prompt and, for Task 1, its picture on the left and a box for the answer on the right,
 * on a clock or without one. Everything typed is a change to the saved session (`update`); nothing is scored. */
export function IeltsWriting({
  book,
  test,
  session,
  saveState,
  update,
  onRetry,
  onExit,
}: {
  book: IeltsBook;
  test: WritingTest;
  session: IeltsSession;
  saveState: SaveState;
  update: (s: IeltsSession) => void;
  onRetry: () => void;
  onExit: () => void;
}) {
  const save = saveState.status,
    whole = session.part === 0,
    submitted = session.status === 'submitted',
    timed = session.deadline !== null;
  const shown = whole ? [1, 2] : [session.part];
  /** Once submitted a session is locked, so the task you are looking at is kept here; before that it is part of the saved session. */
  const [viewing, setViewing] = useState<number | null>(null);
  const current = submitted ? (viewing ?? session.current) : session.current;
  const task = test.tasks.find(t => t.number === current) ?? test.tasks[0];
  const essays = session.essays ?? {},
    text = essays[task.number] ?? '',
    words = wordCount(text);
  const latest = useRef(session);
  latest.current = session;
  const [left, setLeft] = useState(() => secondsLeft(session) ?? 0);
  const finishDialog = useRef<HTMLDialogElement>(null),
    leaveDialog = useRef<HTMLDialogElement>(null);

  /** A change to the session, applied to its newest copy so quick changes in a row all count. */
  const change = (c: Parameters<typeof changed>[1]) => {
    const next = changed(latest.current, c);
    latest.current = next;
    update(next);
  };
  const finish = () => {
    const s = submitSession(latest.current);
    latest.current = s;
    update(s);
  };
  const write = (value: string) =>
    change({ essays: { ...(latest.current.essays ?? {}), [task.number]: value.slice(0, MAX_ESSAY_CHARACTERS) } });
  const go = (n: number) => {
    if (latest.current.status === 'submitted') setViewing(n);
    else if (n !== latest.current.current) change({ current: n });
  };

  useEffect(() => {
    if (!timed || submitted) return;
    // Time left comes from the saved deadline, so a closed page or a background tab keeps true time.
    const tick = () => {
      const s = secondsLeft(latest.current) ?? 0;
      setLeft(s);
      if (!s) finish();
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [timed, submitted]);
  useEffect(() => {
    if (submitted) {
      finishDialog.current?.close();
      leaveDialog.current?.close();
    }
  }, [submitted]);
  // While a change is not saved yet, the browser's Back button is held back and asks first.
  useLayoutEffect(() => {
    setUnsavedIelts(save !== 'saved');
    return () => setUnsavedIelts(false);
  }, [save]); // with the screen, as in IeltsReading
  useEffect(() => {
    const blocked = () => leaveDialog.current?.showModal();
    window.addEventListener('gre-leave-blocked', blocked);
    return () => window.removeEventListener('gre-leave-blocked', blocked);
  }, []);

  const exit = () => (save === 'saved' ? onExit() : leaveDialog.current?.showModal());

  return (
    <div className="focus ielts-reading ielts-writing">
      <FocusBar
        exitText="← Exit"
        exitLabel="Back to IELTS"
        onExit={exit}
        title={`${book.label}, Test ${test.test}`}
        sub={`Writing · ${whole ? 'Both Tasks' : `Task ${session.part}`}`}
        badge={submitted ? 'Finished' : whole ? (timed ? 'Timed Test' : 'Untimed Test') : timed ? 'Timed Practice' : 'Untimed Practice'}
      >
        <SaveBadge status={save} />
        {timed && !submitted && <TimerClock left={left} text={formatTime(left)} />}
        {!submitted && (
          <button className="primary" onClick={() => finishDialog.current?.showModal()}>
            Submit
          </button>
        )}
      </FocusBar>
      {save === 'error' && (
        <div className="error" role="alert">
          <strong>Your latest changes have not been saved.</strong>
          <p>{saveFailureText(saveState.message, 'Keep this tab open and retry. A running clock continues.')}</p>
          <button onClick={onRetry}>Retry Save</button>
        </div>
      )}
      <div className="desk">
        <div className="desk-main split">
          <aside className="desk-passage" tabIndex={0} aria-label="Writing task">
            {whole && (
              <nav className="passage-tabs" aria-label="Tasks">
                {shown.map(n => (
                  <button key={n} aria-current={n === task.number ? 'true' : undefined} onClick={() => go(n)}>
                    Task {n}
                  </button>
                ))}
              </nav>
            )}
            <p className="passage-kicker">Writing Task {task.number}</p>
            <div className="rich writing-prompt">
              <p className="task-time">You should spend about {task.minutes} minutes on this task.</p>
              {task.prompt.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
              <p className="task-words">Write at least {task.minWords} words.</p>
              {task.figure && <Rich content={{ html: `<img src="${escape(task.figure)}" alt="${escape(task.prompt[0])}">`, text: '' }} />}
            </div>
          </aside>
          <div className="desk-question essay">
            <div className="desk-head">
              <label htmlFor="answer" className="desk-count">
                Your Answer, Task {task.number}
              </label>
              <span className={`muted word-count ${words >= task.minWords ? 'met' : ''}`} role="status" aria-label="Word count">
                {words.toLocaleString('en-US')} / {task.minWords} words
              </span>
            </div>
            <textarea
              id="answer"
              aria-label="Your Answer"
              value={text}
              readOnly={submitted}
              maxLength={MAX_ESSAY_CHARACTERS}
              spellCheck={false}
              onChange={e => write(e.target.value)}
              placeholder="Write your answer here…"
            />
            {submitted && <p className="hint">Finished and locked.</p>}
            {submitted && <Sample task={task} />}
          </div>
        </div>
      </div>
      <dialog ref={finishDialog} aria-label="Finish Writing">
        <h2>Finish Writing?</h2>
        {shown.map(n => (
          <p key={n}>
            Task {n}: {wordCount(essays[n] ?? '').toLocaleString('en-US')} words (at least {test.tasks.find(t => t.number === n)!.minWords}
            ).
          </p>
        ))}
        <p>
          Your {whole ? 'answers' : 'answer'} will lock, and the book&rsquo;s sample {whole ? 'answers' : 'answer'} will appear under{' '}
          {whole ? 'them' : 'it'}.{timed && ' The clock continues while this dialog is open.'}
        </p>
        <div className="dialog-actions">
          <button onClick={() => finishDialog.current?.close()}>Keep Working</button>
          <button
            className="primary"
            onClick={() => {
              finishDialog.current?.close();
              finish();
            }}
          >
            Confirm Finish
          </button>
        </div>
      </dialog>
      <dialog ref={leaveDialog} aria-label={`Leave This ${whole ? 'Test' : 'Task'}`}>
        <h2>Leave This {whole ? 'Test' : 'Task'}?</h2>
        <p>Your latest words are not saved yet, so leaving now could lose them.</p>
        <div className="dialog-actions">
          <button onClick={() => leaveDialog.current?.close()}>Keep Working</button>
          <button
            className="primary"
            onClick={() => {
              leaveDialog.current?.close();
              setUnsavedIelts(false);
              onExit();
            }}
          >
            Leave Anyway
          </button>
        </div>
      </dialog>
    </div>
  );
}
