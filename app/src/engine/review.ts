/** Navigation through original question indexes after filtering, including an empty result. */
export function reviewNavigation(indexes: readonly number[], requested: number) {
  const at = indexes.includes(requested) ? indexes.indexOf(requested) : 0;
  return { index: indexes[at] ?? null, previous: indexes[at - 1] ?? null, next: indexes[at + 1] ?? null };
}
