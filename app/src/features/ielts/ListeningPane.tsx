import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { IeltsPassage, ListeningPart } from '../../content/ielts';
import type { Step } from '../../engine/listening';
import { fits, linesOf, wordAt, type Line, type WordTimes } from '../../engine/listeningWords';
import { clock } from '../../engine/speaking';
import { RecordingPlayer } from './RecordingPlayer';

export const UNREACHABLE =
  'The recording cannot be reached. Listening needs the app to be running from offline.command (or the development server) on this Mac.';

/** The timing of this part's audioscript, if the launcher has it (`part-N.words.json` beside the recording); none, or a file made for other text, gives the plain audioscript. */
function useWordTimes(url: string | undefined, transcript: ListeningPart['transcript']): WordTimes | null {
  const [times, setTimes] = useState<WordTimes | null>(null);
  useEffect(() => {
    setTimes(null);
    if (!url) return;
    const stop = new AbortController();
    fetch(url.replace(/\.ogg$/, '.words.json'), { signal: stop.signal })
      .then(r => (r.ok ? r.json() : null))
      .then(j => {
        if (fits(j, transcript)) setTimes(j);
      })
      .catch(() => undefined);
    return () => stop.abort();
  }, [url, transcript]);
  return times;
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A part's audioscript after the test: who speaks, and a small number where the recording gives the answer to that question (an audioscript that is not Cambridge's own, `copy`,
 * marks none and says it is not Cambridge's). With the recording (`step`) it has the player above it, and where the launcher has the part's word timing the word being
 * said is underlined as the recording plays (the page follows it, a click on a word plays from there), with the narrator's spoken instructions, written by a speech recogniser, in grey.
 */
export function Transcript({ part, copy, step }: { part: ListeningPart; copy?: boolean; step?: Step }) {
  const times = useWordTimes(step?.url, part.transcript),
    lines = useMemo(() => linesOf(part.transcript, times), [part.transcript, times]);
  const proof = part.transcript.some(t => t.text.includes('**'));
  const audio = useRef<HTMLAudioElement>(null),
    els = useRef<(HTMLElement | null)[]>([]),
    now = useRef(-1),
    userScrolled = useRef(0),
    [problem, setProblem] = useState('');
  const starts = useMemo(() => (times ? lines.flatMap(l => l.starts) : []), [times, lines]);
  useEffect(() => {
    const a = audio.current;
    if (!a || !starts.length) return;
    const host = els.current[0]?.closest<HTMLElement>('.desk-passage') ?? null;
    const mark = (to: number) => {
      if (to === now.current) return;
      els.current[now.current]?.classList.remove('now');
      now.current = to;
      const el = els.current[to];
      if (!el) return;
      el.classList.add('now');
      if (!host || Date.now() - userScrolled.current < 4000) return; // a reader who scrolled the page away is left alone for a few seconds
      const box = host.getBoundingClientRect(),
        at = el.getBoundingClientRect();
      if (at.top < box.top + 70 || at.bottom > box.bottom - 70)
        host.scrollBy({ top: at.top - box.top - box.height * 0.35, behavior: reduced() ? 'auto' : 'smooth' });
    };
    let frame = 0;
    const quiet = (t: number) => times?.silent?.some(g => t >= g.from && t < g.to) ?? false; // no sound there: nothing is being said, so nothing is underlined
    const show = () => mark(quiet(a.currentTime) ? -1 : wordAt(starts, a.currentTime)),
      loop = () => {
        show();
        frame = requestAnimationFrame(loop);
      };
    const run = () => {
        cancelAnimationFrame(frame);
        loop();
      },
      halt = () => {
        cancelAnimationFrame(frame);
        show();
      };
    const touched = () => {
      userScrolled.current = Date.now();
    };
    a.addEventListener('play', run);
    a.addEventListener('pause', halt);
    a.addEventListener('ended', halt);
    a.addEventListener('seeked', show);
    for (const e of ['wheel', 'touchmove', 'keydown']) host?.addEventListener(e, touched, { passive: true });
    if (!a.paused) run();
    else show();
    return () => {
      cancelAnimationFrame(frame);
      a.removeEventListener('play', run);
      a.removeEventListener('pause', halt);
      a.removeEventListener('ended', halt);
      a.removeEventListener('seeked', show);
      for (const e of ['wheel', 'touchmove', 'keydown']) host?.removeEventListener(e, touched);
      els.current[now.current]?.classList.remove('now');
      now.current = -1;
    };
  }, [starts, times]);
  const playFrom = (at: number) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = at;
    void a.play().catch(() => undefined);
  };
  const body = (line: Line, key: number) => {
    let word = line.offset,
      bold = !!line.bold; // `**` stuck to a word opens or closes the book's underlined proof, which is shown bold
    return line.text.split(/\{(\d+)\}/).map((piece, k) =>
      k % 2 === 0 ? (
        piece.split(/(\s+)/).map((tok, m) => {
          if (!tok || /^\s+$/.test(tok)) return tok;
          let text = tok;
          if (text.startsWith('**')) {
            bold = true;
            text = text.slice(2);
          }
          const strong = bold;
          if (text.endsWith('**')) {
            bold = false;
            text = text.slice(0, -2);
          }
          const i = word++,
            at = starts[i],
            cls = strong ? 'tx-proof' : undefined;
          return times ? (
            <span
              key={`${key}-${k}-${m}`}
              className={`tx-w${strong ? ' tx-proof' : ''}`}
              ref={el => {
                els.current[i] = el;
              }}
              onClick={() => playFrom(at)}
            >
              {text}
            </span>
          ) : strong ? (
            <span key={`${key}-${k}-${m}`} className={cls}>
              {text}
            </span>
          ) : (
            text
          );
        })
      ) : (
        <span key={k} className="tx-mark" title={`The answer to question ${piece} is heard here`}>
          <span className="sr-only">Question </span>
          {piece}
        </span>
      ),
    );
  };
  return (
    <section className="transcript" aria-label="Audioscript">
      {step && (
        <>
          <p className="passage-kicker">Listening · {step.label}</p>
          {problem && (
            <div className="error" role="alert">
              <p>{problem}</p>
            </div>
          )}
          <RecordingPlayer
            key={step.url}
            url={step.url}
            seconds={step.seconds}
            name={`${step.label} recording`}
            rewind
            audioRef={audio}
            onError={() => setProblem(UNREACHABLE)}
            onPlaying={() => setProblem('')}
          />
        </>
      )}
      <h3>Audioscript</h3>
      <p className="transcript-note">
        {copy ? 'Not from Cambridge.' : 'From the book. A number marks where the answer to that question is heard.'}
        {proof && ' Bold words are what the book underlines as the proof of an answer.'}
        {times && (
          <>
            {' '}
            The underline follows the recording and can drift a little; click a word to play from there.
            {times.narrator.length > 0 && (
              <>
                {' '}
                Grey lines are the narrator&rsquo;s instructions: not in the book, but written from the recording by a speech recogniser, so
                they may have small errors.
              </>
            )}
          </>
        )}
      </p>
      {times?.silent?.map(g => (
        <p key={g.from} className="transcript-note">
          This recording has no sound from {clock(g.from)} to {clock(g.to)}, so the audioscript lines that belong there cannot be followed.
        </p>
      ))}
      {lines.map((line, i) => (
        <p key={i} className={`tx${line.narrator ? ' tx-narrator' : ''}`}>
          {line.speaker && <b className="tx-speaker">{line.speaker}:</b>} {body(line, i)}
        </p>
      ))}
    </section>
  );
}

