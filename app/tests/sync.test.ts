import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { library } from '../src/content/library';
import { createAttempt, transition } from '../src/engine/attempts';
import { createExam } from '../src/engine/exam';
import { createDrill } from '../src/engine/progress';
import { isDeleted, isMarker, mergeSync, newerRecord, type SyncState } from '../src/engine/sync';
import { writeAttempt } from '../src/storage/attempts';
import { writeExam } from '../src/storage/exams';
import { writeRecovered } from '../src/storage/recovery';
import { clearSessions, deleteSession, importBackup, makeBackup, restoreSession, snapshot } from '../src/storage/backups';
import { readMarkers, writeMarkers } from '../src/storage/deleted';
import { applySync, keepRestored, localState } from '../src/storage/syncStore';
import { changed, createIeltsSession, submitted } from '../src/engine/ieltsSessions';
import { writeIeltsSession } from '../src/storage/ieltsSessions';
import { createHub } from '../src/offline/syncHub';

const section = library.sections['test-1/quant-first'],
  first = section.positions[0].id,
  second = section.positions[1].id;
type Id = ReturnType<typeof crypto.randomUUID>;
const attempt = (id: string) => createAttempt(section.id, library.version, id as Id);
const mark = (a: ReturnType<typeof attempt>, positionId = first) => transition(a, { type: 'mark', positionId });
const submit = (a: ReturnType<typeof attempt>) => transition(a, { type: 'submit' });
const state = (attempts: ReturnType<typeof attempt>[] = [], markers: SyncState['markers'] = []): SyncState => ({
  records: { attempts, exams: [], drills: [], essays: [], ielts: [], study: [] },
  markers,
});
const ids = (s: SyncState) => s.records.attempts.map(r => r.id);

describe('which copy of a session is kept', () => {
  const a = attempt('sync-rule-a');
  it('keeps the copy with more saves', () => {
    expect(newerRecord(a, mark(a))!.revision).toBe(1);
    expect(newerRecord(mark(a), a)!.revision).toBe(1);
  });
  it('keeps a finished copy over an unfinished one, even one with more saves', () => {
    const done = submit(a),
      busy = mark(mark(mark(a)), second);
    expect(busy.revision).toBeGreaterThan(done.revision);
    expect(newerRecord(done, busy)).toBe(done);
    expect(newerRecord(busy, done)).toBe(done);
  });
  it('breaks a tie the same way from either side', () => {
    const x = { ...mark(a), updatedAt: '2026-11-16T10:00:00.000Z' },
      y = { ...mark(a, second), updatedAt: '2026-11-16T10:00:05.000Z' },
      z = { ...mark(a, second), updatedAt: x.updatedAt };
    expect(newerRecord(x, y)).toBe(y);
    expect(newerRecord(y, x)).toBe(y);
    expect(newerRecord(x, z)).toBe(newerRecord(z, x));
  });
});

describe('combining two devices', () => {
  it('adds what each has, in either order, and combining again changes nothing', () => {
    const phone = state([attempt('sync-union-phone')]),
      mac = state([attempt('sync-union-mac')]);
    const merged = mergeSync(phone, mac);
    expect(ids(merged)).toEqual(['sync-union-mac', 'sync-union-phone']);
    expect(mergeSync(mac, phone)).toEqual(merged);
    expect(mergeSync(merged, phone)).toEqual(merged);
  });
  it('a deletion on one device removes the session from the other, and stays removed', () => {
    const a = attempt('sync-deleted'),
      marker = { key: 'attempts/sync-deleted', revision: 0, deleted: true, at: '2026-11-16T10:00:00.000Z' };
    const merged = mergeSync(state([a]), state([], [marker]));
    expect(ids(merged)).toEqual([]);
    expect(merged.markers).toEqual([marker]);
    expect(ids(mergeSync(merged, state([a])))).toEqual([]);
  });
  it('a session saved again after the deletion comes back, and an Undo wins over the deletion it undoes', () => {
    const a = attempt('sync-back'),
      deleted = { key: 'attempts/sync-back', revision: 0, deleted: true, at: '2026-11-16T10:00:00.000Z' };
    expect(ids(mergeSync(state([mark(a)]), state([], [deleted])))).toEqual(['sync-back']);
    const undone = { ...deleted, deleted: false, at: '2026-11-16T10:00:04.000Z' };
    expect(ids(mergeSync(state([a], [undone]), state([], [deleted])))).toEqual(['sync-back']);
    expect(isDeleted(a, deleted)).toBe(true);
    expect(isDeleted(a, undone)).toBe(false);
  });
  it('accepts only well-formed deletion markers', () => {
    expect(isMarker({ key: 'attempts/x', revision: 2, deleted: true, at: '2026-11-16T10:00:00.000Z' })).toBe(true);
    for (const bad of [
      null,
      { key: 'other/x', revision: 0, deleted: true, at: '2026-11-16T10:00:00.000Z' },
      { key: 'attempts/', revision: 0, deleted: true, at: '2026-11-16T10:00:00.000Z' },
      { key: 'attempts/x', revision: -1, deleted: true, at: '2026-11-16T10:00:00.000Z' },
      { key: 'attempts/x', revision: 0, deleted: 'yes', at: '2026-11-16T10:00:00.000Z' },
      { key: 'attempts/x', revision: 0, deleted: true, at: 'soon' },
      { key: 'attempts/x', revision: 0, deleted: true, at: '2026-11-16T10:00:00.000Z', extra: 1 },
    ])
      expect(isMarker(bad)).toBe(false);
  });
});

