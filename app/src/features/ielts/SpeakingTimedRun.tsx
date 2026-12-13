import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { IeltsBook, SpeakingTest } from '../../content/ielts';
import { FocusBar } from '../../components/FocusBar';
import { clipFor, clock, speakingDeck, spokenText, takeId, type SpeakingCard } from '../../engine/speaking';
import { phaseSeconds, startRun, step, type RunEvent, type RunState } from '../../engine/speakingRun';
import { deleteTake, readTake, saveTake } from '../../storage/recordings';
import { SaveRecordings } from './SaveRecordings';
import { ReplayWithTranscript } from './ReplayWithTranscript';
import { TRANSCRIBE_ALL } from './AnswerTranscript';
import { useCues, useTicks } from '../../components/cues';
import { useVoiceSettings } from './SpeakingControls';
import { sayAloud, stopSpeaking } from './speech';
import { useRecorder, type Recording } from './useRecorder';

const Speaker = () => (
  <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** A ring that runs down with the time left, and the time in it. */
function Ring({ left, total, tone, label }: { left: number; total: number; tone: 'prepare' | 'answer'; label?: string }) {
  const r = 52,
    c = 2 * Math.PI * r,
    fraction = Math.max(0, Math.min(1, left / total));
  return (
    <div className={`timed-ring ${tone}`} role="timer" aria-label="Time remaining">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="track" cx="60" cy="60" r={r} />
        <circle
          className="arc"
          cx="60"
          cy="60"
          r={r}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - fraction)}
          transform="rotate(-90 60 60)"
        />
      </svg>
      <strong>{label ?? clock(left)}</strong>
    </div>
  );
}

