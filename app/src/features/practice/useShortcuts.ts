import { useEffect, useRef } from 'react';
import { blocksQuestionShortcuts } from '../../components/shortcutScope';

interface Keys {
  review: boolean;
  go: (step: number) => void;
  mark: () => void;
}

/** N and P step through questions (and repeat when held), M marks (once per press). Ignored while typing or in a dialog. A practice screen exists only while it is on screen, so unlike the desk's own keys it needs no check that it is visible. Number keys live with the question (`useNumberKeys`). */
export function useShortcuts(keys: Keys) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = blocksQuestionShortcuts(target);
      if (typing || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
      const { review, go, mark } = latest.current,
        key = e.key.toLowerCase();
      if (key === 'n') go(1);
      else if (key === 'p') go(-1);
      else if (key === 'm' && !review && !e.repeat) mark(); // a held M is one press: marking toggles, so repeats would undo it
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