describe('a device applying a sync', () => {
  it('two devices end up with the same sessions of every kind', async () => {
    const phone = new IDBFactory(),
      mac = new IDBFactory();
    const a = mark(attempt('sync-two-attempt')),
      e = createExam(
        library,
        { testId: 'test-1', routes: { quant: 'easy', verbal: 'easy' }, multiplier: 1 },
        Date.now(),
        'sync-two-exam' as Id,
      ),
      d = createDrill([first], library, undefined, 'sync-two-drill' as Id);
    await writeAttempt(a, phone);
    await writeRecovered('drills', d, phone);
    await writeExam(e, mac);
    const merged = mergeSync(await localState(phone), await localState(mac));
    expect(await applySync(merged, phone)).toBe(1);
    expect(await applySync(merged, mac)).toBe(2);
    expect(await snapshot(phone)).toEqual(await snapshot(mac));
    expect(await applySync(merged, phone)).toBe(0);
  });
  it('takes the newer copy, and never replaces a copy saved here a moment ago', async () => {
    const f = new IDBFactory(),
      a = attempt('sync-newer');
    await writeAttempt(a, f);
    await applySync(state([mark(a)]), f);
    expect((await snapshot(f)).attempts[0].revision).toBe(1);
    await applySync(state([a]), f);
    expect((await snapshot(f)).attempts[0].revision).toBe(1);
  });
  it('a finished copy from the other device replaces an unfinished one with more saves, also when an imported copy exists', async () => {
    const f = new IDBFactory(),
      a = attempt('sync-final'),
      busy = mark(mark(mark(a)), second);
    await writeAttempt(mark(a), f);
    await writeRecovered('attempts', busy, f);
    await applySync(state([submit(a)]), f);
    expect((await snapshot(f)).attempts[0].status).toBe('submitted');
  });
  it('deleting here is noted, removes the session on the other device, and an Undo brings it back on both', async () => {
    const phone = new IDBFactory(),
      mac = new IDBFactory(),
      a = mark(attempt('sync-delete-flow'));
    await writeAttempt(a, phone);
    await writeAttempt(a, mac);
    await deleteSession('attempts', a.id, phone);
    expect(await readMarkers(phone)).toMatchObject([{ key: `attempts/${a.id}`, revision: 1, deleted: true }]);
    let merged = mergeSync(await localState(phone), await localState(mac));
    await applySync(merged, mac);
    expect((await snapshot(mac)).attempts).toEqual([]);
    await new Promise(r => setTimeout(r, 5));
    await restoreSession('attempts', a, phone);
    merged = mergeSync(await localState(phone), merged);
    await applySync(merged, mac);
    await applySync(merged, phone);
    expect((await snapshot(mac)).attempts).toEqual([a]);
    expect((await snapshot(phone)).attempts).toEqual([a]);
  });
  it('clearing all sessions is noted for every session, so the other device is cleared too', async () => {
    const phone = new IDBFactory(),
      mac = new IDBFactory(),
      a = attempt('sync-clear-a'),
      b = mark(attempt('sync-clear-b'));
    for (const f of [phone, mac]) {
      await writeAttempt(a, f);
      await writeAttempt(b, f);
    }
    await clearSessions(await makeBackup(library, phone), library, phone);
    expect((await readMarkers(phone)).map(m => [m.key, m.revision, m.deleted])).toEqual([
      ['attempts/sync-clear-a', 0, true],
      ['attempts/sync-clear-b', 1, true],
    ]);
    await applySync(mergeSync(await localState(phone), await localState(mac)), mac);
    expect((await snapshot(mac)).attempts).toEqual([]);
  });
});

