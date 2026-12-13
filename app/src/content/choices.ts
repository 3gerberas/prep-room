import type { SourceChoice } from './types';

/**
 * The Question Source choices, checked against the sources and quiz groups that exist.
 * A source that no choice mentions gets a choice of its own, after the listed ones, in `order`.
 */
export function resolveChoices(
  sources: Record<string, any>,
  sections: Record<string, any>,
  listed: (Omit<SourceChoice, 'kind'> & { kind?: string })[] = [],
): SourceChoice[] {
  const ids = new Set<string>();
  for (const c of listed) {
    if (ids.has(c.id)) throw new Error(`Duplicate source choice "${c.id}".`);
    ids.add(c.id);
    if (!c.label || !(c.sourceId in sources)) throw new Error(`Source choice "${c.id}" does not name a real source.`);
    const groups = new Set(
      Object.values<any>(sections)
        .filter(s => s.sourceId === c.sourceId)
        .map(s => s.group),
    );
    for (const g of [...(c.groups ?? []), ...(c.excludeGroups ?? [])])
      if (!groups.has(g)) throw new Error(`Source choice "${c.id}" names an unknown group "${g}".`);
  }
  const covered = new Set(listed.map(c => c.sourceId));
  const rest = Object.values<any>(sources)
    .filter(s => !covered.has(s.id))
    .sort((a, b) => a.order - b.order);
  return [
    ...listed.map(c => ({ ...c, kind: c.kind ?? c.label })),
    ...rest.map(s => ({ id: s.id, label: s.label, sourceId: s.id, kind: s.label })),
  ];
}
