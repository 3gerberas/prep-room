import { useEffect, useState } from 'react';

/** The examiner is a recorded voice (clips made on this Mac, `playClip`); the browser's own text-to-speech reads a card that has no clip. Its voices depend on the computer. */
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** English voices the browser offers, British first; the list fills in a moment after the page opens. */
export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, set] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!canSpeak()) return;
    const read = () =>
      set(
        speechSynthesis
          .getVoices()
          .filter(v => /^en\b/i.test(v.lang))
          .sort((a, b) => Number(/^en-GB/i.test(b.lang)) - Number(/^en-GB/i.test(a.lang)) || a.name.localeCompare(b.name)),
      );
    read();
    speechSynthesis.addEventListener('voiceschanged', read);
    return () => speechSynthesis.removeEventListener('voiceschanged', read);
  }, []);
  return voices;
}

/** Reads the text aloud, a line at a time (a long utterance can cut out in Chromium), and calls `done` when the last line ends or the speech is cancelled. */
let reading = 0; // which reading is current: a reading that was cancelled or replaced never calls its `done`
export function speak(text: string, voice: SpeechSynthesisVoice | undefined, rate: number, done: () => void) {
  stopSpeaking();
  const mine = reading,
    finished = () => {
      if (mine === reading) done();
    };
  const lines = text
    .replace(/[[\]]/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
  lines.forEach((line, i) => {
    const u = new SpeechSynthesisUtterance(line);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    } else u.lang = 'en-GB';
    u.rate = rate;
    if (i === lines.length - 1) {
      u.onend = finished;
      u.onerror = finished;
    }
    speechSynthesis.speak(u);
  });
  if (!lines.length) finished();
}
export const stopSpeaking = () => {
  reading++;
  player?.pause();
  player = null;
  if (canSpeak()) speechSynthesis.cancel();
};

let player: HTMLAudioElement | null = null;
const clips = new Map<string, Promise<string>>(); // a clip is fetched whole once (a few dozen kilobytes) and kept, so a later play is at once and the offline copy never meets a byte-range request
const load = (url: string) => {
  let clip = clips.get(url);
  if (!clip) {
    clip = fetch(url)
      .then(r => {
        if (!r.ok) throw Error(`HTTP ${r.status}`);
        return r.blob();
      })
      .then(b => URL.createObjectURL(b));
    clips.set(url, clip);
    clip.catch(() => clips.delete(url));
  }
  return clip;
};
/** One audio element plays every clip. Safari and WebKit let an element play only once a click has started it, and a clip begins seconds after the click (after the countdown, after the fetch), so a new element per clip was refused. */
let voiceElement: HTMLAudioElement | null = null;
const element = () => (voiceElement ??= new Audio());
const SILENCE = (() => {
  const n = 800,
    b = new Uint8Array(44 + n),
    v = new DataView(b.buffer),
    text = (at: number, t: string) => [...t].forEach((c, i) => (b[at + i] = c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  text(36, 'data');
  v.setUint32(40, n, true);
  b.fill(128, 44);
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...b))}`;
})();
/** Call from a click (Start Timed Test): the shared element plays a moment of silence, which lets it play the examiner's clips later without another click. */
export function unlockAudio() {
  const a = element();
  a.onended = a.onerror = null;
  a.src = SILENCE;
  void a.play().catch(() => undefined);
}
/** Plays a recorded clip at the speed asked (the pitch stays), and calls `done` when it ends or `failed` when it cannot play; a clip that was stopped or replaced calls neither. */
export function playClip(url: string, rate: number, done: () => void, failed: () => void) {
  stopSpeaking();
  const mine = reading,
    once = (fn: () => void) => {
      if (mine === reading) fn();
    };
  load(url)
    .then(src => {
      if (mine !== reading) return;
      const audio = element();
      audio.src = src;
      audio.playbackRate = rate;
      audio.preservesPitch = true;
      audio.onended = () => once(done);
      audio.onerror = () => once(failed);
      player = audio;
      return audio.play();
    })
    .catch(() => once(failed));
}
/** What the examiner says: the recorded clip when there is one, or the text in the browser's voice (or, with no voice at all, nothing, and `done` at once). */
export function sayAloud(
  text: string,
  clip: string | undefined,
  voice: SpeechSynthesisVoice | undefined,
  rate: number,
  done: () => void,
  clipFailed?: () => void,
) {
  const browser = () => (canSpeak() ? speak(text, voice, rate, done) : done());
  if (clip)
    playClip(clip, rate, done, () => {
      clipFailed?.();
      browser();
    });
  else browser();
}
