import { useRef } from 'react';
import { RecordingPlayer } from './RecordingPlayer';
import { AnswerTranscript, useTranscript } from './AnswerTranscript';

const Lines = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M5 7h14M5 12h14M5 17h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const Again = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M19 12a7 7 0 1 1-2.2-5.1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path d="M19.5 3.5v4.6h-4.6z" fill="currentColor" />
  </svg>
);

/**
 * A Speaking answer's replay with its transcript under it. The button that makes the transcript is part of the player, beside the delete button: the lines icon to transcribe, the
 * round arrow to do it again. `id` is the saved take (left out for a recording that could not be saved, which has no transcript to keep).
 */
export function ReplayWithTranscript({ id, url, seconds, onDelete }: { id?: string; url: string; seconds: number; onDelete?: () => void }) {
  const audio = useRef<HTMLAudioElement>(null),
    { words, busy, problem, run } = useTranscript(id, url),
    label = busy ? 'Listening to Your Answer' : words ? 'Transcribe Again' : 'Transcribe Answer';
  const action = (
    <button className={`speak-tool${busy ? ' busy' : ''}`} onClick={() => void run()} disabled={busy} aria-label={label} title={label}>
      {words ? <Again /> : <Lines />}
    </button>
  );
  return (
    <>
      <RecordingPlayer url={url} seconds={seconds} onDelete={onDelete} audioRef={audio} action={action} />
      <AnswerTranscript words={words} busy={busy} problem={problem} audio={audio} />
    </>
  );
}
