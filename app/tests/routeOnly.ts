import type { Library } from '../src/content/types';

/** The library as it was before difficulty ratings were added for unplaced questions: only test-route tiers, everything else unrated. */
export function routeOnly(library: Library): Library {
  const tags = Object.fromEntries(
    Object.entries(library.tags).map(([id, tag]) => [
      id,
      tag.tierBasis === 'route'
        ? tag
        : { ...tag, tier: null, tierBasis: 'unrated' as const, tierConfidence: undefined, tierReason: undefined },
    ]),
  );
  return { ...library, tags };
}
