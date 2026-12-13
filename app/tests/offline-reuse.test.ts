import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import { workerSource } from '../src/offline/worker';

/** A small fake of the browser's cache storage, shared by several worker versions. */
function browser() {
  const stores = new Map<string, Map<string, any>>(),
    downloads: string[] = [];
  class Response {
    constructor(public body: string) {}
    json() {
      return JSON.parse(this.body);
    }
  }
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        match: async (path: string) => store.get(path),
        put: async (path: string, value: any) => {
          store.set(path, value);
        },
        addAll: async (requests: { url: string }[]) => {
          for (const r of requests) {
            downloads.push(r.url);
            store.set(r.url, 'fresh:' + r.url);
          }
        },
      };
    },
  };
  function install(version: string, hashes: Record<string, string>) {
    const handlers: Record<string, (e: any) => void> = {};
    const context = {
      URL,
      Response,
      caches,
      Request: class {
        constructor(public url: string) {}
      },
      fetch: async () => 'network',
      self: {
        location: { origin: 'https://phone' },
        addEventListener: (t: string, h: any) => {
          handlers[t] = h;
        },
        clients: { claim: async () => {}, matchAll: async () => [{}] },
        skipWaiting: async () => {},
      },
    };
    runInNewContext(workerSource(version, Object.keys(hashes), hashes), context);
    const run = async (type: string) => {
      let p: Promise<unknown> = Promise.resolve();
      handlers[type]({
        waitUntil: (x: Promise<unknown>) => {
          p = x;
        },
      });
      await p;
    };
    return { run };
  }
  return { stores, downloads, install };
}
const A = { '/index.html': 'h1', '/assets/app.js': 'h2', '/library/assets/chart.svg': 'h3' };

describe('an update downloads only what changed', () => {
  it('fetches everything the first time and everything when the old copy has no hash list', async () => {
    const b = browser();
    b.stores.set('gre-studio-shell-old', new Map([['/index.html', 'old:/index.html']]));
    await b.install('v1', A).run('install');
    expect(b.downloads).toEqual(['/index.html', '/assets/app.js', '/library/assets/chart.svg']);
  });
  it('copies unchanged files from the previous cache and fetches only the changed one', async () => {
    const b = browser();
    await b.install('v1', A).run('install');
    b.downloads.length = 0;
    await b.install('v2', { ...A, '/assets/app.js': 'h2-new' }).run('install');
    expect(b.downloads).toEqual(['/assets/app.js']);
    const cache = b.stores.get('gre-studio-shell-v2')!;
    expect(cache.get('/index.html')).toBe('fresh:/index.html'); // carried over, not downloaded again
    expect(cache.get('/assets/app.js')).toBe('fresh:/assets/app.js');
    expect(cache.get('/library/assets/chart.svg')).toBe('fresh:/library/assets/chart.svg');
  });
  it('downloads nothing for a rebuild with identical files, and a new file only when it appears', async () => {
    const b = browser();
    await b.install('v1', A).run('install');
    b.downloads.length = 0;
    await b.install('v2', A).run('install');
    expect(b.downloads).toEqual([]);
    await b.install('v3', { ...A, '/library/assets/new.svg': 'h4' }).run('install');
    expect(b.downloads).toEqual(['/library/assets/new.svg']);
  });
  it('discards the new cache when the changed download fails, and keeps the working old one', async () => {
    const b = browser();
    await b.install('v1', A).run('install');
    const original = (await (b as any).stores.get('gre-studio-shell-v1')).size;
    const failing = browser();
    failing.stores.set('gre-studio-shell-v1', b.stores.get('gre-studio-shell-v1')!);
    const handlers: Record<string, (e: any) => void> = {};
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
      fetch: async () => 'x',
      caches: {
        keys: async () => [...failing.stores.keys()],
        delete: async (n: string) => failing.stores.delete(n),
        open: async (name: string) => {
          if (!failing.stores.has(name)) failing.stores.set(name, new Map());
          const s = failing.stores.get(name)!;
          return {
            match: async (p: string) => s.get(p),
            put: async (p: string, v: any) => {
              s.set(p, v);
            },
            addAll: async () => {
              throw Error('Download interrupted');
            },
          };
        },
      },
      self: {
        location: { origin: 'https://phone' },
        addEventListener: (t: string, h: any) => {
          handlers[t] = h;
        },
        clients: { claim: async () => {}, matchAll: async () => [{}] },
        skipWaiting: async () => {},
      },
    };
    runInNewContext(workerSource('v2', Object.keys(A), { ...A, '/assets/app.js': 'changed' }), context);
    let p: Promise<unknown> = Promise.resolve();
    handlers.install({
      waitUntil: (x: Promise<unknown>) => {
        p = x;
      },
    });
    await expect(p).rejects.toThrow('interrupted');
    expect(failing.stores.has('gre-studio-shell-v2')).toBe(false);
    expect(failing.stores.get('gre-studio-shell-v1')!.size).toBe(original);
  });
  it('frees older shell caches once the new version is active, and leaves other caches alone', async () => {
    const b = browser();
    await b.install('v1', A).run('install');
    b.stores.set('something-else', new Map());
    const v2 = b.install('v2', A);
    await v2.run('install');
    expect([...b.stores.keys()].sort()).toEqual(['gre-studio-shell-v1', 'gre-studio-shell-v2', 'something-else']); // both exist until v2 is active
    await v2.run('activate');
    expect([...b.stores.keys()].sort()).toEqual(['gre-studio-shell-v2', 'something-else']);
  });
});
