import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { audioMiddleware } from '../src/offline/ieltsAudio';

let server: Server, root: string, base: string;
const url = '/ielts-audio/ielts-cambridge-21/test-1/part-1.ogg';

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'audio-'));
  mkdirSync(join(root, 'content', 'ielts-cambridge-21', 'audio', 'test-1'), { recursive: true });
  writeFileSync(join(root, 'content', 'ielts-cambridge-21', 'audio', 'test-1', 'part-1.ogg'), Buffer.alloc(1000, 7));
  const serve = audioMiddleware(join(root, 'content'));
  server = createServer((req, res) =>
    serve(req, res, () => {
      res.statusCode = 200;
      res.end('next');
    }),
  );
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  rmSync(root, { recursive: true, force: true });
});

describe('the audio middleware, against a real server', () => {
  it('sends a whole file with its length and says it can seek', async () => {
    const res = await fetch(base + url);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/ogg');
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    expect((await res.arrayBuffer()).byteLength).toBe(1000);
  });

  it('sends one range with the right headers, as when a listener seeks', async () => {
    const res = await fetch(base + url, { headers: { range: 'bytes=100-199' } });
    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe('bytes 100-199/1000');
    expect(res.headers.get('content-length')).toBe('100');
    expect((await res.arrayBuffer()).byteLength).toBe(100);
  });

  it('refuses a range it cannot give', async () => {
    const res = await fetch(base + url, { headers: { range: 'bytes=5000-' } });
    expect(res.status).toBe(416);
    expect(res.headers.get('content-range')).toBe('bytes */1000');
  });

  it('answers HEAD with the length and no body', async () => {
    const res = await fetch(base + url, { method: 'HEAD' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-length')).toBe('1000');
    expect((await res.arrayBuffer()).byteLength).toBe(0);
  });

  it('does not serve an unknown recording, and lets every other request pass', async () => {
    expect((await fetch(base + '/ielts-audio/ielts-cambridge-21/test-2/part-1.ogg')).status).toBe(404);
    expect(await (await fetch(base + '/index.html')).text()).toBe('next');
  });

  it('keeps serving after a request is dropped half way, as a browser does when it seeks', async () => {
    const controller = new AbortController(),
      pending = fetch(base + url, { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toThrow();
    expect((await fetch(base + url)).status).toBe(200);
  });
});
