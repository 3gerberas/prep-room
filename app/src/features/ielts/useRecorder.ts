import { useRef, useState } from 'react';

export interface Recording {
  blob: Blob;
  seconds: number;
}
/** How asking for the microphone ended: allowed, refused or unavailable, or cancelled because the caller moved on while it waited (not a failure). */
export type Opened = 'ready' | 'failed' | 'cancelled';

/**
 * Records the microphone with the browser's MediaRecorder. `prepare` asks for the microphone (so a Part 2 card can ask while you prepare, and
 * recording starts the instant the minute ends); `start` begins; `stop` returns the audio and releases the microphone.
 *
 * A request for the microphone lasts as long as the person takes over the browser's prompt, so it can be cancelled (`cancelPrepare`, `stop`,
 * `release`): a stream that arrives for a cancelled request is stopped at once and the caller is told 'cancelled'. Requests made while one is
 * waiting share it, and a `start` that a stop or a newer start has overtaken gives up. `start` can wait for a `lead` (a sound that must
 * finish first) once the microphone is open and before recording begins, so the sound is not in the take; leaving meanwhile cancels the start.
 */
export function useRecorder() {
  const stream = useRef<MediaStream | null>(null),
    recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]),
    startedAt = useRef(0);
  const asking = useRef(0),
    pending = useRef<Promise<Opened> | null>(null),
    gen = useRef(0);
  const [error, setError] = useState('');

  const cancelPrepare = () => {
    asking.current++;
    pending.current = null;
  };
  const release = () => {
    cancelPrepare();
    gen.current++;
    recorder.current = null;
    stream.current?.getTracks().forEach(t => t.stop());
    stream.current = null;
  };

  async function open(): Promise<Opened> {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('This browser cannot record audio.');
      return 'failed';
    }
    const mine = asking.current;
    try {
      const opened = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (asking.current !== mine) {
        opened.getTracks().forEach(t => t.stop());
        return 'cancelled';
      }
      stream.current = opened;
      setError('');
      return 'ready';
    } catch {
      if (asking.current !== mine) return 'cancelled';
      setError('The microphone is not available. Allow it for this page in the browser, then try again.');
      return 'failed';
    }
  }
  function prepare(): Promise<Opened> {
    if (stream.current) return Promise.resolve('ready');
    if (!pending.current) {
      const request: Promise<Opened> = open().finally(() => {
        if (pending.current === request) pending.current = null;
      });
      pending.current = request;
    }
    return pending.current;
  }
  async function start(lead?: () => Promise<void>): Promise<'started' | 'failed' | 'cancelled'> {
    const mine = ++gen.current;
    const opened = await prepare();
    if (opened !== 'ready') return opened;
    if (lead) await lead();
    if (gen.current !== mine) return 'cancelled';
    chunks.current = [];
    const r = new MediaRecorder(stream.current!);
    r.ondataavailable = e => {
      if (e.data.size) chunks.current.push(e.data);
    };
    recorder.current = r;
    startedAt.current = Date.now();
    r.start();
    return 'started';
  }
  function stop(): Promise<Recording | null> {
    gen.current++;
    cancelPrepare();
    const r = recorder.current;
    if (!r || r.state === 'inactive') {
      release();
      return Promise.resolve(null);
    }
    return new Promise(resolve => {
      r.onstop = () => {
        const seconds = (Date.now() - startedAt.current) / 1000;
        release();
        resolve({ blob: new Blob(chunks.current, { type: r.mimeType }), seconds });
      };
      r.stop();
    });
  }
  return { prepare, start, stop, release, cancelPrepare, error, clearError: () => setError('') };
}
