import React, { useEffect, useRef, useState } from 'react';
import type { IeltsBook, ListeningTest } from '../../content/ielts';
import { questionsOf } from '../../engine/ielts';
import { CHECK_SECONDS, listeningSteps } from '../../engine/listening';
import type { IeltsSession } from '../../engine/ieltsSessions';
import { clock } from '../../engine/speaking';
import type { SaveState } from '../../storage/attempts';
import { TimerClock } from '../../components/TimerClock';
import { IeltsReading, type ListeningApi } from './IeltsReading';
import { PartPlayer, Transcript, WholeRecording } from './ListeningPane';

/**
 * IELTS Listening: the Reading screen with the recording in place of the passage. A part is practised with its own player (pause, seek, back 10 seconds);
 * the whole recording is the test: it plays once, the screen follows it from part to part, then 2 minutes to check, and the test is submitted when they end.
 * A part that begins while you are typing an answer waits until you leave the box (so the box is not taken away mid-word), and is dropped if you have
 * moved to another part yourself by then.
 * Once submitted, the audioscript of the part on screen takes the recording's place.
 */
export function IeltsListening({
  book,
  test,
  session,
  saveState,
  update,
  onRetry,
  onExit,
}: {
  book: IeltsBook;
  test: ListeningTest;
  session: IeltsSession;
  saveState: SaveState;
  update: (s: IeltsSession) => void;
  onRetry: () => void;
  onExit: () => void;
}) {
  const whole = session.part === 0,
    api = useRef<ListeningApi | null>(null),
    steps = listeningSteps(book.listeningAudio[test.test], session.part as 0 | 1 | 2 | 3 | 4);
  const [began, setBegan] = useState(false),
    [endsAt, setEndsAt] = useState<number | null>(null),
    [tick, setTick] = useState(Date.now());
  const left = endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - tick) / 1000)),
    counting = left > 0,
    submitted = session.status === 'submitted';
  useEffect(() => {
    if (endsAt === null || !counting) return;
    const timer = setInterval(() => setTick(Date.now()), 250);
    return () => clearInterval(timer);
  }, [endsAt, counting]);
  useEffect(() => {
    if (endsAt !== null && left === 0 && !submitted) api.current?.finish();
  }, [endsAt, left, submitted]); // the check time is over: the test is submitted
  useEffect(() => {
    if (whole && !submitted && session.deadline !== null && !began) api.current?.finish();
  }, []); // found unfinished after its recording began (Back, a reload): the recording cannot restart, so the test ends
  const total = steps.reduce((n, s) => n + s.seconds, 0) + CHECK_SECONDS;
  const now = useRef(session.current);
  now.current = session.current;
  const partOf = (q: number) => test.passages.find(p => questionsOf(p).some(x => x.number === q))!.number;
  const held = useRef<{ to: number; from: number } | null>(null);
  const follow = (n: number) => {
    if (typing()) held.current = { to: firstOf(n), from: partOf(now.current) };
    else {
      held.current = null;
      api.current?.go(firstOf(n));
    }
  };
  useEffect(() => {
    // leaving the box lets a held part change happen, unless you moved to another part meanwhile
    const release = () =>
      setTimeout(() => {
        const h = held.current;
        if (!h || typing()) return;
        held.current = null;
        if (partOf(now.current) === h.from) api.current?.go(h.to);
      });
    document.addEventListener('focusout', release);
    return () => document.removeEventListener('focusout', release);
  }, []);
  const hear = () => {
    if (!began) {
      setBegan(true);
      api.current?.begin(Math.ceil(total));
    }
  };
  const firstOf = (part: number) => questionsOf(test.passages.find(p => p.number === part)!)[0].number;
  const part = test.passages.find(p => p.number === session.part) ?? test.passages[0];
  return (
    <IeltsReading
      book={book}
      test={test}
      passage={part}
      session={session}
      saveState={saveState}
      update={update}
      onRetry={onRetry}
      onExit={onExit}
      listening={{
        api,
        endsOnLeave: whole && began && !submitted,
        clock: endsAt !== null && counting && !submitted ? <TimerClock left={left} text={clock(left)} /> : null,
        pane: (shown, done) =>
          done ? (
            <Transcript
              part={shown as (typeof test.passages)[number]}
              copy={test.copy}
              step={steps.find(s => s.label === `Part ${shown.number}`)}
            />
          ) : whole ? (
            <WholeRecording
              steps={steps}
              checking={endsAt !== null && counting}
              timeUp={endsAt !== null && !counting}
              onPart={follow}
              onBegan={hear}
              onEnded={() => {
                setEndsAt(Date.now() + CHECK_SECONDS * 1000);
                setTick(Date.now());
              }}
            />
          ) : (
            <PartPlayer part={shown} step={steps[0]} />
          ),
      }}
    />
  );
}

/** Whether you are typing an answer: a word box or an open answer list has the focus. */
const typing = () =>
  !!document.activeElement?.closest(
    '.ielts-reading input:not([type="radio"]):not([type="checkbox"]), .ielts-reading textarea, .ielts-reading [role="listbox"]',
  );
