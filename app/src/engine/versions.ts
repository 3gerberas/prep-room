import type { Library } from '../content/types';

/** Each source has its own version, so a record is valid while the source it was made from is unchanged. */
export const versionOfSection = (data: Library, sectionId: string) => data.sources[data.sections[sectionId]?.sourceId]?.version;
export const versionOfTest = (data: Library, testId: string) => data.sources[data.tests[testId]?.sourceId]?.version;
export const currentVersions = (data: Library) => [
  ...Object.values(data.sources).map(s => s.version),
  ...Object.keys(data.compatibleVersions ?? {}),
];
/** Records retain their original version and content; only reviewed aliases are recognized. */
export const normalizeVersion = (data: Library, version: string) =>
  [...new Set(version.split('+').map(v => data.compatibleVersions?.[v] ?? v))].sort().join('+');
export const matchesVersion = (data: Library, saved: string, expected: string | undefined) =>
  expected !== undefined && normalizeVersion(data, saved) === expected;
export const isCurrent = (data: Library, record: { datasetVersion: string }, sectionId: string) =>
  matchesVersion(data, record.datasetVersion, versionOfSection(data, sectionId));

const sectionOfPosition = new WeakMap<Library, Map<string, string>>();
/** The version for a set of positions: the sources' versions sorted and joined, so one source gives just its own version. */
export function versionOfPositions(data: Library, positionIds: readonly string[]): string | undefined {
  if (!sectionOfPosition.has(data))
    sectionOfPosition.set(data, new Map(Object.values(data.sections).flatMap(s => s.positions.map(p => [p.id, s.id] as const))));
  const map = sectionOfPosition.get(data)!,
    versions = new Set<string>();
  for (const id of positionIds) {
    const v = versionOfSection(data, map.get(id) ?? '');
    if (!v) return undefined;
    versions.add(v);
  }
  return [...versions].sort().join('+');
}
