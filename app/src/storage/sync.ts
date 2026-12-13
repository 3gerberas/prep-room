import { useSyncExternalStore } from 'react';
import type { Library } from '../content/types';
import { validateBackup } from '../engine/backup';
import { isMarker } from '../engine/sync';
import { getActivity, onActivity } from './activity';
import { applySync, keepRestored, localState } from './syncStore';

// Talks to the computer's sync address (`offline/syncHub.ts`) and keeps the page informed.
const CODE = 'gre-sync-code',
  LAST = 'gre-sync-last',
  REPAIRED = 'gre-sync-restored-kept';
/** The browser's own small storage can be refused (some privacy settings do): then sync stays off instead of stopping the app. */
let available = true;
const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    available = false;
    return null;
  }
};
const write = (key: string, value: string | null): boolean => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    available = false;
    return false;
  }
};
export const BLOCKED =
  'This browser does not let the app keep its settings (its storage is blocked), so sync cannot stay on here. Your saved sessions are not affected.';
/** `available` is false when the browser refuses the app's small storage. */
export type SyncStatus = { paired: boolean; busy: boolean; last: string | null; message: string; failed: boolean; available: boolean };
let status: SyncStatus = { paired: !!read(CODE), busy: false, last: read(LAST), message: '', failed: false, available };
const watchers = new Set<() => void>();
const update = (next: Partial<SyncStatus>) => {
  status = { ...status, ...next };
  for (const w of watchers) w();
};
export const useSync = () =>
  useSyncExternalStore(
    w => {
      watchers.add(w);
      return () => {
        watchers.delete(w);
      };
    },
    () => status,
  );
/** Keeps the code and turns sync on; false (with a message) when the browser will not keep it. */
export function pair(code: string): boolean {
  if (!write(CODE, code.trim())) {
    update({ paired: false, available: false, message: BLOCKED, failed: true });
    return false;
  }
  update({ paired: true, message: '', failed: false });
  return true;
}
export function unpair() {
  write(CODE, null);
  write(LAST, null);
  update({ paired: false, last: null, message: '', failed: false });
}
/** The pairing code, which the computer gives only to its own pages. Null on a phone, or when no launcher is running. */
export async function computerCode(): Promise<string | null> {
  const response = await fetch('/sync/pairing', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).catch(() => null);
  return response?.ok ? (await response.json()).code : null;
}

/** One sync with the computer. It waits while a clock is running or a save is in flight, so it never touches a session mid-change. */
export async function syncNow(data: Library, factory?: IDBFactory): Promise<void> {
  const code = read(CODE),
    activity = getActivity();
  if (!code || status.busy) return;
  if (activity.timed) return update({ message: 'Sync waits while a timed section is running.', failed: false });
  if (activity.pending || activity.error) return update({ message: 'Sync waits until your latest answers are saved.', failed: false });
  update({ busy: true, message: 'Syncing…', failed: false });
  try {
    if (!read(REPAIRED)) {
      await keepRestored(factory);
      write(REPAIRED, '1');
    }
    const response = await fetch('/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sync-code': code },
      body: JSON.stringify({ library: data.version, ...(await localState(factory)) }),
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw Error('The computer did not answer. Sync works while its launcher window is open and both devices are on the same Wi-Fi.');
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) {
      write(CODE, null);
      update({ paired: false });
    } // a wrong code is forgotten, so the page asks for it again
    if (!response.ok) throw Error(body.error || 'The computer could not sync. Restart its launcher, then try again.');
    const records = validateBackup(
      {
        format: 'gre-studio-backup',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        datasetVersion: data.version,
        ...body.records,
      },
      data,
    );
    if (!Array.isArray(body.markers) || !body.markers.every(isMarker))
      throw Error('The computer sent sync data this app cannot read. Update the app, then sync again.');
    const changed = await applySync({ records, markers: body.markers }, factory),
      last = new Date().toISOString();
    write(LAST, last);
    update({
      busy: false,
      last,
      message: changed
        ? `Synced. ${changed === 1 ? 'One session was' : `${changed} sessions were`} updated on this device.`
        : 'Synced. This device was already up to date.',
    });
    if (changed) window.dispatchEvent(new Event('gre-imported'));
  } catch (e) {
    update({ busy: false, failed: true, message: (e as Error).message });
  }
}

/** Syncs by itself: when the app opens, when it comes back to the front, and shortly after the latest answers are saved. A failed try is not repeated for five minutes. */
export function startAutoSync(data: Library) {
  let timer = 0,
    lastTry = 0,
    wasPending = false;
  const run = (minGap: number) => {
    const now = Date.now();
    if (!status.paired || now - lastTry < (status.failed ? 300_000 : minGap)) return;
    lastTry = now;
    void syncNow(data);
  };
  const visible = () => {
    if (document.visibilityState === 'visible') run(60_000);
  };
  const stop = onActivity(() => {
    const { pending } = getActivity();
    if (wasPending && !pending) {
      clearTimeout(timer);
      timer = window.setTimeout(() => run(10_000), 10_000);
    }
    wasPending = pending;
  });
  document.addEventListener('visibilitychange', visible);
  run(0);
  return () => {
    stop();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visible);
  };
}
