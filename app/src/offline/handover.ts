/** A worker written by this generation of the build carries this marker; handover copies carry `HANDOVER=true`. */
const REAL_MARKER = 'const HANDOVER=false;';

/**
 * The bytes to serve at each worker address. This release's worker is served as it is, real workers of this
 * generation stay unchanged, and every older address gets the handover copy, so an installed copy that predates
 * the Update button finds new bytes on its own update check.
 */
export function workersToServe(archived: Record<string, string>, current: string, real: string, handover: string): Record<string, string> {
  const served: Record<string, string> = {};
  for (const [name, saved] of Object.entries(archived)) served[name] = saved.includes(REAL_MARKER) ? saved : handover;
  served[current] = real;
  return served;
}
