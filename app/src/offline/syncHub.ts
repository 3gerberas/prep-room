import type { Connect, Plugin } from 'vite';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomInt, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Library } from '../content/types';
import { MAX_BACKUP_BYTES, validateBackup } from '../engine/backup';
import { isMarker, mergeSync, SYNC_FAMILIES, type Marker, type SyncState } from '../engine/sync';

// The sync address of the launchers. One file on this computer holds the combined progress of every paired device;
// each device sends what it has and gets the combined result back. Nothing leaves the local network.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I/L, so the code is easy to type on a phone
const EMPTY: SyncState = { records: { attempts: [], exams: [], drills: [], essays: [], ielts: [], study: [] }, markers: [] };
const plain = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
export type Answer = { status: number; body: unknown };
const refuse = (status: number, error: string): Answer => ({ status, body: { error } });

/** Checks what a device sent the way a backup is checked, so a wrong or damaged request can never reach the file. */
function checked(input: unknown, library: Library): SyncState {
  const v = input as Partial<SyncState>,
    records = v?.records;
  if (!records || !Array.isArray(v.markers) || v.markers.length > 50_000 || !v.markers.every(isMarker))
    throw Error('The sync data is malformed.');
  const backup = validateBackup(
    {
      format: 'gre-studio-backup',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      datasetVersion: library.version,
      ...Object.fromEntries(SYNC_FAMILIES.map(f => [f, records[f]])),
    },
    library,
  );
  return {
    records: {
      attempts: backup.attempts,
      exams: backup.exams,
      drills: backup.drills,
      essays: backup.essays,
      ielts: backup.ielts,
      study: backup.study,
    },
    markers: v.markers as Marker[],
  };
}

/** The hub itself, apart from the web server: `dir` holds the progress file and the pairing code. */
export function createHub(dir: string, library: () => Library, now: () => number = Date.now) {
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, 'progress.json'),
    codeFile = resolve(dir, 'pairing-code.txt'),
    failures = new Map<string, { count: number; until: number }>();
  if (!existsSync(codeFile)) {
    const c = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    writeFileSync(codeFile, `${c.slice(0, 4)}-${c.slice(4)}\n`, { mode: 0o600 });
  }
  const code = () => readFileSync(codeFile, 'utf8').trim();
  const stored = (): SyncState => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : EMPTY);
  function paired(given: string, from: string): Answer | null {
    const state = failures.get(from) ?? { count: 0, until: 0 };
    if (state.until > now()) return refuse(429, 'Too many wrong pairing codes. Wait a minute, then try again.');
    const a = Buffer.from(plain(given)),
      b = Buffer.from(plain(code()));
    if (a.length === b.length && timingSafeEqual(a, b)) {
      failures.delete(from);
      return null;
    }
    failures.set(from, { count: state.count + 1, until: state.count + 1 >= 5 ? now() + 60_000 : 0 });
    return refuse(401, 'The pairing code is not right. Check it on the computer and type it again.');
  }
  return {
    code,
    /** One sync: combine what the device sent with the file, save the result and send it back. */
    sync(given: string, from: string, body: unknown): Answer {
      const denied = paired(given, from);
      if (denied) return denied;
      const data = library(),
        request = body as { library?: string };
      if (request?.library !== data.version)
        return refuse(
          409,
          'This device and the computer run different versions of the questions. Update the app on both (Progress, Updates, Check for App Updates), then sync again.',
        );
      let incoming: SyncState;
      try {
        incoming = checked(body, data);
      } catch (e) {
        return refuse(400, (e as Error).message);
      }
      const merged = mergeSync(checked(stored(), data), incoming),
        text = JSON.stringify(merged);
      if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
        if (existsSync(file)) copyFileSync(file, resolve(dir, 'progress.prev.json'));
        writeFileSync(`${file}.tmp`, text, { mode: 0o600 });
        renameSync(`${file}.tmp`, file); // written whole or not at all
      }
      return { status: 200, body: merged };
    },
  };
}

const LOCAL = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((ok, no) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (part: Buffer) => {
      size += part.length;
      if (size > MAX_BACKUP_BYTES + 5_000_000) {
        no(Error('too large'));
        req.destroy();
      } else parts.push(part);
    });
    req.on('end', () => {
      try {
        ok(JSON.parse(Buffer.concat(parts).toString('utf8')));
      } catch {
        no(Error('not JSON'));
      }
    });
    req.on('error', no);
  });
}

/** Adds the sync address to the development server and to both launchers. `GRE_SYNC_DIR` moves the file, for tests. */
export function syncHub(): Plugin {
  let hub: ReturnType<typeof createHub> | undefined,
    library: (() => Library) | undefined,
    root = '',
    cached: Library | undefined;
  const handler: Connect.NextHandleFunction = (req, res: ServerResponse, next) => {
    const path = (req.url ?? '').split('?')[0],
      from = req.socket.remoteAddress ?? '';
    const send = ({ status, body }: Answer) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    hub ??= createHub(process.env.GRE_SYNC_DIR || resolve(root, '.sync'), () => (cached ??= library!()));
    // The code is shown only to this computer's own pages: a request from the machine itself, to its own name, from the app.
    if (req.method === 'GET' && path === '/pairing') {
      const host = (req.headers.host ?? '').replace(/:\d+$/, ''),
        site = req.headers['sec-fetch-site'];
      return send(
        LOCAL.includes(from) && ['localhost', '127.0.0.1', '[::1]'].includes(host) && (!site || site === 'same-origin')
          ? { status: 200, body: { code: hub.code() } }
          : refuse(403, 'The pairing code is shown only on the computer itself.'),
      );
    }
    if (req.method !== 'POST' || path !== '/') return next();
    readBody(req)
      .then(
        body => send(hub!.sync(String(req.headers['x-sync-code'] ?? ''), from, body)),
        () => send(refuse(400, 'The sync data is malformed.')),
      )
      .catch(e => send(refuse(500, `The computer could not read its progress file (${(e as Error).message}). Nothing was changed.`)));
  };
  return {
    name: 'gre-sync-hub',
    configResolved(config) {
      root = config.root;
      library = (
        config.plugins.find(p => p.name === 'canonical-gre-library') as (Plugin & { api?: { library: () => Library } }) | undefined
      )?.api?.library;
    },
    configureServer(server) {
      server.middlewares.use('/sync', handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/sync', handler);
    },
  };
}