/** Practice: one part's recording with pause, a seek bar and a button that goes back 10 seconds. */
export function PartPlayer({ part, step }: { part: IeltsPassage; step: Step }) {
  const [problem, setProblem] = useState('');
  return (
    <>
      <p className="passage-kicker">Listening · Part {part.number}</p>
      {problem && (
        <div className="error" role="alert">
          <p>{problem}</p>
        </div>
      )}
      <RecordingPlayer
        url={step.url}
        seconds={step.seconds}
        name={`Part ${part.number} recording`}
        rewind
        onError={() => setProblem(UNREACHABLE)}
        onPlaying={() => setProblem('')}
      />
      <p className="hint">Pause, rewind and replay as often as you like. Your answers are marked when you submit.</p>
    </>
  );
}

/**
 * Test mode: one Start, then the introduction and the four parts play once, in order, with no pause and no seeking. `onPart(n)` says a part has begun (the
 * screen moves to its questions), `onBegan` that sound is really playing (from then on leaving ends the test), `onEnded` that the last part is over (the check time begins).
 */
export function WholeRecording({
  steps,
  checking,
  timeUp,
  onPart,
  onBegan,
  onEnded,
}: {
  steps: Step[];
  checking: boolean;
  timeUp: boolean;
  onPart: (part: number) => void;
  onBegan: () => void;
  onEnded: () => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false),
    [index, setIndex] = useState(0),
    [now, setNow] = useState(0),
    [problem, setProblem] = useState(''),
    [begun, setBegun] = useState(false);
  const resumable = begun && (index > 0 || now > 0); // a failure at the very start just offers Start again
  useEffect(() => {
    if (playing)
      void audio.current?.play().catch(() => {
        setProblem(UNREACHABLE);
        setPlaying(false);
      });
  }, [playing, index]);
  useEffect(() => {
    if (playing && index > 0) onPart(index);
  }, [index]); // only when a new part begins, not when a stopped recording is resumed
  const ended = () => {
    if (index < steps.length - 1) {
      setIndex(index + 1);
      setNow(0);
    } else {
      setPlaying(false);
      onEnded();
    }
  };
  const step = steps[index],
    over = checking || timeUp;
  const heading = over ? (timeUp ? 'Finished' : 'Check Your Answers') : playing ? step.label : 'Whole Recording';
  return (
    <>
      <p className="passage-kicker">Listening · Whole Recording</p>
      <h2 className="listen-heading">{heading}</h2>
      {problem && (
        <div className="error" role="alert">
          <p>{problem}</p>
        </div>
      )}
      {!playing && !over && (
        <>
          <p className="hint">
            {resumable
              ? `The recording stopped during ${step.label}. Resume it to carry on from where it stopped.`
              : 'The recording plays once, with no pause, as on the test: the introduction, then Part 1 to Part 4. After it you have 2 minutes to check your answers. You can read the questions now.'}
          </p>
          <button
            className="primary"
            onClick={() => {
              setProblem('');
              setBegun(true);
              setPlaying(true);
            }}
          >
            {resumable ? 'Resume Recording' : 'Start Recording'}
          </button>
        </>
      )}
      {playing && (
        <>
          <div
            className="listen-meter"
            role="progressbar"
            aria-label={`${step.label} progress`}
            aria-valuemin={0}
            aria-valuemax={Math.round(step.seconds)}
            aria-valuenow={Math.round(now)}
          >
            <span style={{ width: `${Math.min(100, (now / Math.max(step.seconds, 1)) * 100)}%` }} />
          </div>
          <p className="listen-where">
            {index === 0 ? 'Introduction' : `Part ${index} of 4`} · {clock(now)}
          </p>
        </>
      )}
      {checking && (
        <p className="hint">
          The recording has finished. Use these 2 minutes to check your answers; the test is submitted when the time is up.
        </p>
      )}
      {timeUp && <p className="hint">Time is up.</p>}
      <audio
        ref={audio}
        src={step.url}
        preload="auto"
        onTimeUpdate={e => setNow((e.target as HTMLAudioElement).currentTime)}
        onEnded={ended}
        onPlaying={onBegan}
        onPause={e => {
          if (playing && !problem && !e.currentTarget.ended) void e.currentTarget.play().catch(() => undefined);
        }} // a media key or headset button cannot pause the test
        onError={() => {
          setProblem(UNREACHABLE);
          setPlaying(false);
        }}
      />
    </>
  );
}
