import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { IeltsBook, IeltsPassage, ReadingTest } from '../../content/ielts';
import { questionsOf, scoreTest } from '../../engine/ielts';
import { ReadingResults } from './ReadingResults';
import { setUnsavedIelts } from '../../storage/activity';
import type { SaveState } from '../../storage/attempts';
import { began as beganSession, changed, secondsLeft, submitted as submitSession, type IeltsSession } from '../../engine/ieltsSessions';
import { SaveBadge } from '../../components/SaveBadge';
import { QuestionGroup, kindName, type GroupContext } from './QuestionGroup';
import { FocusBar } from '../../components/FocusBar';
import { MarkButton, QuestionHead, Strip, type StripItem } from '../../components/QuestionDesk';
import { ShortcutScope } from '../../components/shortcutScope';
import { TimerClock } from '../../components/TimerClock';
import { saveFailureText } from '../../storage/saveFailure';
import { useHighlighter } from './useHighlighter';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** A paragraph's words, with its footnote numbers (written `[N]` in the data) raised. */
const withFootnotes = (text: string) =>
  text
    .split(/(\[\d+\])/)
    .filter(Boolean)
    .map((piece, k) =>
      /^\[\d+\]$/.test(piece) ? (
        <sup key={k} className="fn">
          {piece.slice(1, -1)}
        </sup>
      ) : (
        <React.Fragment key={k}>{piece}</React.Fragment>
      ),
    );

/** What the Listening screen controls from outside: the question it goes to (the recording moved on to a new part) and the submission (the check time ran out). */
export interface ListeningApi {
  go: (n: number) => void;
  finish: () => void;
  begin: (seconds: number) => void;
}
/**
 * What turns this screen into the Listening screen: a Listening part is a passage without text, so its left pane is the recording (and, once submitted, the
 * audioscript) instead of the passage; `clock` is the check-time clock for the top bar; and while `endsOnLeave` is true (the recording has begun) leaving the
 * test ends it, because the recording cannot be restarted.
 */
export interface ListeningHooks {
  pane: (part: IeltsPassage, submitted: boolean) => React.ReactNode;
  api: React.MutableRefObject<ListeningApi | null>;
  clock?: React.ReactNode;
  endsOnLeave?: boolean;
}

/** One Reading passage of a Cambridge IELTS test, practised on its own: the passage on the left, its questions on the right as in the book.
 * Everything done here is a change to the saved session (`update`), so the passage resumes as it was left. */
