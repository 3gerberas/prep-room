import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';
import { fromThisComputer, MAX_BYTES, readBody } from './speakingStore';

/**
 * Transcribes a Speaking answer on this computer (2026-11-24, the user: a button after recording that gives the transcript). `POST /speaking-transcribe` takes the recording
 * and answers {words: [{w, s, e, p}]}: each word, when it starts and ends, and the model's confidence. The speech model (faster-whisper `small.en`, the same one the
 * `tools/data/transcribe_speaking.py` tool downloads) runs in a Python worker (`tools/data/transcribe_worker.py`) that starts on the first request and stops after ten idle minutes,
 * so a second answer does not wait for the model to load. Only this computer's own page may ask. The recording is written to a temporary file and removed; nothing is kept or sent anywhere.
 */
export const TRANSCRIBE_PATH = '/speaking-transcribe';
const IDLE_MS = 10 * 60 * 1000,
  REQUEST_MS = 10 * 60 * 1000,
  START_MS = 3 * 60 * 1000;
export interface HeardWord {
  w: string;
  s: number;
  e: number;
  p: number;
}

/** What to tell the user when the worker could not run, from what it printed. */
export function friendlyError(stderr: string, detail = ''): string {
  if (/LocalEntryNotFound|cannot find the requested files|not found in the cached|offline mode/i.test(stderr))
    return 'The speech model is not on this Mac yet. Run tools/data/transcribe_speaking.py once to download it.';
  if (/ENOENT|spawn uv/i.test(detail + stderr)) return 'Transcribing needs uv, which was not found on this Mac.';
  return `The answer could not be transcribed${detail ? ` (${detail})` : ''}.`;
}

class Worker {
  private child?: ChildProcessWithoutNullStreams;
  private starting?: Promise<void>;
  private pending = new Map<number, { ok: (w: HeardWord[]) => void; no: (e: Error) => void }>();
  private next = 1;
  private errors = '';
  private idle?: NodeJS.Timeout;
  constructor(private root: string) {}

  private start(): Promise<void> {
    return (this.starting ??= new Promise<void>((ready, fail) => {
      const uv = process.env.GRE_UV || 'uv',
        fallback = join(homedir(), '.local', 'bin', 'uv');
      const launch = (command: string) =>
        spawn(
          command,
          [
            'run',
            '--python',
            '3.11',
            '--with',
            'faster-whisper',
            '--with',
            'huggingface_hub<1.0',
            join(this.root, 'tools', 'data', 'transcribe_worker.py'),
          ],
          { cwd: this.root, env: { ...process.env, HF_HUB_OFFLINE: '1' } },
        );
      const attach = (child: ChildProcessWithoutNullStreams) => {
        this.child = child;
        child.stderr.on('data', d => {
          this.errors = (this.errors + d).slice(-4000);
        });
        createInterface({ input: child.stdout }).on('line', line => {
          let message: { ready?: boolean; id?: number; words?: HeardWord[]; error?: string };
          try {
            message = JSON.parse(line);
          } catch {
            return;
          }
          if (message.ready) {
            clearTimeout(timer);
            ready();
            return;
          }
          const job = this.pending.get(message.id!);
          this.pending.delete(message.id!);
          if (message.error) job?.no(Error(message.error));
          else job?.ok(message.words ?? []);
        });
        child.on('error', e => {
          if (command !== fallback && (e as NodeJS.ErrnoException).code === 'ENOENT') {
            command = fallback;
            attach(launch(command));
          } else this.gone(e.message);
        });
        child.on('exit', () => this.gone());
      };
      let command = uv;
      const timer = setTimeout(() => {
        this.child?.kill();
        this.gone('it took too long to start');
      }, START_MS);
      this.fail = (message: string) => {
        clearTimeout(timer);
        fail(Error(message));
      };
      attach(launch(command));
    }));
  }
  private fail: (message: string) => void = () => undefined;

  private gone(detail = '') {
    const message = friendlyError(this.errors, detail);
    this.fail(message);
    for (const job of this.pending.values()) job.no(Error(message));
    this.pending.clear();
    this.child = undefined;
    this.starting = undefined;
    this.errors = '';
    clearTimeout(this.idle);
  }

  async run(file: string): Promise<HeardWord[]> {
    await this.start();
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.child?.kill(), IDLE_MS);
    this.idle.unref();
    return new Promise<HeardWord[]>((ok, no) => {
      const id = this.next++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        no(Error('The answer took too long to transcribe.'));
      }, REQUEST_MS);
      this.pending.set(id, {
        ok: w => {
          clearTimeout(timer);
          ok(w);
        },
        no: e => {
          clearTimeout(timer);
          no(e);
        },
      });
      this.child!.stdin.write(JSON.stringify({ id, file }) + '\n');
    });
  }
}

const EXTENSION = (type: string) => (/mp4|m4a|aac/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : 'webm');

export function speakingTranscribe(root: string): Plugin {
  const worker = new Worker(root);
  let chain: Promise<unknown> = Promise.resolve(); // one answer at a time: the model is busy with one
  const handler: Connect.NextHandleFunction = (req, res: ServerResponse, next) => {
    if ((req.url ?? '').split('?')[0] !== TRANSCRIBE_PATH) return next();
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST') return send(405, { error: 'Send the recording with POST.' });
    if (!fromThisComputer(req)) return send(403, { error: 'Answers can be transcribed only from this computer.' });
    readBody(req).then(
      body => {
        const folder = mkdtempSync(join(tmpdir(), 'prep-room-answer-')),
          file = resolve(folder, `answer.${EXTENSION(String(req.headers['content-type'] ?? ''))}`);
        writeFileSync(file, body);
        const job = chain.then(
          () => worker.run(file),
          () => worker.run(file),
        );
        chain = job.catch(() => undefined);
        return job
          .then(
            words => send(200, { words }),
            e => send(503, { error: (e as Error).message }),
          )
          .finally(() => rmSync(folder, { recursive: true, force: true }));
      },
      e => send((e as Error).message === 'too large' ? 413 : 500, { error: 'The recording could not be read.' }),
    );
  };
  return {
    name: 'gre-speaking-transcribe',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}
