import { useContext, useLayoutEffect, useRef } from 'react';
import { blocksQuestionShortcuts, isShortcutScopeVisible, ShortcutScope } from './shortcutScope';

interface Moves {
  back: () => void;
  next: () => void;
  backDisabled: boolean;
  nextDisabled: boolean;
}

/**
 * Left and up arrows go back, right and down arrows go forward. They also stop a focused answer choice from
 * changing, which is what the browser would otherwise do. Ignored while typing, in a dialog,
 * or on the movable calculator's handle. Vertical arrows scroll a focused passage. A closed drop-down keeps Up and Down (they open it) but lets Left
 * and Right go on, so after picking an answer the next arrow still moves.
 * When the arrow was pressed with a Back, Next or numbered button focused, focus moves to the desk, so the ring does not
 * stay on a button the question has already left (the dark box on the current number shows where you are).
 */
export function useArrowKeys(moves: Moves) {
  const scope = useContext(ShortcutScope);
  const latest = useRef(moves);
  latest.current = moves;
  useLayoutEffect(() => {
    // before the screen is painted, so a key pressed the moment the question appears is not lost
    const onKey = (e: KeyboardEvent) => {
      if (!isShortcutScopeVisible(scope)) return;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) || e.defaultPrevented) return; // a wide formula that scrolled has already used the key
      const target = e.target as HTMLElement;
      const sideways = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      const typing = blocksQuestionShortcuts(target) && !(sideways && target.matches('.match-pick:not(.open) > .match-blank'));
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && target.closest('.desk-passage')) return;
      if (
        typing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        target.closest('[data-drag]') ||
        document.querySelector('dialog[open]')
      )
        return;
      e.preventDefault();
      const { back, next, backDisabled, nextDisabled } = latest.current;
      const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
      if (forward ? !nextDisabled : !backDisabled) (forward ? next : back)();
      if (target.closest('.desk-strip')) scope?.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scope]);
}