export function IeltsReading({
  book,
  test,
  passage: given,
  session,
  saveState,
  update,
  onRetry,
  onExit,
  listening,
}: {
  book: IeltsBook;
  test: ReadingTest;
  passage: IeltsPassage;
  session: IeltsSession;
  saveState: SaveState;
  update: (s: IeltsSession) => void;
  onRetry: () => void;
  onExit: () => void;
  listening?: ListeningHooks;
}) {
  const listen = !!listening,
    skillName = listen ? 'Listening' : 'Reading',
    noun = listen ? 'Part' : 'Passage';
  const save = saveState.status,
    whole = session.part === 0,
    passages = whole ? test.passages : [given];
  const questions = useMemo(() => passages.flatMap(questionsOf), [test, whole, given]);
  const numbers = questions.map(q => q.number),
    total = numbers.length;
  const responses = session.responses as Record<number, string>,
    marked = new Set(session.marked);
  /** Once submitted a session is locked, so where you are looking is kept here; before that it is part of the saved session. */
  const [viewing, setViewing] = useState<number | null>(null);
  const submitted = session.status === 'submitted',
    current = submitted ? (viewing ?? session.current) : session.current;
  /** The passage on screen: the one that holds the current question (a whole test moves between three). */
  const passage = passages.find(p => p.groups.some(g => current >= g.from && current <= g.to)) ?? passages[0];
  const shownNumbers = questionsOf(passage).map(q => q.number);
  /** Highlights are kept by paragraph (in a whole test each passage has its own hundred) and by question group, numbered from 10000 by its first question. */
  const hl = (p: number) => (whole ? (passage.number - 1) * 100 + p : p),
    groupKey = (from: number) => 10000 + from;
  const timed = session.deadline !== null && !listen;
  const latest = useRef(session);
  latest.current = session;
  const [left, setLeft] = useState(() => secondsLeft(session) ?? 0);
  const submitDialog = useRef<HTMLDialogElement>(null),
    leaveDialog = useRef<HTMLDialogElement>(null),
    resultsDialog = useRef<HTMLDialogElement>(null);
  const result = useMemo(() => scoreTest(test, session.part, responses), [test, session.part, responses]);
  const grades = result.grades;
  const answered = numbers.filter(n => (responses[n] ?? '').trim()).length,
    correct = numbers.filter(n => grades[n] === 'correct').length;
  /** A change to the session, applied to its newest copy so quick changes in a row all count. */
  const change = (c: Parameters<typeof changed>[1]) => {
    const next = changed(latest.current, c);
    latest.current = next;
    update(next);
  };
  /** Submits the newest copy and holds on to the result, so a change made before the next render cannot reopen it. */
  const finish = () => {
    const s = submitSession(latest.current);
    latest.current = s;
    update(s);
  };

  useEffect(() => {
    if (!timed || submitted) return;
    // Time left comes from the saved deadline, so a background tab, or a page closed and opened again, keeps true time.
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
      submitDialog.current?.close();
      leaveDialog.current?.close();
      if (whole) resultsDialog.current?.showModal();
    }
  }, [submitted]); // a finished whole test opens on its results
  // While a change is not saved yet, the browser's Back button is held back (as for an unsaved essay) and asks first.
  const endsRef = useRef(false);
  endsRef.current = !!listening?.endsOnLeave && !submitted;
  // The guard changes with the screen: a passive effect runs after the paint, and Back pressed in between (proven in WebKit, 2026-12-05) asked "not saved yet" under a Saved badge.
  useLayoutEffect(() => {
    setUnsavedIelts(save !== 'saved' || endsRef.current);
    return () => setUnsavedIelts(false);
  }, [save, listening?.endsOnLeave, submitted]); // Back is held while a change is unsaved or a recording is playing
  useEffect(() => {
    const blocked = () => (endsRef.current ? endDialog : leaveDialog).current?.showModal();
    window.addEventListener('gre-leave-blocked', blocked);
    return () => window.removeEventListener('gre-leave-blocked', blocked);
  }, []);
  useEffect(() => {
    // M marks the current question, as on the GRE screens, except while typing an answer
    const key = (e: KeyboardEvent) => {
      if (
        submitted ||
        e.key.toLowerCase() !== 'm' ||
        e.repeat ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as HTMLElement).closest('input, textarea, select, [role="listbox"]') ||
        document.querySelector('dialog[open]')
      )
        return; // not while typing or in an open answer list (a closed drop-down still lets M mark), and a held key is one press
      e.preventDefault();
      toggleMark();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const set = (answers: Record<number, string>) =>
    change({ responses: { ...latest.current.responses, ...answers }, current: Math.min(...Object.keys(answers).map(Number)) });
  const setCurrent = (n: number) => {
    if (latest.current.status === 'submitted') setViewing(n);
    else if (n !== latest.current.current) change({ current: n });
  };
  const toggleMark = () => {
    const m = new Set(latest.current.marked),
      n = latest.current.current;
    if (m.has(n)) m.delete(n);
    else m.add(n);
    change({ marked: [...m].sort((a, b) => a - b) });
  };
  /** Goes to a question, in this passage or (in a whole test) another: it scrolls to it and focuses it once it is on screen. */
  const aimed = useRef<{ n: number; fromKey: boolean; quiet: boolean } | null>(null); // where we are heading, whether a key sent us and whether to leave focus alone (the recording moving on): one value, so they cannot disagree
  const arrive = () => {
    const el = aimed.current === null ? null : document.querySelector<HTMLElement>(`[data-q="${aimed.current.n}"]`);
    if (!el) return;
    const { fromKey: keepFocus, quiet } = aimed.current!;
    aimed.current = null;
    el.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    // A click or a number goes into the answer to type; an arrow key leaves focus on the desk, so the next arrow moves on instead of being taken by the answer box or list it would have landed in.
    if (quiet) return; // the recording moved to a new part: show its questions, but never take the focus from what is being typed
    if (keepFocus) desk.current?.focus({ preventScroll: true });
    else el.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
  };
  const go = (n: number, fromKey = false, quiet = false) => {
    if (!numbers.includes(n)) return;
    aimed.current = { n, fromKey, quiet };
    setCurrent(n);
    arrive();
  };
  const begin = (seconds: number) => {
    const next = beganSession(latest.current, seconds);
    latest.current = next;
    update(next);
  };
  if (listening) listening.api.current = { go: n => go(n, false, true), finish, begin };
  useEffect(arrive, [passage.number, current]);
  useEffect(() => {
    document.querySelector('.desk-passage')?.scrollTo({ top: 0 });
    if (aimed.current === null) document.querySelector('.desk-question')?.scrollTo({ top: 0 });
  }, [passage.number]);
  const highlighter = useHighlighter(
    session.highlights,
    !submitted,
    highlights => change({ highlights }),
    () => {
      const answers = latest.current.responses;
      return () => {
        if (latest.current.responses !== answers) change({ responses: answers });
      };
    },
  );
  const endDialog = useRef<HTMLDialogElement>(null);
  const exit = () =>
    listening?.endsOnLeave && !submitted ? endDialog.current?.showModal() : save === 'saved' ? onExit() : leaveDialog.current?.showModal();
  const desk = useRef<HTMLElement>(null),
    index = Math.max(0, numbers.indexOf(current));
  /** The kind of question, as the GRE screens show it under the count. */
  const kindOf = (n: number) => kindName(passage.groups.find(x => n >= x.from && n <= x.to));
  /** The number strip, the same as on the GRE screens: answered, marked (with its diamond), and the grade once submitted. It shows the book's own question numbers. */
  const starts = new Set(whole ? passages.slice(1).map(p => questionsOf(p)[0].number) : []); // where the second and third passages begin on the strip
  const items: StripItem[] = numbers.map(n => {
    const state = submitted ? grades[n] : (responses[n] ?? '').trim() ? 'answered' : 'unanswered';
    return {
      id: String(n),
      number: n,
      marked: marked.has(n),
      className: `${state} ${submitted ? 'review' : ''} ${starts.has(n) ? 'part-start' : ''}`,
      label: `Question ${n}${marked.has(n) ? ', marked' : ''}, ${state}`,
    };
  });
  const verdict = (n: number) => (submitted ? (grades[n] === 'correct' ? 'is-key' : 'is-wrong') : '');
  const keyFor = (n: number) =>
    submitted && grades[n] !== 'correct' && <span className="ielts-key">Answer: {test.answers[n].join(' / ')}</span>;
  const ctx: GroupContext = {
    responses,
    key: test.answers,
    submitted,
    set,
    focus: (n: number) => {
      if (aimed.current?.n !== n) aimed.current = null;
      setCurrent(n);
    },
    verdict,
    keyFor,
  }; // your own click elsewhere cancels a key's pending aim

  return (
    <div className={`focus ielts-reading ${listen ? 'ielts-listening' : ''}`}>
      <FocusBar
        exitText="← Exit"
        exitLabel="Back to IELTS"
        onExit={exit}
        title={`${book.label}, Test ${test.test}`}
        sub={`${skillName} · ${whole ? (listen ? 'Whole Recording' : 'Whole Test') : `${noun} ${passage.number}`}`}
        badge={
          submitted
            ? whole
              ? 'Test Complete'
              : `${noun} Complete`
            : listen
              ? whole
                ? 'Test Mode'
                : 'Practice'
              : whole
                ? timed
                  ? 'Timed Test'
                  : 'Untimed Test'
                : timed
                  ? 'Timed Practice'
                  : 'Untimed Practice'
        }
      >
        {submitted && whole && <button onClick={() => resultsDialog.current?.showModal()}>Results</button>}
        {submitted && (
          <span className="score">
            <b>
              {correct} / {total}
            </b>{' '}
            correct<span className="score-note"> · raw score, no band score</span>
          </span>
        )}
        <SaveBadge status={save} />
        {listening?.clock}
        {timed && !submitted && <TimerClock left={left} text={clock(left)} />}
        {!submitted && (
          <button className="primary" onClick={() => submitDialog.current?.showModal()}>
            Submit
          </button>
        )}
      </FocusBar>
      {save === 'error' && (
        <div className="error" role="alert">
          <strong>Your latest answers have not been saved.</strong>
          <p>{saveFailureText(saveState.message, 'Keep this tab open and retry. A running clock continues.')}</p>
          <button onClick={onRetry}>Retry Save</button>
        </div>
      )}
      <ShortcutScope.Provider value={desk}>
        <section className="desk" aria-label={skillName} ref={desk} tabIndex={-1}>
          <div className="desk-main split" {...highlighter}>
            <article
              className="desk-passage"
              tabIndex={0}
              aria-label={listen ? `Listening Part ${passage.number}` : `Reading Passage ${passage.number}`}
            >
              {whole && (
                <nav className="passage-tabs" aria-label={`${noun}s`}>
                  {passages.map(p => {
                    const n = questionsOf(p).map(q => q.number);
                    return (
                      <button key={p.number} aria-current={p.number === passage.number ? 'true' : undefined} onClick={() => go(n[0])}>
                        {noun} {p.number}
                        <small>
                          {n[0]}–{n[n.length - 1]}
                        </small>
                      </button>
                    );
                  })}
                </nav>
              )}
              {listening ? (
                listening.pane(passage, submitted)
              ) : (
                <>
                  <p className="passage-kicker">Reading Passage {passage.number}</p>
                  <div className="rich">
                    <h2>{passage.title}</h2>
                    {passage.standfirst && <p className="standfirst">{passage.standfirst}</p>}
                    {passage.paragraphs.map((text, p) => (
                      <div key={p} className={passage.labels ? 'para lettered' : 'para'}>
                        {passage.labels && (
                          <b className="para-label" aria-label={passage.labels[p] ? `Section ${passage.labels[p]}` : undefined}>
                            {passage.labels[p]}
                          </b>
                        )}
                        <p data-p={p} data-hl={hl(p)}>
                          {withFootnotes(text)}
                        </p>
                      </div>
                    ))}
                  </div>
                  {passage.footnotes.length > 0 && (
                    <div className="footnotes">
                      {passage.footnotes.map((f, i) => (
                        <p key={i}>
                          <sup className="fn">{i + 1}</sup>
                          {f}
                        </p>
                      ))}
                    </div>
                  )}
                </>
              )}
            </article>
            <div className="desk-question">
              <QuestionHead
                number={current}
                total={numbers[total - 1]}
                type={kindOf(current)}
                right={!submitted && <MarkButton marked={marked.has(current)} onClick={toggleMark} />}
              />
              <fieldset className="ielts-questions" disabled={submitted}>
                <legend className="sr-only">
                  Questions {shownNumbers[0]} to {shownNumbers[shownNumbers.length - 1]}
                </legend>
                {passage.groups.map(g => (
                  <section key={g.from} className="group" aria-labelledby={`g${g.from}`} data-hl={groupKey(g.from)}>
                    <h3 className="group-head" id={`g${g.from}`}>
                      {g.from === g.to ? `Question ${g.from}` : `Questions ${g.from}–${g.to}`}
                    </h3>
                    <QuestionGroup g={g} ctx={ctx} />
                  </section>
                ))}
              </fieldset>
            </div>
          </div>
          <Strip
            items={items}
            current={current - 1}
            onGo={i => go(i + 1)}
            onBack={() => go(numbers[index - 1])}
            onNext={() => go(numbers[index + 1])}
            onKeyBack={() => go(numbers[index - 1], true)}
            onKeyNext={() => go(numbers[index + 1], true)}
            backDisabled={index === 0}
            nextDisabled={index === total - 1}
            note={
              submitted
                ? `${correct} of ${total} correct. The book’s answer shows beside each one you missed${whole ? `, in every ${noun.toLowerCase()}` : ''}.`
                : `${answered} of ${total} answered. Keys: arrows move, M marks.`
            }
          />
        </section>
      </ShortcutScope.Provider>
      <dialog ref={submitDialog} aria-label={whole ? 'Submit This Test' : `Submit This ${noun}`}>
        <h2>{whole ? 'Submit This Test?' : `Submit This ${noun}?`}</h2>
        <p>
          {answered} of {total} questions have an answer; {total - answered} unanswered.
        </p>
        <div className="finish-grid answers">
          {numbers.map(n => {
            const a = (responses[n] ?? '').trim();
            return (
              <button
                key={n}
                aria-label={`Question ${n}, ${a ? `your answer ${a}` : 'unanswered'}${marked.has(n) ? ', marked' : ''}`}
                onClick={() => {
                  submitDialog.current?.close();
                  go(n);
                }}
              >
                <b>{n}</b>
                <span className={a ? 'given' : 'none'}>{a || 'Unanswered'}</span>
                {marked.has(n) && <i aria-hidden="true">◆</i>}
              </button>
            );
          })}
        </div>{' '}
        {/* as in the GRE's Finish This Section: a question opens at a click */}
        {listening?.endsOnLeave && (
          <p>
            <b>The recording is playing and cannot be started again.</b> Submitting now stops it and ends the test.
          </p>
        )}
        <p>After submission your answers are locked, and the book&rsquo;s answers show beside the ones you missed.</p>
        <div className="dialog-actions">
          <button onClick={() => submitDialog.current?.close()}>{whole ? 'Keep Working' : 'Keep Practising'}</button>
          <button
            className="primary"
            onClick={() => {
              submitDialog.current?.close();
              finish();
            }}
          >
            {whole ? 'Submit Test' : `Submit ${noun}`}
          </button>
        </div>
      </dialog>
      <dialog ref={resultsDialog} aria-label="Results" className="results-dialog">
        <h2>Your Results</h2>
        <ReadingResults test={test} correct={result.correct} total={result.total} shares={result.shares} noun={noun} />
        <div className="dialog-actions">
          <button className="primary" onClick={() => resultsDialog.current?.close()}>
            Review My Answers
          </button>
        </div>
      </dialog>
      <dialog ref={endDialog} aria-label="End This Test">
        <h2>End This Test?</h2>
        <p>
          The recording plays once and cannot be started again, so leaving now ends the test with the answers you have given. They are
          marked, and you can review them.
        </p>
        <div className="dialog-actions">
          <button onClick={() => endDialog.current?.close()}>Keep Listening</button>
          <button
            className="primary"
            onClick={() => {
              endDialog.current?.close();
              finish();
              onExit();
            }}
          >
            End Test
          </button>
        </div>
      </dialog>
      <dialog ref={leaveDialog} aria-label={whole ? 'Leave This Test' : `Leave This ${noun}`}>
        <h2>{whole ? 'Leave This Test?' : `Leave This ${noun}?`}</h2>
        <p>Your latest answers are not saved yet, so leaving now could lose them.</p>
        <div className="dialog-actions">
          <button onClick={() => leaveDialog.current?.close()}>{whole ? 'Keep Working' : 'Keep Practising'}</button>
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
