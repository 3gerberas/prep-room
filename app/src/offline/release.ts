/** The release the computer's launcher is serving now (`/offline-inventory.json`), for the Updates tab and the sidebar's Update App button. */
export type Release = { version: string; worker: string; versions: string[]; files: { path: string; sha256: string }[] };
export async function release(): Promise<Release> {
  const response = await fetch('/offline-inventory.json', { cache: 'no-store', signal: AbortSignal.timeout(10_000) }).catch(e => {
    throw Error(
      e?.name === 'TimeoutError'
        ? 'The computer did not answer within 10 seconds. Make sure its launcher window is still open and both devices are on the same Wi-Fi.'
        : 'Keep the packaged app server running to check or download updates.',
    );
  });
  if (!response.ok) throw Error('Keep the packaged app server running to check or download updates.');
  const r = await response.json();
  if (!/^[a-f0-9]{20}$/.test(r.version) || r.worker !== `/sw-${r.version}.js`) throw Error('The update manifest is invalid.');
  // A release without its version list is unknown, not safe: every unfinished session is then flagged.
  return { ...r, versions: Array.isArray(r.versions) ? r.versions : [] };
}