describe('a restored backup and sync', () => {
  /** One browser syncing with the computer's file, kept in a scratch folder. */
  const mac = () => {
    const hub = createHub(mkdtempSync(join(tmpdir(), 'gre-sync-')), () => library);
    return async (factory: IDBFactory) => {
      const answer = hub.sync(hub.code(), '127.0.0.1', { library: library.version, ...(await localState(factory)) });
      expect(answer.status).toBe(200);
      await applySync(answer.body as SyncState, factory);
    };
  };
  const removals = {
    'Start Fresh': async (f: IDBFactory) => clearSessions(await makeBackup(library, f), library, f),
    'a delete in My Sessions': (f: IDBFactory) => deleteSession('attempts', 'sync-restored', f),
  };
  for (const [name, remove] of Object.entries(removals))
    for (const on of [true, false]) {
      it(`keeps what a restore brought back after ${name}, with sync ${on ? 'on all along' : 'turned on afterwards'}`, async () => {
        const factory = new IDBFactory(),
          sync = mac(),
          a = attempt('sync-restored');
        await writeAttempt(a, factory);
        if (on) await sync(factory);
        const backup = await makeBackup(library, factory);
        await remove(factory);
        if (on) await sync(factory);
        await new Promise(r => setTimeout(r, 5));
        await importBackup(backup, library, factory);
        await sync(factory);
        await sync(factory);
        expect((await snapshot(factory)).attempts).toEqual([a]);
      });
    }
});

describe('IELTS sessions in sync', () => {
  const writing = (id: string, text = '') =>
    changed(createIeltsSession({ id, bookId: 'ielts-cambridge-21', test: 1, skill: 'writing', part: 2, first: 2, timed: false }), {
      essays: { 2: text },
    });
  const folder = () => mkdtempSync(join(tmpdir(), 'gre-sync-'));
  const syncWith = (dir: string) => async (factory: IDBFactory) => {
    const hub = createHub(dir, () => library),
      answer = hub.sync(hub.code(), '127.0.0.1', { library: library.version, ...(await localState(factory)) });
    expect(answer.status).toBe(200);
    return applySync(answer.body as SyncState, factory);
  };
  const saved = async (f: IDBFactory) => (await snapshot(f)).ielts;

  it('are kept in the computer\u2019s file, and a browser that has nothing gets them all back', async () => {
    const dir = folder(),
      firefox = new IDBFactory(),
      essay = writing('sync-ielts-essay', 'My essay.'),
      reading = createIeltsSession({ id: 'sync-ielts-reading', bookId: 'ielts-cambridge-19', test: 2, part: 1, first: 1, timed: false });
    await writeIeltsSession(essay, firefox);
    await writeIeltsSession(reading, firefox);
    await syncWith(dir)(firefox);
    expect(JSON.parse(readFileSync(join(dir, 'progress.json'), 'utf8')).records.ielts).toHaveLength(2);
    const emptied = new IDBFactory(); // the browser's data was cleared
    expect(await syncWith(dir)(emptied)).toBe(2);
    expect(await saved(emptied)).toEqual(await saved(firefox));
  });
  it('keep a finished copy over an unfinished one', async () => {
    const dir = folder(),
      a = new IDBFactory(),
      b = new IDBFactory(),
      s = writing('sync-ielts-final', 'First.');
    await writeIeltsSession(s, a);
    await syncWith(dir)(a);
    await syncWith(dir)(b);
    await writeIeltsSession(submitted(s), b);
    await syncWith(dir)(b);
    await syncWith(dir)(a);
    expect((await saved(a))[0].status).toBe('submitted');
  });
  it('are removed from the file when deleted, come back with Undo, and survive Start Fresh followed by a restore', async () => {
    const dir = folder(),
      f = new IDBFactory(),
      s = writing('sync-ielts-delete', 'Keep me.'),
      sync = syncWith(dir);
    await writeIeltsSession(s, f);
    await sync(f);
    await deleteSession('ielts', s.id, f);
    await sync(f);
    expect(await saved(f)).toEqual([]);
    expect(JSON.parse(readFileSync(join(dir, 'progress.json'), 'utf8')).records.ielts).toEqual([]);
    await new Promise(r => setTimeout(r, 5));
    await restoreSession('ielts', s, f);
    await sync(f);
    expect(await saved(f)).toEqual([s]);
    const backup = await makeBackup(library, f);
    await new Promise(r => setTimeout(r, 5));
    await clearSessions(backup, library, f);
    await sync(f);
    expect(await saved(f)).toEqual([]);
    await new Promise(r => setTimeout(r, 5));
    await importBackup(backup, library, f);
    await sync(f);
    await sync(f);
    expect(await saved(f)).toEqual([s]);
  });
  it('reads a file saved before IELTS was synced', async () => {
    const dir = folder(),
      f = new IDBFactory(),
      a = attempt('sync-old-file');
    writeFileSync(
      join(dir, 'progress.json'),
      JSON.stringify({ records: { attempts: [a], exams: [], drills: [], essays: [] }, markers: [] }),
    );
    await writeIeltsSession(writing('sync-ielts-new'), f);
    await syncWith(dir)(f);
    const snap = await snapshot(f);
    expect([snap.attempts.length, snap.ielts.length]).toEqual([1, 1]);
  });
  it('turns a deletion note left over from an old restore into \u201cput back\u201d, and leaves real deletions alone', async () => {
    const f = new IDBFactory(),
      restored = writing('sync-ielts-stale'),
      at = '2026-11-20T10:00:00.000Z';
    await writeIeltsSession(restored, f);
    await writeMarkers(
      [
        { key: `ielts/${restored.id}`, revision: restored.revision, deleted: true, at },
        { key: 'ielts/sync-ielts-gone', revision: 3, deleted: true, at },
      ],
      f,
    );
    await keepRestored(f);
    expect((await readMarkers(f)).map(m => [m.key, m.deleted])).toEqual([
      ['ielts/sync-ielts-gone', true],
      [`ielts/${restored.id}`, false],
    ]);
    await syncWith(folder())(f);
    expect(await saved(f)).toEqual([restored]);
  });
});

