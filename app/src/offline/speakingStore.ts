import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';

/**
 * Saves Speaking recordings to this computer (2026-11-24, the user: "save the answer of my Speaking test back to system"). The recordings live in the browser's own storage; the
 * Speaking window's Save Recordings to This Mac button sends each one here, and it is written beside the app, in `speaking-recordings/` (`GRE_SPEAKING_DIR` moves the folder, for
 * tests): the audio as it was recorded, and a small `.json` with its question, so the transcription tool (`tools/data/transcribe_speaking.py`) needs nothing else. Only this
 * computer's own page may save, only audio and its `.json`, under a plain file name, at most 60 MB. Nothing leaves this computer.
 */
export const SAVE_PREFIX = '/speaking-save/';
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.(webm|ogg|m4a|mp4|wav|json)$/;
const LOCAL = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
export const MAX_BYTES = 60_000_000;

/** The plain file name a request names, or null for anything else (a path that tries to leave the folder, a strange name or type). */
export function savedName(url: string): string | null {
  const path = url.split('?')[0];
  if (!path.startsWith(SAVE_PREFIX)) return null;
  const name = decodeURIComponent(path.slice(SAVE_PREFIX.length));
  return NAME.test(name) && !name.includes('..') ? name : null;
}

/** Whether a request comes from this computer's own page: from the machine itself, to its own name, from the app (not from another site). */
export function fromThisComputer(req: Pick<IncomingMessage, 'headers' | 'socket'>): boolean {
  const host = (req.headers.host ?? '').replace(/:\d+$/, ''),
    site = req.headers['sec-fetch-site'];
  return (
    LOCAL.includes(req.socket.remoteAddress ?? '') &&
    ['localhost', '127.0.0.1', '[::1]'].includes(host) &&
    (!site || site === 'same-origin')
  );
}

export function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((ok, no) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (part: Buffer) => {
      size += part.length;
      if (size > MAX_BYTES) {
        no(Error('too large'));
        req.destroy();
      } else parts.push(part);
    });
    req.on('end', () => ok(Buffer.concat(parts)));
    req.on('error', no);
  });
}

export function speakingStore(root: string): Plugin {
  const handler: Connect.NextHandleFunction = (req, res: ServerResponse, next) => {
    const url = req.url ?? '';
    if (!url.startsWith(SAVE_PREFIX)) return next();
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    const name = savedName(url);
    if (req.method !== 'POST' || !name) return send(400, { error: 'That is not a recording this page can save.' });
    if (!fromThisComputer(req)) return send(403, { error: 'Recordings can be saved only from this computer.' });
    const folder = process.env.GRE_SPEAKING_DIR || resolve(root, 'speaking-recordings');
    readBody(req).then(
      body => {
        mkdirSync(folder, { recursive: true });
        writeFileSync(resolve(folder, name), body);
        send(200, { saved: name });
      },
      e => send((e as Error).message === 'too large' ? 413 : 500, { error: 'The recording could not be saved.' }),
    );
  };
  return {
    name: 'gre-speaking-store',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}
