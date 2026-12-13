import { useSyncExternalStore } from 'react';
type Activity = { pending: boolean; active: boolean; timed: boolean; error: boolean };
const records = new Map<string, Activity>();
const listeners = new Set<() => void>();
const clockEnds = new Map<string, ReturnType<typeof setTimeout>>();
let value: Activity = { pending: false, active: false, timed: false, error: false };
/** `until` (a time in ms) is when the running clock ends: `timed` clears itself then, even if the page that reported it has closed. */
export function setActivity(key: string, state: Activity, until?: number) {
  clearTimeout(clockEnds.get(key));
  if (state.timed && until !== undefined)
    clockEnds.set(
      key,
      setTimeout(() => setActivity(key, { ...state, timed: false }), Math.max(0, until - Date.now())),
    );
  records.set(key, state);
  const next = { pending: false, active: false, timed: false, error: false };
  for (const r of records.values()) for (const k of Object.keys(next) as (keyof Activity)[]) next[k] ||= r[k];
  if (Object.keys(next).some(k => next[k as keyof Activity] !== value[k as keyof Activity])) {
    value = next;
    for (const notify of listeners) notify();
  }
}
export const getActivity = () => value;
/** Calls `listener` whenever saving, timing or open sessions change; returns the way to stop. */
export function onActivity(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function useActivity() {
  return useSyncExternalStore(listener => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, getActivity);
}

/** The essay on screen whose latest changes could not be saved, if any. Browser Back must not close it and lose that text. */
let unsavedEssay: string | null = null;
export const setUnsavedEssay = (id: string | null) => {
  unsavedEssay = id;
};
export const getUnsavedEssay = () => unsavedEssay;
/** An IELTS passage with answers not yet submitted; it is not saved yet, so leaving would lose them. */
let unsavedIelts = false;
export const setUnsavedIelts = (on: boolean) => {
  unsavedIelts = on;
};
export const getUnsavedIelts = () => unsavedIelts;
