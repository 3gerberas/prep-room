import { useEffect, useRef, useState } from 'react';
import { library } from '../content/library';
import { useActivity, getActivity } from '../storage/activity';
import { snapshot } from '../storage/backups';
import { currentVersions } from '../engine/versions';
import { strandedSessions } from './stranded';
import { readyMessage } from './readyMessage';
import { release, type Release } from './release';
import { takeUpdateIntent } from './updateIntent';

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const CACHE_PREFIX = 'gre-studio-shell-';
/** Whether the files this release lists are really stored on the device. The worker says "ready" from its list alone, and a browser can clear stored files while keeping the worker. */
async function copyComplete(version: string, files: number): Promise<boolean> {
  try {
    for (const name of await caches.keys())
      if (name.startsWith(CACHE_PREFIX + version)) if ((await (await caches.open(name)).keys()).length >= files) return true;
    return false;
  } catch {
    return false;
  }
}
async function clientCount(worker: ServiceWorker): Promise<number> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => {
      channel.port1.close();
      reject(Error('Could not confirm other app windows. Close other tabs and retry.'));
    }, 5000);
    channel.port1.onmessage = e => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(e.data.count);
    };
    worker.postMessage({ type: 'CLIENT_COUNT' }, [channel.port2]);
  });
}
/** `view` picks one of the two Progress tabs: turning offline access on (and installing the app), or checking for and applying updates. */
export function OfflinePanel({ view, openOffline }: { view: 'offline' | 'updates'; openOffline: () => void }) {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null),
    [ready, setReady] = useState(false),
    [copy, setCopy] = useState<'checking' | 'complete' | 'incomplete'>('checking');
  const [available, setAvailable] = useState<Release | null>(null),
    [stranded, setStranded] = useState<string[]>([]),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [blocked, setBlocked] = useState(false),
    [install, setInstall] = useState<InstallPrompt | null>(null);
  const activity = useActivity(),
    applying = useRef(false),
    updateFailure = useRef(''),
    version = useRef(''),
    dialog = useRef<HTMLDialogElement>(null);
  function observe(reg: ServiceWorkerRegistration) {
    setRegistration(reg);
    reg.active?.postMessage({ type: 'STATUS' });
    function installing() {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        reg.active?.postMessage({ type: 'STATUS' });
        if (worker.state === 'redundant' && !applying.current) {
          if (!reg.active) setRegistration(null);
          setBusy(false);
          setMessage('Offline download failed. Keep the server open and try again.');
        }
      });
    }
    reg.addEventListener('updatefound', installing);
    installing();
  }
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
    void navigator.serviceWorker
      .getRegistration('/')
      .then(reg => {
        if (reg) observe(reg);
      })
      .catch(e => setMessage(e.message));
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'OFFLINE_READY') {
        version.current = e.data.version;
        setReady(true);
        void copyComplete(e.data.version, e.data.files).then(ok => {
          setCopy(ok ? 'complete' : 'incomplete');
          if (!applying.current) {
            setBusy(false);
            setMessage(ok && view === 'offline' ? readyMessage(e.data.files, updateFailure.current) : '');
          }
        });
      }
      if (e.data?.type === 'UPDATE_BLOCKED') {
        setMessage(e.data.message);
        setBlocked(true);
      }
    };
    const controller = () => {
      if (applying.current) location.reload();
      else navigator.serviceWorker.controller?.postMessage({ type: 'STATUS' });
    };
    const prompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallPrompt);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    navigator.serviceWorker.addEventListener('controllerchange', controller);
    window.addEventListener('beforeinstallprompt', prompt);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
      navigator.serviceWorker.removeEventListener('controllerchange', controller);
      window.removeEventListener('beforeinstallprompt', prompt);
    };
  }, []);
  /** The sidebar's Update App button: check for the new release and, when the update changes no unfinished session, start it at once; otherwise the warning below is shown. */
  const answerSidebar = () => {
    const wanted = takeUpdateIntent();
    void check(true).then(found => {
      if (wanted && found?.next && !found.lost.length) void apply(found.next);
    });
  };
  useEffect(() => {
    if (view !== 'updates' || !ready || applying.current) return;
    answerSidebar(); // arriving from the button: the Updates tab opens and reads what it asked for
  }, [ready, view]);
  useEffect(() => {
    if (view !== 'updates' || !ready) return;
    // Pressing the button while Updates is already open (or again after a first try) arrives here; the note above is read only when the tab opens, so without this the second press did nothing (the user, 2026-11-24).
    const again = () => {
      if (!applying.current) answerSidebar();
    };
    window.addEventListener('gre-update-requested', again);
    return () => window.removeEventListener('gre-update-requested', again);
  }, [ready, view]);
  /** Turns offline access on: registers this release's worker, which downloads the whole app. */
  async function enable() {
    setBusy(true);
    setCopy('checking');
    setMessage('Downloading the app and local question assets. Keep the server open…');
    try {
      const next = await release();
      observe(await navigator.serviceWorker.register(next.worker, { scope: '/', updateViaCache: 'none' }));
    } catch (e) {
      setBusy(false);
      setMessage(`Offline access could not be enabled: ${(e as Error).message}`);
    }
  }
  /** Puts the files of the installed release back in the browser's store, for a copy the browser cleared. A newer release on the computer is installed from Updates instead. */
  async function downloadAgain() {
    setBusy(true);
    setCopy('checking');
    setMessage('Downloading the app again. Keep the server open…');
    try {
      const next = await release();
      if (next.version !== version.current)
        throw Error('The computer has a newer version of the app. Open Updates and choose Update Now: it downloads everything again.');
      const name = (await caches.keys()).find(n => n.startsWith(CACHE_PREFIX + next.version)) ?? CACHE_PREFIX + next.version,
        cache = await caches.open(name);
      await cache.addAll(next.files.map(f => new Request(f.path, { cache: 'reload' })));
      await cache.put(
        '/__inventory.json',
        new Response(JSON.stringify(Object.fromEntries(next.files.map(f => [f.path, f.sha256]))), {
          headers: { 'content-type': 'application/json' },
        }),
      );
      const ok = await copyComplete(next.version, next.files.length);
      setCopy(ok ? 'complete' : 'incomplete');
      setMessage(
        ok ? readyMessage(next.files.length, '') : 'Some files could not be stored. Free some space on this device, then try again.',
      );
    } catch (e) {
      setCopy('incomplete');
      setMessage(`The offline copy could not be downloaded again: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }
  async function check(quiet = false): Promise<{ next: Release | null; lost: string[] } | null> {
    setBusy(true);
    updateFailure.current = '';
    try {
      const next = await release(),
        newer = next.version !== version.current;
      const lost = newer ? strandedSessions(await snapshot(), library, currentVersions(library), next.versions) : [];
      setStranded(lost);
      setAvailable(newer ? next : null);
      if (newer || !quiet)
        setMessage(newer ? 'A newer app is available. It has not been downloaded yet.' : 'The cached app is up to date.');
      return { next: newer ? next : null, lost };
    } catch (e) {
      if (!quiet) setMessage(`Update check failed. Your cached app is still available: ${(e as Error).message}`);
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function apply(target?: Release) {
    if (!(target ?? available) || activity.pending || activity.error) return;
    setBusy(true);
    updateFailure.current = '';
    try {
      const state = getActivity();
      if (state.pending || state.error) throw Error('Wait for saving to finish, then update.');
      if (registration?.active && (await clientCount(registration.active)) > 1)
        throw Error('Close other Prep Room windows before updating.');
      const next = await release(),
        lost = strandedSessions(await snapshot(), library, currentVersions(library), next.versions);
      if (lost.length && !stranded.length) {
        setAvailable(next);
        setStranded(lost);
        setBusy(false);
        setMessage('This update changed since you checked. Read the warning below, then choose Update Anyway.');
        return;
      }
      // Block starting any new work during the install/activation window.
      applying.current = true;
      dialog.current?.showModal();
      setMessage('Downloading only what changed. Keep this window open…');
      const reg = await navigator.serviceWorker.register(next.worker, { scope: '/', updateViaCache: 'none' }).catch(() => {
        throw Error('The update could not be installed, so the app stays as it is. Keep the launcher window open and try again.');
      });
      observe(reg);
      const worker = reg.installing || reg.waiting;
      if (worker?.state === 'installing')
        await new Promise<void>((resolve, reject) => {
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' || worker.state === 'activated') resolve();
            if (worker.state === 'redundant') reject(Error('Update download failed; your previous cache is preserved.'));
          });
        });
      const waiting = reg.waiting;
      setMessage('Downloaded. Opening the updated app…');
      if (waiting) waiting.postMessage({ type: 'ACTIVATE' });
      else if (reg.active && reg.active.scriptURL.endsWith(next.worker)) location.reload();
      else throw Error('The new app could not be activated.');
    } catch (e) {
      applying.current = false;
      setBlocked(false);
      updateFailure.current = (e as Error).message;
      dialog.current?.close();
      setBusy(false);
      setMessage(updateFailure.current);
    }
  }
  /** Shown only once another app window has blocked the switch (the button did nothing while the update was still downloading; the user, 2026-12-05). A worker that already took over needs only the reload. */
  function retryActivation() {
    setBlocked(false);
    setMessage('Opening the updated app…');
    const waiting = registration?.waiting;
    if (waiting) waiting.postMessage({ type: 'ACTIVATE' });
    else location.reload();
  }
  const packaged = import.meta.env.PROD && 'serviceWorker' in navigator,
    on = ready && copy === 'complete',
    missing = ready && copy === 'incomplete';
  if (view === 'offline')
    return (
      <section className="offline-panel" aria-labelledby="offline-title">
        <div className="card-head">
          <h2 id="offline-title">Offline Access</h2>
          <span className={`sync-state ${on ? 'on' : ''}`}>{on ? 'On' : missing ? 'Incomplete' : 'Off'}</span>
        </div>
        <p>
          {import.meta.env.PROD
            ? 'Download the app once while its local server is running. After that, questions, diagrams, writing and saved progress work without the server. Video explanations remain online.'
            : 'For offline access, launch offline.command, then open this address and enable the download. Development mode keeps offline caching disabled.'}
        </p>
        {!import.meta.env.PROD && <p className="hint">Packaged app required.</p>}
        {missing && (
          <p className="hint" role="alert">
            The offline copy on this device is incomplete: the browser may have cleared some of its files. Download it again to repair it.
          </p>
        )}
        {packaged && (
          <div className="backup-actions">
            {!ready && (
              <button className="primary" disabled={busy} onClick={() => void enable()}>
                Enable Offline Access
              </button>
            )}
            {ready && (
              <button className={missing ? 'primary' : ''} disabled={busy || copy === 'checking'} onClick={() => void downloadAgain()}>
                Download Again
              </button>
            )}
            {ready && (
              <button
                disabled={!install}
                onClick={() => {
                  if (install)
                    void install
                      .prompt()
                      .then(() => install.userChoice)
                      .then(() => setInstall(null));
                }}
              >
                Install App
              </button>
            )}
          </div>
        )}
        {ready && !install && (
          <p className="hint">If available, use your browser’s Install App or Add to Dock menu. Installation support varies by browser.</p>
        )}
        {message && <p role="status">{message}</p>}
      </section>
    );
  return (
    <section className="offline-panel" aria-labelledby="updates-title">
      <div className="card-head">
        <h2 id="updates-title">Updates</h2>
        <span className={`sync-state ${available ? 'on' : ''}`}>
          {available ? 'Update available' : registration ? 'Up to date' : 'Not on'}
        </span>
      </div>
      <p>
        New questions, tests and app changes reach this device from the computer&rsquo;s launcher window. Keep it open and both devices on
        the same Wi-Fi.
      </p>
      {version.current && <p className="hint">Installed release: {version.current.slice(0, 8)}.</p>}
      {!registration && (
        <>
          <p>Updates arrive through the offline copy, which is not on yet.</p>
          <div className="backup-actions">
            <button className="primary" onClick={openOffline}>
              Go to Offline Access
            </button>
          </div>
        </>
      )}
      {registration && (
        <div className="backup-actions">
          <button disabled={busy} onClick={() => void check()}>
            Check for App Updates
          </button>
          {available && (
            <button className="primary" disabled={busy || activity.pending || activity.error} onClick={() => void apply()}>
              {stranded.length ? 'Update Anyway' : 'Update Now'}
            </button>
          )}
        </div>
      )}
      {available && (
        <>
          {stranded.length > 0 && (
            <p className="hint" role="alert">
              This update changes the questions behind{' '}
              {stranded.length === 1 ? 'one unfinished session' : `${stranded.length} unfinished sessions`}:{' '}
              {stranded.slice(0, 5).join(', ')}
              {stranded.length > 5 ? `, and ${stranded.length - 5} more` : ''}. They stay saved, but they can no longer be reopened. Finish
              them first, or export a backup.
            </p>
          )}
          <p className="hint">
            Unfinished sessions keep working through an update unless it changes their questions. Close other app tabs before updating.
          </p>
        </>
      )}
      {message && <p role="status">{message}</p>}
      <dialog
        ref={dialog}
        onCancel={e => e.preventDefault()}
        onClose={() => {
          if (applying.current) dialog.current?.showModal();
        }}
        aria-label="Updating Prep Room"
      >
        <h2>Updating Prep Room</h2>
        <p>{message}</p>
        <p>New sessions stay blocked until the updated app opens.</p>
        {blocked && <button onClick={retryActivation}>Retry Activation After Closing Other App Tabs</button>}
      </dialog>
    </section>
  );
}