describe('the sync address on the computer', () => {
  const hub = (now = () => 0) => {
    const dir = mkdtempSync(join(tmpdir(), 'gre-sync-'));
    return { dir, hub: createHub(dir, () => library, now) };
  };
  const body = (s: SyncState, version = library.version) => ({ library: version, ...s });
  it('makes one pairing code and keeps it', () => {
    const { dir, hub: h } = hub();
    expect(h.code()).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect(createHub(dir, () => library).code()).toBe(h.code());
  });
  it('combines what two devices send, keeps the result in its file, and keeps the previous file', () => {
    const { dir, hub: h } = hub(),
      phone = state([attempt('hub-phone')]),
      mac = state([mark(attempt('hub-mac'))]);
    expect(h.sync(h.code(), 'phone', body(phone))).toMatchObject({ status: 200 });
    const answer = h.sync(h.code().toLowerCase().replace('-', ' '), 'mac', body(mac)); // typed loosely on a phone
    expect(ids(answer.body as SyncState)).toEqual(['hub-mac', 'hub-phone']);
    expect(ids(JSON.parse(readFileSync(join(dir, 'progress.json'), 'utf8')))).toEqual(['hub-mac', 'hub-phone']);
    expect(ids(JSON.parse(readFileSync(join(dir, 'progress.prev.json'), 'utf8')))).toEqual(['hub-phone']);
    expect(ids(h.sync(h.code(), 'phone', body(phone)).body as SyncState)).toEqual(['hub-mac', 'hub-phone']);
  });
  it('refuses a wrong code, and after five wrong ones refuses even the right code for a minute', () => {
    let time = 0;
    const { dir, hub: h } = hub(() => time);
    for (let i = 0; i < 5; i++) expect(h.sync('WRONG-CODE', 'stranger', body(state()))).toMatchObject({ status: 401 });
    expect(h.sync(h.code(), 'stranger', body(state()))).toMatchObject({ status: 429 });
    expect(h.sync(h.code(), 'phone', body(state()))).toMatchObject({ status: 200 }); // another device is not locked out
    time = 61_000;
    expect(h.sync(h.code(), 'stranger', body(state()))).toMatchObject({ status: 200 });
    expect(existsSync(join(dir, 'progress.json'))).toBe(true);
  });
  it('refuses a device on another version of the questions, and anything malformed, without touching the file', () => {
    const { dir, hub: h } = hub();
    expect(h.sync(h.code(), 'phone', body(state([attempt('hub-old')]), 'older-version'))).toMatchObject({ status: 409 });
    expect(
      h.sync(h.code(), 'phone', {
        library: library.version,
        records: { attempts: [{ id: 'junk' }], exams: [], drills: [], essays: [] },
        markers: [],
      }),
    ).toMatchObject({ status: 400 });
    expect(h.sync(h.code(), 'phone', { library: library.version, records: state().records, markers: [{ key: 'nope' }] })).toMatchObject({
      status: 400,
    });
    expect(existsSync(join(dir, 'progress.json'))).toBe(false);
  });
});
