import React, { useRef, useState } from 'react';
import { clock } from '../../engine/speaking';

const Play = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
  </svg>
);
const Pause = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <rect x="6.5" y="5.5" width="3.8" height="13" rx="1" fill="currentColor" />
    <rect x="13.7" y="5.5" width="3.8" height="13" rx="1" fill="currentColor" />
  </svg>
);
const Back10 = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M12 5.5a7 7 0 1 1-6.6 4.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M12 2.5v6L7.8 5.5z" fill="currentColor" />
    <text x="12" y="15.5" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="currentColor">
      10
    </text>
  </svg>
);
const Cross = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/**
 * The replay of a recording: a play button, a thin track you can drag, the time, and a round X button that deletes it. It drives a hidden audio element,
 * because the browser's own bar cannot be styled to match the app. `seconds` is the length measured while recording (a recording made in the
 * browser often reports no length of its own until it has played through; Listening passes the part's real length). `audioRef` lets a screen follow the audio element (the review's live audioscript). When it is 0 the browser's own reading is used. `name` says what it plays ("Your recording" by default; Listening says
 * "Part 2 recording"), `rewind` adds a button that goes back 10 seconds, `onError` hears of a recording that cannot be reached and `onPlaying` of one that plays, `action` puts one more round button (a screen's own, such as Transcribe Answer) in the pill, before the delete button.
 */
export function RecordingPlayer({
  url,
  seconds,
  onDelete,
  name = 'Your recording',
  rewind,
  onError,
  onPlaying,
  audioRef,
  action,
}: {
  url: string;
  seconds: number;
  onDelete?: () => void;
  name?: string;
  rewind?: boolean;
  onError?: () => void;
  onPlaying?: () => void;
  audioRef?: React.RefObject<HTMLAudioElement | null>;
  action?: React.ReactNode;
}) {
  const own = useRef<HTMLAudioElement>(null),
    audio = audioRef ?? own,
    [playing, setPlaying] = useState(false),
    [now, setNow] = useState(0),
    [length, setLength] = useState(seconds);
  const total = Math.max(seconds > 0 ? seconds : length, 0.1),
    pct = Math.min(100, (now / total) * 100);
  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) a.pause();
    else void a.play().catch(() => setPlaying(false));
  }; // what the audio is doing, not what the button last showed: changing the recording under a playing one fires no pause event
  const loaded = () => {
    const a = audio.current;
    if (!a || seconds > 0) return; // a length we were given is the true one: WebKit guesses an Ogg file's length from its size (13:39 for an 8:28 part)
    if (Number.isFinite(a.duration)) {
      setLength(a.duration);
      return;
    }
    a.currentTime = 1e101; // a recording with no stored length: jumping to the end makes the browser work it out
    a.ontimeupdate = () => {
      a.ontimeupdate = null;
      if (Number.isFinite(a.duration)) setLength(a.duration);
      a.currentTime = 0;
    };
  };
  const back = () => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = Math.max(0, a.currentTime - 10);
    setNow(a.currentTime);
  };
  return (
    <div className="speak-player" role="group" aria-label={name}>
      <button className="speak-play" onClick={toggle} aria-label={playing ? 'Pause Recording' : 'Play Recording'}>
        {playing ? <Pause /> : <Play />}
      </button>
      {rewind && (
        <button className="speak-play speak-back" onClick={back} aria-label="Back 10 Seconds" title="Back 10 Seconds">
          <Back10 />
        </button>
      )}
      <input
        className="speak-seek"
        type="range"
        min={0}
        max={total}
        step={0.05}
        value={Math.min(now, total)}
        aria-label="Position in Recording"
        style={{ '--p': `${pct}%` } as React.CSSProperties}
        onChange={e => {
          const v = Number(e.target.value);
          if (audio.current) audio.current.currentTime = v;
          setNow(v);
        }}
      />
      <span className="speak-time" aria-hidden="true">
        {clock(now)} / {clock(total)}
      </span>
      {action}
      {onDelete && (
        <button className="speak-delete" onClick={onDelete} aria-label="Delete Recording" title="Delete Recording">
          <Cross />
        </button>
      )}
      <audio
        ref={audio}
        src={url}
        preload="metadata"
        onLoadedMetadata={loaded}
        onError={onError}
        onPlay={() => {
          setPlaying(true);
          onPlaying?.();
        }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={e => setNow((e.target as HTMLAudioElement).currentTime)}
        onEnded={() => {
          setPlaying(false);
          setNow(0);
          if (audio.current) audio.current.currentTime = 0;
        }}
      />
    </div>
  );
}
