import { useEffect, useState } from 'react';
import { library } from '../../content/library';
import { BLOCKED, computerCode, pair, syncNow, unpair, useSync } from '../../storage/sync';

/** "2 minutes ago", for the last sync. */
export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  return new Date(iso).toLocaleDateString();
}

/** Sync between this browser and the progress file of the computer that runs the launcher (and so with any other paired device). The computer shows the pairing code; a phone asks for it once. */
export function SyncCard() {
  const sync = useSync(),
    [code, setCode] = useState<string | null>(null),
    [typed, setTyped] = useState(''),
    [, tick] = useState(0);
  useEffect(() => {
    void computerCode().then(setCode);
    const timer = setInterval(() => tick(n => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);
  const start = (value: string) => {
    if (pair(value)) void syncNow(library);
  };
  return (
    <section className="backup-card sync-card" aria-labelledby="backup-sync">
      <div className="card-head">
        <h2 id="backup-sync">Sync</h2>
        <span className={`sync-state ${sync.paired ? 'on' : ''}`}>{sync.paired ? 'On' : 'Off'}</span>
      </div>
      <p>Keep a copy of your GRE and IELTS sessions, answers and essays in a file on your Mac. Speaking recordings are not included.</p>
      {!sync.available && !sync.message && (
        <p className="backup-note bad" role="status">
          {BLOCKED}
        </p>
      )}
      {code && (
        <p className="sync-code">
          Pairing code for your phone <b>{code}</b>
        </p>
      )}
      {sync.paired && <p className="sync-last">{sync.last ? `Last synced ${ago(sync.last)}.` : 'Not synced yet.'}</p>}
      {!sync.paired && !code && (
        <form
          className="sync-pair"
          onSubmit={e => {
            e.preventDefault();
            if (typed.trim()) start(typed);
          }}
        >
          <label>
            Pairing Code
            <input
              value={typed}
              onChange={e => setTyped(e.target.value)}
              placeholder="ABCD-EFGH"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button className="primary" disabled={!typed.trim()}>
            Pair This Device
          </button>
          <p className="hint">The code is on your computer: open Prep Room there, then Progress, Backups.</p>
        </form>
      )}
      {(sync.paired || code) && (
        <div className="backup-actions">
          {sync.paired ? (
            <>
              <button className="primary" disabled={sync.busy} onClick={() => void syncNow(library)}>
                Sync Now
              </button>
              <button disabled={sync.busy} onClick={unpair}>
                Turn Off Sync
              </button>
            </>
          ) : (
            <button className="primary" onClick={() => start(code!)}>
              Turn On Sync
            </button>
          )}
        </div>
      )}
      {sync.message && (
        <p className={`backup-note ${sync.failed ? 'bad' : ''}`} role="status">
          {sync.message}
        </p>
      )}
      <p className="hint">
        Nothing goes on the internet. Sync runs while the computer&rsquo;s launcher window is open: when the app opens, and after your
        answers are saved.
      </p>
    </section>
  );
}