/** The cue card as printed: the prompt, the points and the closing line. */
const Cue = ({ card }: { card: SpeakingCard }) => (
  <div className="speak-text-block">
    <p className="speak-question">{card.text}</p>
    <div className="speak-cue">
      <p className="speak-say">You should say:</p>
      <ul>
        {card.say!.map(s => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      <p className="speak-closing">{card.closing}</p>
    </div>
  </div>
);

type Answer = { card: SpeakingCard; url?: string; seconds?: number };
/** An answer whose save failed, kept in memory (with a URL to play it) until it is saved again or discarded. */
type Held = { take: Recording; url: string; saved: boolean };

/**
 * The Timed Speaking Test: after a few seconds to get ready, the examiner reads each question, your recording starts by itself, and it stops when your
 * time is up (or when you press Stop and Next) and the next question follows. The questions stay hidden, as in the real test; the Part 2 cue card is
 * shown, as it is on the printed card. What happens when is `engine/speakingRun.ts`; this screen speaks, records and draws. Recordings are kept apart from
 * practice ones. Keys: S stops an answer and goes on. An answer the browser refuses to store is kept in memory to the end, where it can be played, saved
 * again or discarded; leaving while one is unsaved asks first.
 */
export function SpeakingTimedRun({
  book,
  test,
  part,
  onExit,
}: {
  book: IeltsBook;
  test: SpeakingTest;
  part: 0 | 1 | 2 | 3;
  onExit: () => void;
}) {
  const deck = useMemo(() => speakingDeck(test, part), [test, part]); // the same cards on every render, so they can be compared and waited on
  const [mic, setMic] = useState<'asking' | 'ready' | 'denied'>('asking'),
    [run, setRun] = useState<RunState | null>(null),
    [now, setNow] = useState(Date.now()),
    [notes, setNotes] = useState('');
  const [clipFailed, setClipFailed] = useState(false),
    [problem, setProblem] = useState(''),
    [answers, setAnswers] = useState<Answer[] | null>(null),
    [held, setHeld] = useState<Record<string, Held>>({});
  const leaveDialog = useRef<HTMLDialogElement>(null),
    unsaved = Object.values(held).filter(h => !h.saved).length;
  const { speed, voice, recordedId, canPlay } = useVoiceSettings();
  const { cue, cueThen } = useCues(),
    mounted = useRef(true);
  const rec = useRecorder(),
    writing = useRef<Promise<unknown>>(Promise.resolve()),
    latest = useRef({ voice, recordedId, speed, canPlay });
  latest.current = { voice, recordedId, speed, canPlay };

  const dispatch = (event: RunEvent) => setRun(s => s && step(deck, s, event, Date.now()));
  const begin = async () => {
    // ask for the microphone first, so recording can start by itself later; then let it go until an answer begins
    setMic('asking');
    const opened = await rec.prepare();
    if (opened === 'cancelled') return; // you left before the microphone answered
    if (opened === 'ready') {
      rec.release();
      await Promise.all(deck.map(c => deleteTake(takeId(book.id, test.test, c, true)).catch(() => undefined))); // a new run starts clean: no answer from the last run can pass for this one
      setMic('ready');
      setNow(Date.now());
      setRun(startRun(Date.now()));
    } else setMic('denied');
  };
  // Leaving: the answer's own clean-up stops and keeps the recording (and lets the microphone go); letting it go here first would end the recording unsaved.
  useEffect(() => {
    mounted.current = true;
    void begin();
    return () => {
      mounted.current = false;
      stopSpeaking();
      rec.cancelPrepare();
    };
  }, []); // leaving while the microphone request is waiting: its stream is stopped when it arrives
  useEffect(() => {
    if (!run || run.phase === 'done') return;
    const timer = setInterval(() => {
      setNow(Date.now());
      dispatch({ type: 'tick' });
    }, 200);
    return () => clearInterval(timer);
  }, [!!run, run?.phase === 'done']);

  const phase = run?.phase,
    index = run?.index ?? 0,
    card = deck[index];
  const keep = async (c: SpeakingCard, r: Recording) => {
    try {
      await saveTake({
        id: takeId(book.id, test.test, c, true),
        data: await r.blob.arrayBuffer(),
        type: r.blob.type,
        seconds: r.seconds,
        createdAt: new Date().toISOString(),
      });
      return true;
    } catch (e) {
      if (mounted.current) {
        setProblem(
          `A recording could not be saved on this Mac (${(e as Error).message}). It is kept until the end of the test, where you can try saving it again.`,
        );
        setHeld(h => (h[c.id] ? h : { ...h, [c.id]: { take: r, url: URL.createObjectURL(r.blob), saved: false } }));
      }
      return false;
    }
  };
  const retry = async (c: SpeakingCard) => {
    if (await keep(c, held[c.id].take)) {
      setHeld(h => ({ ...h, [c.id]: { ...h[c.id], saved: true } }));
      setProblem('');
    }
  };
  const discard = (c: SpeakingCard) => {
    URL.revokeObjectURL(held[c.id].url);
    setHeld(({ [c.id]: _gone, ...rest }) => rest);
  };
  const heldNow = useRef(held);
  heldNow.current = held;
  useEffect(() => () => Object.values(heldNow.current).forEach(h => URL.revokeObjectURL(h.url)), []);
  const leave = () => (unsaved ? leaveDialog.current?.showModal() : onExit());
  // The examiner reads the card; the phase moves on when the voice ends (or, with no voice, after the time it would take to read).
  useEffect(() => {
    if (phase !== 'listen') return;
    const { voice, recordedId, speed, canPlay } = latest.current,
      text = spokenText(card);
    if (canPlay) {
      setClipFailed(false);
      sayAloud(
        text,
        clipFor(book, recordedId, test.test, card.id),
        voice,
        speed === 'slow' ? 0.8 : 1,
        () => dispatch({ type: 'voiceEnded' }),
        () => setClipFailed(true),
      );
      const stalled = setTimeout(() => dispatch({ type: 'voiceEnded' }), Math.max(10_000, text.length * 120)); // a reading that never reports its end must not hold the test
      return () => {
        stopSpeaking();
        clearTimeout(stalled);
      };
    }
    const timer = setTimeout(() => dispatch({ type: 'voiceEnded' }), Math.max(2000, text.length * 60));
    return () => clearTimeout(timer);
  }, [phase, index]);
  // Your answer is recorded while the phase lasts, and kept when it ends, whichever way it ends (including leaving the test).
  useEffect(() => {
    if (phase !== 'answer') return;
    const c = card;
    void rec
      .start(() => cueThen('start'))
      .then(started => {
        if (started === 'failed') setProblem('Recording could not start. Allow the microphone for this page, then try the test again.');
      }); // 'cancelled' means the answer ended first: not an error
    return () => {
      const stopping = rec.stop().then(r => {
        if (r && mounted.current) cue('stop');
        return r ? keep(c, r) : undefined;
      });
      writing.current = writing.current.catch(() => undefined).then(() => stopping);
    };
  }, [phase, index]);
  // At the end: wait for the last recording to be saved, then list the answers.
  const done = phase === 'done';
  useEffect(() => {
    if (!done) return;
    let alive = true;
    const urls: string[] = [];
    void writing.current
      .catch(() => undefined)
      .then(() =>
        Promise.all(
          deck.map(async (c): Promise<Answer> => {
            const t = await readTake(takeId(book.id, test.test, c, true));
            if (!t) return { card: c };
            const url = URL.createObjectURL(new Blob([t.data], { type: t.type }));
            urls.push(url);
            return { card: c, url, seconds: t.seconds };
          }),
        ),
      )
      .then(rows => {
        if (alive) setAnswers(rows);
      });
    return () => {
      alive = false;
      urls.forEach(URL.revokeObjectURL);
    };
  }, [done]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return; // a held key is one press
      if (e.key.toLowerCase() === 's' || e.key === 'ArrowRight') {
        e.preventDefault();
        dispatch({ type: 'stop' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const left = run?.endsAt ? Math.max(0, Math.ceil((run.endsAt - now) / 1000)) : 0,
    total = phase ? phaseSeconds(card, phase) : null;
  useTicks(left, phase === 'lead' || phase === 'prep', cue); // not during the answer: the speakers would be heard in the take
  const samePart = deck.filter(c => c.part === card.part),
    number = samePart.indexOf(card) + 1,
    textFallback = (!canPlay || clipFailed) && phase === 'listen' && card.part !== 2;
  const status =
    phase === 'listen' || phase === 'pause'
      ? phase === 'pause'
        ? 'Get ready'
        : clipFailed
          ? "The examiner's recording could not play in this browser, so the question is shown"
          : 'Listening to the examiner'
      : phase === 'gap'
        ? 'Next question'
        : phase === 'announce'
          ? card.part === 2
            ? 'Next: the cue card'
            : 'Next: discussion questions'
          : '';

  const body = () => {
    if (mic === 'asking') return <p className="timed-status">Allow the microphone to begin.</p>;
    if (mic === 'denied')
      return (
        <>
          <p className="timed-status">The microphone is not available. Allow it for this page in the browser, then try again.</p>
          <button onClick={() => void begin()}>Try Again</button>
        </>
      );
    switch (phase) {
      case 'lead':
        return (
          <>
            <Ring left={left} total={total!} tone="prepare" label={String(left)} />
            <p className="timed-status">Get ready</p>
          </>
        );
      case 'prep':
        return (
          <>
            <Cue card={card} />
            <div className="timed-prep">
              <Ring left={left} total={total!} tone="prepare" />
              <label className="speak-notes">
                <span className="field-label">Notes (Not Saved)</span>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Jot down a few words to help you." />
              </label>
            </div>
          </>
        );
      case 'answer':
        return (
          <>
            {card.part === 2 && <Cue card={card} />}
            <Ring left={left} total={total!} tone="answer" />
            <p className="timed-status">Your turn</p>
          </>
        );
      default:
        return (
          <>
            {card.part === 2 && phase !== 'announce' && phase !== 'gap' ? (
              <Cue card={card} />
            ) : textFallback ? (
              <p className="speak-question">{card.text}</p>
            ) : null}
            {phase === 'listen' && (
              <span className="timed-speaker">
                <Speaker />
              </span>
            )}
            <p className="timed-status">{status}</p>
          </>
        );
    }
  };

  return (
    <div className="focus ielts-speaking timed">
      <FocusBar
        exitText="← Exit"
        exitLabel="Back to IELTS"
        onExit={leave}
        title={`${book.label}, Test ${test.test}`}
        sub={`Speaking · ${part === 0 ? 'All Parts' : `Part ${part}`}`}
        badge={done ? 'Finished' : `Card ${index + 1} of ${deck.length}`}
      />
      <div className="speak-stage">
        {problem && (
          <div className="error" role="alert">
            <p>{problem}</p>
          </div>
        )}
        {done ? (
          <>
            <h2 className="speak-where">Your Answers</h2>
            <ol className="timed-answers">
              {(answers ?? deck.map(c => ({ card: c }) as Answer)).map(a => (
                <li key={a.card.id} className="timed-row">
                  <p className="timed-which">
                    <span>Part {a.card.part}</span>{' '}
                    <b>
                      {a.card.part === 2
                        ? 'Cue Card'
                        : `Question ${deck.filter(c => c.part === a.card.part).findIndex(c => c.id === a.card.id) + 1}`}
                    </b>
                  </p>
                  <p className="timed-q">{a.card.text}</p>
                  {answers &&
                    (held[a.card.id] ? (
                      <>
                        <ReplayWithTranscript
                          id={held[a.card.id].saved ? takeId(book.id, test.test, a.card, true) : undefined}
                          url={held[a.card.id].url}
                          seconds={held[a.card.id].take.seconds}
                        />
                        {!held[a.card.id].saved && (
                          <>
                            <p className="hint">Not saved on this Mac.</p>
                            <div className="speak-actions">
                              <button className="primary" onClick={() => void retry(a.card)}>
                                Try Saving Again
                              </button>
                              <button onClick={() => discard(a.card)}>Discard Recording</button>
                            </div>
                          </>
                        )}
                      </>
                    ) : a.url ? (
                      <ReplayWithTranscript id={takeId(book.id, test.test, a.card, true)} url={a.url} seconds={a.seconds!} />
                    ) : (
                      <p className="hint">Not recorded.</p>
                    ))}
                </li>
              ))}
            </ol>
            {answers && (
              <div className="speak-actions answers-actions">
                <button onClick={() => window.dispatchEvent(new Event(TRANSCRIBE_ALL))}>Transcribe All Answers</button>
              </div>
            )}
            {answers && <SaveRecordings book={book} test={test} />}
          </>
        ) : (
          <>
            <h2 className="speak-where">Part {card.part}</h2>
            <section className="speak-window" aria-label="Speaking Card" aria-live="polite">
              <p className="speak-number">{card.part === 2 ? 'Cue Card' : `Question ${number} of ${samePart.length}`}</p>
              <div className="timed-body">{body()}</div>
            </section>
          </>
        )}
      </div>
      <footer className="speak-foot">
        <nav className="speak-nav single" aria-label="Test">
          {done ? (
            <button className="primary" onClick={leave}>
              Finish
            </button>
          ) : (
            <button className="primary" disabled={phase !== 'answer' && phase !== 'prep'} onClick={() => dispatch({ type: 'stop' })}>
              {phase === 'prep' ? 'Start Speaking Now' : 'Stop and Next'}
            </button>
          )}
        </nav>
      </footer>
      <dialog ref={leaveDialog} aria-label="Leave Without Saving">
        <h2>Leave Without Saving?</h2>
        <p>
          {unsaved === 1 ? 'A recording' : `${unsaved} recordings`} could not be saved on this Mac and will be lost if you leave.{' '}
          {done
            ? `You can try saving ${unsaved === 1 ? 'it' : 'them'} again, or discard ${unsaved === 1 ? 'it' : 'them'}, on this page.`
            : 'At the end of the test you can try saving again.'}
        </p>
        <div className="dialog-actions">
          <button className="primary" onClick={() => leaveDialog.current?.close()}>
            Stay
          </button>
          <button
            onClick={() => {
              leaveDialog.current?.close();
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
