import { useEffect, useState } from 'react';
import { release } from './release';

/**
 * Whether the computer's launcher serves a newer release than the one this browser installed. Only a packaged app with offline access on has an installed
 * release; the development server has none, so there is nothing to offer. Asked when the app opens, when the window is focused again, and every ten minutes.
 */
export function useUpdateAvailable(): boolean {
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let installed = '',
      stopped = false;
    const compare = async () => {
      if (!installed) return;
      try {
        const next = await release();
        if (!stopped) setNewer(next.version !== installed);
      } catch {
        /* the launcher is not reachable (offline, or closed): no button, and the installed app keeps working */
      }
    };
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'OFFLINE_READY') {
        installed = e.data.version;
        void compare();
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    void navigator.serviceWorker.getRegistration('/').then(reg => reg?.active?.postMessage({ type: 'STATUS' }));
    const again = () => {
        void compare();
      },
      timer = setInterval(again, 10 * 60_000);
    window.addEventListener('focus', again);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('focus', again);
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, []);
  return newer;
}
