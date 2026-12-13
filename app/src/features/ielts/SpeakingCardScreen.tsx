import React, { useEffect, useRef, useState } from 'react';
import type { IeltsBook, SpeakingTest } from '../../content/ielts';
import { FocusBar } from '../../components/FocusBar';
import { clipFor, clock, isPracticeTake, PREP_SECONDS, speakingDeck, SPEAKING_LIMIT, spokenText, takeId } from '../../engine/speaking';
import { deleteTake, readTake, saveTake, takeIds } from '../../storage/recordings';
import { SaveRecordings } from './SaveRecordings';
import { ReplayWithTranscript } from './ReplayWithTranscript';
import { SpeakingLibrary } from './SpeakingLibrary';
import { useCues, useTicks } from '../../components/cues';
import { useNarrow } from '../../components/useNarrow';
import { playSample, Speaker, Switch, useVoiceSettings, VoiceSettings } from './SpeakingControls';
import { sayAloud, stopSpeaking } from './speech';
import { useRecorder, type Recording } from './useRecorder';

type Phase = 'ready' | 'preparing' | 'recording' | 'review';
type Heard = { url: string; seconds: number };

const Dot = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
    <circle cx="12" cy="12" r="7.5" fill="currentColor" />
  </svg>
);
const Square = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
  </svg>
);
const Close = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const Stopwatch = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
    <circle cx="12" cy="13.5" r="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 13.5V9.5M9.5 3.5h5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** A control that is a round button with its name under it. */
function Round({
  label,
  icon,
  onClick,
  disabled,
  tone,
  pressed,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'record';
  pressed?: boolean;
}) {
  return (
    <button className={`speak-round ${tone ?? ''}`} onClick={onClick} disabled={disabled} aria-pressed={pressed}>
      <span className="speak-disc">{icon}</span>
      <span className="speak-label">{label}</span>
    </button>
  );
}

/**
 * One Speaking card in a window of its own: the question is hidden until you double-click its cover (or press R, or Enter on it), the examiner can read it aloud, and you record your answer.
 * Keys: P plays, R reveals, S records or stops, the arrows move between cards.
 */
