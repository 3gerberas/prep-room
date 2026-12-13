import { createReadStream, existsSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream';
import { resolve } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

/** Where the Listening recordings are served: `/ielts-audio/<book>/test-N/intro.ogg` or `part-M.ogg`. They are read straight from `content/<book>/audio/` and never copied into the build, so the offline copy leaves them out. */
export const AUDIO_PREFIX = '/ielts-audio/';
const AUDIO_URL = /^\/ielts-audio\/(ielts-[a-z0-9-]+)\/(test-[1-4]\/(?:intro\.ogg|part-[1-4]\.(?:ogg|words\.json)))$/; // a part's recording, and the timing of its audioscript beside it
/** Where the Speaking examiner's clips are served: `/speaking-audio/<book>/<voice>/test-N/<card id>.ogg` (from `content/<book>/speaking-audio/`) and `/speaking-audio/voices/<voice>.ogg` (the samples, from `content/ielts-speaking-voices/`). Only the default voice is copied into the build, so the offline copy has that one. */
export const SPEAKING_PREFIX = '/speaking-audio/';
const CLIP_URL = /^\/speaking-audio\/(ielts-[a-z0-9-]+)\/([a-z]{2}_[a-z]+)\/(test-[1-4])\/(p1-\d+|p2|p3-\d+-\d+)\.ogg$/;
const SAMPLE_URL = /^\/speaking-audio\/voices\/([a-z]{2}_[a-z]+)\.ogg$/;

/** The file a request names in the library folder `content`, or null for anything else (an unknown book or name, a path that tries to leave the folder, a missing file). */
export function audioPath(content: string, url: string): string | null {
  const path = url.split('?')[0];
  const listening = AUDIO_URL.exec(path),
    clip = CLIP_URL.exec(path),
    sample = SAMPLE_URL.exec(path);
  const file = listening
    ? resolve(content, listening[1], 'audio', listening[2])
    : clip
      ? resolve(content, clip[1], 'speaking-audio', clip[2], clip[3], `${clip[4]}.ogg`)
      : sample
        ? resolve(content, 'ielts-speaking-voices', `${sample[1]}.ogg`)
        : null;
  return file && existsSync(file) ? file : null;
}

/** One byte range of a file `size` bytes long, from a `Range` header; null when the header cannot be satisfied. A browser seeks with these. */
export function byteRange(header: string | undefined, size: number): { start: number; end: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || (m[1] === '' && m[2] === '')) return null;
  if (m[1] === '') {
    const n = Number(m[2]);
    return n === 0 ? null : { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(m[1]),
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  return start > end || start >= size ? null : { start, end };
}

/** Connect-style middleware for the dev and preview servers, serving from the library folder `content`. */
export function audioMiddleware(content: string) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!(req.url ?? '').startsWith(AUDIO_PREFIX) && !(req.url ?? '').startsWith(SPEAKING_PREFIX)) return next();
    const file = audioPath(content, req.url!);
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.statusCode = 404;
      res.end();
      return;
    }
    const size = statSync(file).size,
      header = req.headers.range;
    const head = {
      'content-type': file.endsWith('.json') ? 'application/json' : 'audio/ogg',
      'accept-ranges': 'bytes',
      'cache-control': 'no-cache',
    };
    const range = header ? byteRange(header, size) : null;
    if (header && !range) {
      res.writeHead(416, { ...head, 'content-range': `bytes */${size}` });
      res.end();
      return;
    }
    if (range)
      res.writeHead(206, {
        ...head,
        'content-range': `bytes ${range.start}-${range.end}/${size}`,
        'content-length': range.end - range.start + 1,
      });
    else res.writeHead(200, { ...head, 'content-length': size });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    pipeline(createReadStream(file, range ?? undefined), res, () => undefined); // a browser drops a request whenever it seeks: the file is closed then, and a stream error never reaches the server
  };
}
