import { useEffect, useMemo, useRef, useState } from 'react';
import { readWords, saveWords } from '../../storage/recordings';
import { wordAt } from '../../engine/listeningWords';
import { figuresOf, shownWords, type HeardWord } from '../../engine/speakingTranscript';

/** The Timed Test's Transcribe All sends this; every answer that has no transcript yet then asks for one. */
export const TRANSCRIBE_ALL = 'speaking-transcribe-all';
const NO_LAUNCHER = 'Transcribing needs the Mac’s launcher: start offline.command and open the app from it.';
const IN_GAP = 0.4; // seconds after a word ends before it stops being the one underlined (a pause underlines nothing)

async function transcribe(blob: Blob): Promise<HeardWord[]> {
  let reply: Response;
  try {
    reply = await fetch('/speaking-transcribe', { method: 'POST', body: blob, headers: { 'content-type': blob.type || 'audio/webm' } });
  } catch {
    throw Error(NO_LAUNCHER);
  }
  if (reply.status === 404) throw Error(NO_LAUNCHER);
  const body = (await reply.json().catch(() => null)) as { words?: HeardWord[]; error?: string } | null;
  if (!reply.ok || !body?.words) throw Error(body?.error ?? 'The answer could not be transcribed.');
  return body.words;
}

/**
 * A Speaking answer's transcript (2026-11-24, the user): the button in the replay player sends the recording to the launcher's speech model on this Mac and the words come back
 * a few seconds later. It is kept with the saved recording (`id`; none for a recording that could not be saved). The audio being replayed (`url`) is the one transcribed, and a saved
 * transcript is shown only when it belongs to exactly that audio, because the screen shows a new recording a moment before it is saved.
 */
export function useTranscript(id: string | undefined, url: string) {
  const [words, setWords] = useState<HeardWord[] | null>(null),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState('');
  useEffect(() => {
    let current = true;
    if (id)
      fetch(url)
        .then(r => r.blob())
        .then(b => readWords(id, b.size))
        .then(w => {
          if (current && w) setWords(w);
        })
        .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [id, url]);
  const run = async () => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      const blob = await (await fetch(url)).blob(),
        heard = await transcribe(blob);
      setWords(heard);
      if (id) void saveWords(id, heard, blob.size).catch(() => undefined);
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  };
  useEffect(() => {
    const all = () => {
      if (!words) void run();
    };
    window.addEventListener(TRANSCRIBE_ALL, all);
    return () => window.removeEventListener(TRANSCRIBE_ALL, all);
  });
  return { words, busy, problem, run };
}

/**
 * The words under the player. They follow the recording as it plays, as the Listening review's audioscript does: the word being said is underlined, and a click on any word plays
 * from there. Fillers, a word said twice, long pauses and words the model was unsure of are marked.
 */
export function AnswerTranscript({
  words,
  busy,
  problem,
  audio,
}: {
  words: HeardWord[] | null;
  busy: boolean;
  problem: string;
  audio: React.RefObject<HTMLAudioElement | null>;
}) {
  const shown = useMemo(() => (words ? shownWords(words) : []), [words]),
    els = useRef<(HTMLButtonElement | null)[]>([]),
    at = useRef(-1);
  useEffect(() => {
    const a = audio.current;
    if (!a || !words?.length) return;
    const starts = words.map(w => w.s);
    const mark = (to: number) => {
      if (to === at.current) return;
      els.current[at.current]?.classList.remove('now');
      at.current = to;
      els.current[to]?.classList.add('now');
    };
    let frame = 0;
    const show = () => {
      const i = wordAt(starts, a.currentTime);
      mark(i >= 0 && a.currentTime <= words[i].e + IN_GAP ? i : -1);
    };
    const loop = () => {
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
    a.addEventListener('play', run);
    a.addEventListener('pause', halt);
    a.addEventListener('ended', halt);
    a.addEventListener('seeked', show);
    if (!a.paused) run();
    else show();
    return () => {
      cancelAnimationFrame(frame);
      a.removeEventListener('play', run);
      a.removeEventListener('pause', halt);
      a.removeEventListener('ended', halt);
      a.removeEventListener('seeked', show);
      els.current[at.current]?.classList.remove('now');
      at.current = -1;
    };
  }, [words, audio]);
  const play = (to: number) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = to;
    void a.play().catch(() => undefined);
  };
  if (!words && !busy && !problem) return null;
  return (
    <div className="answer-transcript">
      {busy && (
        <p className="hint" role="status">
          Listening to Your Answer…
        </p>
      )}
      {words && (
        <>
          {words.length > 0 && (
            <p className="at-text" aria-label="Transcript">
              {shown.map((w, i) => (
                <span key={i}>
                  {w.pauseBefore !== undefined && <span className="at-pause">[pause {w.pauseBefore.toFixed(1)} s] </span>}
                  <button
                    type="button"
                    ref={el => {
                      els.current[i] = el;
                    }}
                    className={`at-w${w.marks.map(m => ` at-${m}`).join('')}`}
                    onClick={() => play(w.start)}
                    title={w.unsure !== undefined ? `The model was ${Math.round(w.unsure * 100)}% unsure of this word` : undefined}
                  >
                    {w.text}
                  </button>{' '}
                </span>
              ))}
            </p>
          )}
          <p className="hint">{figuresOf(words)}</p>
        </>
      )}
      {problem && (
        <p className="hint error-text" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