export function SpeakingCardScreen({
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
  const deck = speakingDeck(test, part),
    [index, setIndex] = useState(0);
  const card = deck[index],
    limit = SPEAKING_LIMIT[card.part],
    key = takeId(book.id, test.test, card);
  const [phase, setPhase] = useState<Phase>('ready'),
    [left, setLeft] = useState(0),
    [notes, setNotes] = useState(''),
    [heard, setHeard] = useState<Heard | null>(null),
    [problem, setProblem] = useState(''),
    [playing, setPlaying] = useState(false);
  const [revealed, setRevealed] = useState(false),
    [sampling, setSampling] = useState(false),
    [unsaved, setUnsaved] = useState<Recording | null>(null),
    [taken, setTaken] = useState<ReadonlySet<string>>(new Set());
  const voiceChoice = useVoiceSettings(),
    { auto, speed, voice, recordedId, canPlay } = voiceChoice;
  const { sounds, setSounds, cue, cueThen } = useCues();
  useTicks(left, phase === 'preparing', cue); // not while recording: the speakers would be heard in the take
  const rec = useRecorder(),
    endsAt = useRef(0),
    finishing = useRef<Promise<boolean> | null>(null),
    writing = useRef<Promise<unknown>>(Promise.resolve()),
    latest = useRef({ phase, voice, recordedId, speed, auto, canPlay, playing, key, unsaved });
  const cardsDialog = useRef<HTMLDialogElement>(null),
    voiceDialog = useRef<HTMLDialogElement>(null);
  latest.current = { phase, voice, recordedId, speed, auto, canPlay, playing, key, unsaved };

  const hear = () => {
    const now = latest.current;
    setPlaying(true);
    sayAloud(spokenText(card), clipFor(book, now.recordedId, test.test, card.id), now.voice, now.speed === 'slow' ? 0.8 : 1, () =>
      setPlaying(false),
    );
  };
  const stopPlaying = () => {
    stopSpeaking();
    setPlaying(false);
    setSampling(false);
  };
  /** A short sentence in the chosen voice and speed, to hear what the examiner sounds like before choosing. */
  const say = (choice: string) => {
    stopPlaying();
    setSampling(true);
    playSample(voiceChoice, choice, () => setSampling(false));
  };
  const sample = () => {
    if (sampling) stopPlaying();
    else say(voiceChoice.choice);
  };
  const reveal = () => setRevealed(r => !r);
  /** Two quick clicks or taps reveal or cover the question: a mouse double-click, or a touch double-tap (a touch screen sends two clicks and no dblclick; a keyboard has its own keys). */
  const lastClick = useRef(0),
    twice = (e: React.MouseEvent) => {
      if (e.detail === 0) return;
      if (e.timeStamp - lastClick.current < 450) {
        lastClick.current = 0;
        reveal();
      } else lastClick.current = e.timeStamp;
    };
  const touch = useNarrow('(pointer: coarse)');

  // a Timed Test's recordings are not practice ones, so they are left out of the Recorded marks
  useEffect(() => {
    let current = true;
    takeIds(`${book.id}/test-${test.test}/`)
      .then(ids => {
        if (current) setTaken(new Set(ids.filter(isPracticeTake).map(id => id.split('/').pop()!)));
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);
  // A new card: stop what was running, hide its question, show its saved recording if it has one, and play it when that is on.
  useEffect(() => {
    let current = true,
      url = '';
    stopPlaying();
    rec.release();
    setPhase('ready');
    setHeard(null);
    setUnsaved(null);
    setProblem('');
    setNotes('');
    setRevealed(false);
    lastClick.current = 0;
    writing.current
      .catch(() => undefined)
      .then(() => readTake(key))
      .then(t => {
        // a save or delete still under way finishes first, so coming straight back finds the recording
        if (!current) return;
        if (t) {
          url = URL.createObjectURL(new Blob([t.data], { type: t.type }));
          setHeard({ url, seconds: t.seconds });
          setPhase('review');
        } else if (latest.current.auto === 'auto' && latest.current.canPlay) hear();
      })
      .catch(e => {
        if (current) setProblem(`Saved recordings could not be read: ${(e as Error).message}`);
      });
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key]);
  // Closed any way but the Exit button (the browser's Back, a link): a recording in progress is stopped and kept, not thrown away with the microphone.
  useEffect(
    () => () => {
      stopSpeaking();
      if (latest.current.phase !== 'recording') {
        rec.release();
        return;
      }
      const id = latest.current.key;
      void rec
        .stop()
        .then(
          r =>
            r &&
            r.blob
              .arrayBuffer()
              .then(data => saveTake({ id, data, type: r.blob.type, seconds: r.seconds, createdAt: new Date().toISOString() })),
        )
        .catch(() => undefined);
    },
    [],
  );

  const mark = (on: boolean) =>
    setTaken(old => {
      const next = new Set(old);
      if (on) next.add(card.id);
      else next.delete(card.id);
      return next;
    });
  /** Saves a take; true when it is on this Mac. A take that could not be saved stays here to play, with the error and the choice to try again or discard it. */
  const persist = async (r: Recording): Promise<boolean> => {
    try {
      const save = r.blob
        .arrayBuffer()
        .then(data => saveTake({ id: key, data, type: r.blob.type, seconds: r.seconds, createdAt: new Date().toISOString() }));
      writing.current = save;
      await save;
      setProblem('');
      setUnsaved(null);
      mark(true);
      return true;
    } catch (e) {
      setUnsaved(r);
      setProblem(
        `The recording could not be saved on this Mac (${(e as Error).message}). It is still here to play. Try saving it again, or discard it.`,
      );
      return false;
    }
  };
  const keep = (r: Recording): Promise<boolean> => {
    const url = URL.createObjectURL(r.blob);
    setHeard(old => {
      if (old) URL.revokeObjectURL(old.url);
      return { url, seconds: r.seconds };
    });
    setPhase('review');
    return persist(r);
  };
  /** Stops the recording and keeps it; true when there is nothing left unsaved. A second call while one is under way waits for the same one. */
  const finish = (): Promise<boolean> =>
    (finishing.current ??= (async () => {
      try {
        const r = await rec.stop();
        if (!r) {
          setPhase('ready');
          return true;
        }
        cue('stop');
        return await keep(r);
      } finally {
        finishing.current = null;
      }
    })());
  /** Shows the recording saved for this card, if there is one, or the empty card. */
  const showStored = async () => {
    const stored = await readTake(key);
    setHeard(old => {
      if (old) URL.revokeObjectURL(old.url);
      return stored ? { url: URL.createObjectURL(new Blob([stored.data], { type: stored.type })), seconds: stored.seconds } : null;
    });
    setPhase(stored ? 'review' : 'ready');
  };
  /** Throws the unsaved take away; an earlier saved recording of the card, if it had one, is still there. */
  const discard = () => {
    setUnsaved(null);
    setProblem('');
    void showStored().catch(e => setProblem(`Saved recordings could not be read: ${(e as Error).message}`));
  };
  const starting = useRef(false); // the moment between pressing Record and the recording beginning shows nothing yet: a second press (or the clock running out as Start Speaking is pressed) must not begin again
  const beginRecording = async () => {
    if (starting.current) return;
    starting.current = true;
    try {
      stopPlaying();
      setUnsaved(null); // a new recording replaces an unsaved one
      const started = await rec.start(() => cueThen('start')); // the start beep first, then recording, so the beep is not in the take
      if (started === 'cancelled') return; // you left the card while the microphone was opening: nothing here to change
      if (started === 'failed') {
        setPhase('ready');
        return;
      }
      endsAt.current = Date.now() + limit * 1000;
      setLeft(limit);
      setPhase('recording');
    } finally {
      starting.current = false;
    }
  };
  const beginPrep = async () => {
    stopPlaying();
    if ((await rec.prepare()) !== 'ready') return; // refused (the banner says why) or cancelled by leaving the card
    setRevealed(true); // the cue card is what you prepare from
    endsAt.current = Date.now() + PREP_SECONDS * 1000;
    setLeft(PREP_SECONDS);
    setPhase('preparing');
  };
  const begin = () => (card.part === 2 ? beginPrep() : beginRecording()); // what Record Answer does on this card
  useEffect(() => {
    if (phase !== 'preparing' && phase !== 'recording') return;
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000));
      setLeft(s);
      if (!s) {
        clearInterval(timer);
        if (phase === 'preparing') void beginRecording();
        else void finish();
      }
    }, 200);
    return () => clearInterval(timer);
  }, [phase]);

  const remove = async () => {
    try {
      const gone = deleteTake(key);
      writing.current = gone;
      await gone;
      setHeard(old => {
        if (old) URL.revokeObjectURL(old.url);
        return null;
      });
      setPhase('ready');
      setProblem('');
      mark(false);
    } catch (e) {
      setProblem(`The recording could not be deleted: ${(e as Error).message}`);
    }
  };
  /** Leaving a card that is recording keeps what was said; one that is only preparing lets the microphone go. */
  const leave = async (then: () => void) => {
    if (latest.current.phase === 'recording') {
      if (!(await finish())) return;
    } else rec.release(); // a recording that could not be saved keeps you here with it
    if (latest.current.unsaved) {
      setProblem('This recording is not saved yet. Try saving it again, or discard it, before you leave.');
      return;
    }
    stopPlaying();
    then();
  };
  const go = (delta: number) => {
    if (index + delta >= 0 && index + delta < deck.length && latest.current.phase !== 'preparing')
      void leave(() => setIndex(i => i + delta));
  };
  const pick = (id: string) => {
    cardsDialog.current?.close();
    const i = deck.findIndex(c => c.id === id);
    if (i >= 0 && i !== index) void leave(() => setIndex(i));
  };
  /** The S key: start, go on to speaking, or stop, whichever the card is waiting for. */
  const record = () => {
    const p = latest.current.phase;
    if (p === 'recording') void finish();
    else if (p === 'preparing') void beginRecording();
    else void begin();
  };

  const act = useRef({ hear, stopPlaying, reveal, record, go });
  act.current = { hear, stopPlaying, reveal, record, go };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (
        e.repeat ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        /^(INPUT|TEXTAREA|SELECT|AUDIO)$/.test(t.tagName) ||
        t.isContentEditable ||
        document.querySelector('dialog[open]')
      )
        return;
      const a = act.current,
        k = e.key.toLowerCase();
      if (k === 'p' && latest.current.canPlay) {
        e.preventDefault();
        if (latest.current.playing) a.stopPlaying();
        else a.hear();
      } else if (k === 'r') {
        e.preventDefault();
        a.reveal();
      } else if (k === 's') {
        e.preventDefault();
        a.record();
      } else if (k === 'arrowright' || k === 'n') {
        e.preventDefault();
        a.go(1);
      } else if (k === 'arrowleft' || k === 'b') {
        e.preventDefault();
        a.go(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const samePart = deck.filter(c => c.part === card.part),
    number = samePart.indexOf(card) + 1; // Question 3 of 4 within its part
  return (
    <div className="focus ielts-speaking">
      <FocusBar
        exitText="← Exit"
        exitLabel="Back to IELTS"
        onExit={() => void leave(onExit)}
        title={`${book.label}, Test ${test.test}`}
        sub={`Speaking · ${part === 0 ? 'All Parts' : `Part ${part}`}`}
        badge={`Card ${index + 1} of ${deck.length}`}
      >
        <button onClick={() => cardsDialog.current?.showModal()}>Cards</button>
        {canPlay && <button onClick={() => voiceDialog.current?.showModal()}>Voice</button>}
      </FocusBar>
      <div className="speak-stage">
        <h2 className="speak-where">Part {card.part}</h2>
        <section className="speak-window" aria-label="Speaking Card">
          <p className="speak-number">{card.part === 2 ? 'Cue Card' : `Question ${number} of ${samePart.length}`}</p>
          <div className="speak-q">
            {revealed ? (
              <div className="speak-text-block" onClick={twice}>
                {card.part !== 2 && card.topic && <p className="speak-category">{card.topic}</p>}
                <p className="speak-question">{card.text}</p>
                {card.say && (
                  <div className="speak-cue">
                    <p className="speak-say">You should say:</p>
                    <ul>
                      {card.say.map(s => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                    <p className="speak-closing">{card.closing}</p>
                  </div>
                )}
              </div>
            ) : (
              <div
                className="speak-mask"
                role="button"
                tabIndex={0}
                aria-label="Reveal Question"
                title={touch ? 'Double-tap to reveal' : 'Double-click to reveal'}
                onClick={twice}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    reveal();
                  }
                }}
              >
                <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true">
                  <path
                    d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                  <path d="M4 4l16 16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                <span className="speak-cover-hint" aria-hidden="true">
                  {touch ? 'Double-Tap to Reveal' : 'Double-Click to Reveal'}
                </span>
              </div>
            )}
          </div>
        </section>

        <section className="speak-panel" aria-label="Recording" aria-live="polite">
          {rec.error && (
            <div className="error" role="alert">
              <p>{rec.error}</p>
            </div>
          )}
          {problem && (
            <div className="error" role="alert">
              <p>{problem}</p>
            </div>
          )}
          <div className="speak-controls">
            <Round
              label={playing ? 'Stop Playing' : 'Play Question'}
              icon={<Speaker />}
              onClick={playing ? stopPlaying : hear}
              disabled={!canPlay}
              pressed={playing}
            />
            <div className="speak-slot">
              {phase === 'ready' &&
                (card.part === 2 ? (
                  <Round label="Start Preparing" icon={<Stopwatch />} onClick={() => void beginPrep()} />
                ) : (
                  <Round label="Record Answer" icon={<Dot />} tone="record" onClick={() => void beginRecording()} />
                ))}
              {phase === 'preparing' && (
                <>
                  <Round label="Start Speaking" icon={<Dot />} tone="record" onClick={() => void beginRecording()} />
                  <div className="speak-clock" role="timer" aria-label="Time remaining">
                    <strong>{clock(left)}</strong>
                    <span>to prepare</span>
                  </div>
                </>
              )}
              {phase === 'recording' && (
                <>
                  <Round label="Stop Recording" icon={<Square />} tone="record" onClick={() => void finish()} />
                  <div className="speak-clock recording" role="timer" aria-label="Time remaining">
                    <strong>{clock(left)}</strong>
                    <span>left</span>
                  </div>
                </>
              )}
              {phase === 'review' && <Round label="Record Again" icon={<Dot />} tone="record" onClick={() => void begin()} />}
            </div>
          </div>
          {!canPlay && <p className="hint">This browser has no English voice to read the question. You can still reveal it and record.</p>}
          {phase === 'ready' && card.part === 2 && (
            <button className="text-button" onClick={() => void beginRecording()}>
              Record Without Preparing
            </button>
          )}
          {phase === 'preparing' && (
            <label className="speak-notes">
              <span className="field-label">Notes (Not Saved)</span>
              <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Jot down a few words to help you." />
            </label>
          )}
          {phase === 'review' && heard && (
            <>
              <ReplayWithTranscript
                key={heard.url}
                id={unsaved ? undefined : key}
                url={heard.url}
                seconds={heard.seconds}
                onDelete={() => (unsaved ? discard() : void remove())}
              />
              {unsaved && (
                <div className="speak-actions">
                  <button className="primary" onClick={() => void persist(unsaved)}>
                    Try Saving Again
                  </button>
                  <button onClick={discard}>Discard Recording</button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <footer className="speak-foot">
        <nav className="speak-nav" aria-label="Questions">
          <button disabled={index === 0 || phase === 'preparing'} onClick={() => go(-1)} aria-label="← Previous Question">
            ← Previous<span className="speak-nav-q"> Question</span>
          </button>
          <p className="hint speak-keys">Keys: P plays, R reveals, S records or stops, arrows move.</p>
          <button
            className="primary"
            disabled={index === deck.length - 1 || phase === 'preparing'}
            onClick={() => go(1)}
            aria-label="Next Question →"
          >
            Next<span className="speak-nav-q"> Question</span> →
          </button>
        </nav>
      </footer>

      <dialog ref={cardsDialog} className="speak-dialog" aria-label="Cards">
        <div className="speak-dialog-head">
          <h2>Cards</h2>
          <button className="speak-close" onClick={() => cardsDialog.current?.close()} aria-label="Close">
            <Close />
          </button>
        </div>
        <SpeakingLibrary cards={deck} taken={taken} current={card.id} onPick={pick} />
        <SaveRecordings book={book} test={test} />
      </dialog>
      <dialog ref={voiceDialog} className="speak-dialog" aria-label="Examiner Voice">
        <div className="speak-dialog-head">
          <h2>Examiner Voice</h2>
          <button className="speak-close" onClick={() => voiceDialog.current?.close()} aria-label="Close">
            <Close />
          </button>
        </div>
        <div className="speak-settings">
          <VoiceSettings v={voiceChoice} sampling={sampling} say={say} sample={sample} id="speak-voice" />
          <div className="speak-setting">
            <span>Sounds</span>
            <Switch label="Sounds" on={sounds === 'on'} onChange={on => setSounds(on ? 'on' : 'off')} />
          </div>
        </div>
      </dialog>
    </div>
  );
}
