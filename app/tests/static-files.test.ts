import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fileInside, gzipCache, leavesFolder } from '../src/offline/staticFiles';

let base: string, dist: string;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'gre-static-'));
  dist = join(base, 'dist');
  mkdirSync(join(dist, 'library'), { recursive: true });
  mkdirSync(join(base, 'dist-private'));
  mkdirSync(join(base, 'outside'));
  writeFileSync(join(dist, 'index.html'), '<p>app</p>');
  writeFileSync(join(dist, 'library', 'a.json'), '{"a":1}');
  writeFileSync(join(base, 'dist-private', 'probe.json'), '{"synthetic":true}');
  writeFileSync(join(base, 'outside', 'secret.json'), '{"synthetic":true}');
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('which file a request may reach', () => {
  it('finds a file inside the build folder', () => {
    expect(fileInside(dist, '/index.html')).toContain(`${sep}dist${sep}index.html`);
    expect(fileInside(dist, '/library/a.json')).toContain(`${sep}library${sep}a.json`);
  });
  it('refuses a sibling folder whose name starts like the build folder', () => {
    expect(fileInside(dist, '/%2e%2e/dist-private/probe.json')).toBeUndefined();
    expect(fileInside(dist, '/../dist-private/probe.json')).toBeUndefined();
  });
  it('refuses paths that climb out of the folder', () => {
    expect(fileInside(dist, '/../outside/secret.json')).toBeUndefined();
    expect(fileInside(dist, '/library/%2e%2e/%2e%2e/outside/secret.json')).toBeUndefined();
  });
  it('refuses a link that leads outside the folder, but allows one that stays inside', () => {
    symlinkSync(join(base, 'outside', 'secret.json'), join(dist, 'leak.json'));
    symlinkSync(join(dist, 'library', 'a.json'), join(dist, 'same.json'));
    expect(fileInside(dist, '/leak.json')).toBeUndefined();
    expect(fileInside(dist, '/same.json')).toBeDefined();
    expect(leavesFolder(dist, '/leak.json')).toBe(true); // the phone server answers 404 for this, rather than passing it on
    expect(leavesFolder(dist, '/same.json')).toBe(false);
    expect(leavesFolder(dist, '/nope.json')).toBe(false);
  });
  it('refuses a folder, a missing file, a bad escape and a null byte', () => {
    expect(fileInside(dist, '/library')).toBeUndefined();
    expect(fileInside(dist, '/nope.json')).toBeUndefined();
    expect(fileInside(dist, '/%E0%A4%A.json')).toBeUndefined();
    expect(fileInside(dist, '/index.html%00.json')).toBeUndefined();
  });
});

describe('compressed copies', () => {
  const text = (body: Buffer) => gunzipSync(body).toString();
  it('are reused while the file is unchanged', () => {
    const gz = gzipCache(),
      file = join(dist, 'library', 'a.json');
    expect(gz(file)).toBe(gz(file));
  });
  it('are made again when the file changes, even to the same length', () => {
    const gz = gzipCache(),
      file = join(dist, 'library', 'a.json');
    expect(text(gz(file))).toBe('{"a":1}');
    writeFileSync(file, '{"a":2}');
    utimesSync(file, new Date(Date.now() + 5000), new Date(Date.now() + 5000));
    expect(text(gz(file))).toBe('{"a":2}');
  });
  it('follow a file that grows', () => {
    const gz = gzipCache(),
      file = join(dist, 'scratch.json');
    writeFileSync(file, '1');
    expect(text(gz(file))).toBe('1');
    writeFileSync(file, '12');
    expect(text(gz(file))).toBe('12');
  });
});
