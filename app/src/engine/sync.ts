/** The rules for combining the progress of two devices. Plain functions: the Mac's sync address and every device use the same ones. */
export type SyncFamily = 'attempts' | 'exams' | 'drills' | 'essays' | 'ielts' | 'study';
export const SYNC_FAMILIES: readonly SyncFamily[] = ['attempts', 'exams', 'drills', 'essays', 'ielts', 'study'];
export type SyncRecord = { id: string; revision: number; updatedAt: string; status?: string };
/** What is remembered about a deleted session (`key` is family, a slash, then the id). An Undo keeps the marker with `deleted: false`, so it can win over an older deletion. */
export type Marker = { key: string; revision: number; deleted: boolean; at: string };
export type SyncState = { records: Record<SyncFamily, SyncRecord[]>; markers: Marker[] };

const FINAL = ['submitted', 'completed', 'finished'];
const isFinal = (r: SyncRecord) => FINAL.includes(r.status ?? '');
/** The name a deletion marker is kept under. */
export const markerKey = (family: string, id: string) => `${family}/${id}`;

/** Which copy of one session is kept: a finished copy beats an unfinished one, then the copy with more saves, then the later edit. */
export function newerRecord<T extends SyncRecord>(a: T | undefined, b: T | undefined): T | undefined {
  if (!a || !b) return a ?? b;
  if (isFinal(a) !== isFinal(b)) return isFinal(a) ? a : b;
  if (a.revision !== b.revision) return a.revision > b.revision ? a : b;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b; // the same choice whichever device asks
}
const newerMarker = (a: Marker | undefined, b: Marker) => (!a || b.at > a.at || (b.at === a.at && b.deleted && !a.deleted) ? b : a);

/** A deletion removes the copy that was deleted and older ones. A copy saved again after it (a higher revision) is kept. */
export const isDeleted = (record: SyncRecord, marker: Marker | undefined) => !!marker?.deleted && record.revision <= marker.revision;

/** Combines two states. The order of the two does not matter, and combining again changes nothing. */
export function mergeSync(a: SyncState, b: SyncState): SyncState {
  const markers = new Map<string, Marker>();
  for (const m of [...a.markers, ...b.markers]) markers.set(m.key, newerMarker(markers.get(m.key), m));
  const records = {} as SyncState['records'];
  for (const family of SYNC_FAMILIES) {
    const kept = new Map<string, SyncRecord>();
    // a state saved before a family existed has none
    for (const r of [...(a.records[family] ?? []), ...(b.records[family] ?? [])]) kept.set(r.id, newerRecord(kept.get(r.id), r)!);
    records[family] = [...kept.values()]
      .filter(r => !isDeleted(r, markers.get(markerKey(family, r.id))))
      .sort((x, y) => x.id.localeCompare(y.id));
  }
  return { records, markers: [...markers.values()].sort((x, y) => x.key.localeCompare(y.key)) };
}

const date = (v: unknown) => typeof v === 'string' && v.length <= 64 && Number.isFinite(Date.parse(v));
export const isMarker = (m: unknown): m is Marker => {
  const v = m as Marker;
  return (
    !!v &&
    typeof v.key === 'string' &&
    v.key.length <= 520 &&
    SYNC_FAMILIES.some(f => v.key.startsWith(`${f}/`) && v.key.length > f.length + 1) &&
    Number.isSafeInteger(v.revision) &&
    v.revision >= 0 &&
    typeof v.deleted === 'boolean' &&
    date(v.at) &&
    Object.keys(v).length === 4
  );
};
