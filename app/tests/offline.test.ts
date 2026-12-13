import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import { workerSource } from '../src/offline/worker';
import { strandedSessions } from '../src/offline/stranded';
import { currentVersions } from '../src/engine/versions';
import { createAttempt } from '../src/engine/attempts';
import { createExam } from '../src/engine/exam';
import { createDrill } from '../src/engine/progress';
import { library } from '../src/content/library';
import { realLibrary } from './realLibrary';

function worker(handover = false) {
  const handlers: Record<string, (event: any) => void> = {},
    stores = new Map<string, Map<string, string>>();
  let skipped = 0,
    windows = 1,
    claimed = 0,
    fail = false;
  const context = {
    URL,
    Response: class {
      constructor(public body: string) {}
      json() {
        return JSON.parse(this.body);
      }
    },
    Request: class {
      constructor(public url: string) {}
    },
    fetch: async () => 'network',
    caches: {
      open: async (name: string) => {
        if (!stores.has(name)) stores.set(name, new Map());
        return {
          addAll: async (paths: { url: string }[]) => {
            for (const p of paths) {
              stores.get(name)!.set(p.url, 'cached:' + p.url);
              if (fail) throw Error('Download interrupted');
            }
          },
          match: async (path: string) => stores.get(name)!.get(path),
          put: async (path: string, value: unknown) => {
            stores.get(name)!.set(path, value as string);
          },
        };
      },
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
    },
    self: {
      location: { origin: 'http://127.0.0.1:5173' },
      addEventListener: (type: string, handler: any) => {
        handlers[type] = handler;
      },
      clients: {
        claim: async () => {
          claimed++;
        },
        matchAll: async () => new Array(windows).fill({}),
      },
      skipWaiting: async () => {
        skipped++;
      },
    },
  };
  runInNewContext(workerSource('new-version', ['/index.html', '/assets/app.js', '/library/assets/chart.svg'], {}, handover), context);
  return {
    handlers,
    stores,
    setWindows: (n: number) => {
      windows = n;
    },
    setFail: () => {
      fail = true;
    },
    skipped: () => skipped,
    claimed: () => claimed,
  };
}
describe('offline install, routing and update safety', () => {
  it('caches the full shell, claims clients without deleting older caches, and serves navigation/diagrams offline', async () => {
    const w = worker();
    w.stores.set('old-version', new Map());
    let promise: Promise<unknown> = Promise.resolve();
    w.handlers.install({
      waitUntil: (p: Promise<unknown>) => {
        promise = p;
      },
    });
    await promise;
    expect(w.skipped()).toBe(0);
    expect(w.stores.get('gre-studio-shell-new-version')!.size).toBe(4); // three files and the hash list
    w.handlers.activate({
      waitUntil: (p: Promise<unknown>) => {
        promise = p;
      },
    });
    await promise;
    expect(w.claimed()).toBe(1);
    expect(w.stores.has('old-version')).toBe(true);
    for (const [url, mode, expected] of [
      ['http://127.0.0.1:5173/', 'navigate', '/index.html'],
      ['http://127.0.0.1:5173/library/assets/chart.svg', 'cors', '/library/assets/chart.svg'],
    ]) {
      w.handlers.fetch({
        request: { url, mode, method: 'GET' },
        respondWith: (p: Promise<unknown>) => {
          promise = p;
        },
      });
      expect(await promise).toBe('cached:' + expected);
    }
  });
  it('does not intercept videos, unrelated paths, or writes', () => {
    const w = worker();
    let intercepted = false;
    for (const [url, method] of [
      ['https://player.vimeo.com/video/123', 'GET'],
      ['http://127.0.0.1:5173/private', 'GET'],
      ['http://127.0.0.1:5173/index.html', 'POST'],
    ])
      w.handlers.fetch({
        request: { url, method, mode: 'cors' },
        respondWith: () => {
          intercepted = true;
        },
      });
    expect(intercepted).toBe(false);
  });
  it('discards an incomplete new cache if any install request fails', async () => {
    const w = worker();
    w.setFail();
    let promise: Promise<unknown> = Promise.resolve();
    w.handlers.install({
      waitUntil: (p: Promise<unknown>) => {
        promise = p;
      },
    });
    await expect(promise).rejects.toThrow('interrupted');
    expect(w.stores.has('gre-studio-shell-new-version')).toBe(false);
  });
  it('requires an explicit update request and rejects it when another app window is open', async () => {
    const w = worker();
    w.setWindows(2);
    const messages: unknown[] = [];
    let promise: Promise<unknown> = Promise.resolve();
    const request = () =>
      w.handlers.message({
        data: { type: 'ACTIVATE' },
        source: { postMessage: (m: unknown) => messages.push(m) },
        waitUntil: (p: Promise<unknown>) => {
          promise = p;
        },
      });
    request();
    await promise;
    expect(w.skipped()).toBe(0);
    expect(messages).toMatchObject([{ type: 'UPDATE_BLOCKED' }]);
    w.setWindows(1);
    request();
    await promise;
    expect(w.skipped()).toBe(1);
  });
  it('keeps a handover worker in its own cache, and never skips the wait, so a reload can never hang', async () => {
    expect(workerSource('v', ['/index.html'], {}, true)).toContain('const HANDOVER=true;');
    expect(workerSource('v', ['/index.html'])).toContain('const HANDOVER=false;');
    for (const [handover, cache] of [
      [false, 'gre-studio-shell-new-version'],
      [true, 'gre-studio-shell-new-version-handover'],
    ] as const) {
      const w = worker(handover);
      let promise: Promise<unknown> = Promise.resolve();
      w.handlers.install({
        waitUntil: (p: Promise<unknown>) => {
          promise = p;
        },
      });
      await promise;
      expect(w.skipped()).toBe(0);
      expect([...w.stores.keys()]).toEqual([cache]);
    }
  });
  it.skipIf(!realLibrary)('names unfinished sessions only when an update would stop them opening', () => {
    const now = [library.version, ...currentVersions(library)],
      after = ['changed-by-update'],
      a = createAttempt('test-1/quant-first', library.version);
    const records = (r: object) => ({ attempts: [], exams: [], drills: [], ...r });
    expect(strandedSessions(records({ attempts: [a] }), library, now, now)).toEqual([]);
    expect(strandedSessions(records({ attempts: [a] }), library, now, after)).toHaveLength(1);
    expect(strandedSessions(records({ attempts: [{ ...a, status: 'submitted' }] }), library, now, after)).toEqual([]);
    expect(strandedSessions(records({ attempts: [{ ...a, datasetVersion: 'old' }] }), library, now, after)).toEqual([]);
    const e = createExam(library, { testId: 'test-1', routes: { quant: 'easy', verbal: 'hard' }, multiplier: 1 });
    expect(strandedSessions(records({ exams: [e] }), library, now, after)).toHaveLength(1);
    const d = createDrill([library.sections['test-1/quant-first'].positions[0].id], library);
    expect(strandedSessions(records({ drills: [d] }), library, now, after)).toHaveLength(1);
    expect(strandedSessions(records({ drills: [d] }), library, now, now)).toEqual([]);
    expect(strandedSessions(records({ drills: [d] }), library, now, [])).toHaveLength(1); // a release that lists no versions is unknown, not safe
  });
});
