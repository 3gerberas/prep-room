import { createContext, type RefObject } from 'react';

/** A mounted session can be hidden while its timer and save queue keep running. */
export const ShortcutScope = createContext<RefObject<HTMLElement | null> | null>(null);
export function isShortcutScopeVisible(scope: RefObject<HTMLElement | null> | null): boolean {
  const root = scope?.current;
  return !!root && !root.closest('[hidden]') && root.getClientRects().length > 0;
}

/** Calculator controls own keyboard input even when focus is on a button or drag handle. */
export function blocksQuestionShortcuts(target: HTMLElement): boolean {
  return (
    target.isContentEditable ||
    !!target.closest('.calculator-wrap, .calculator, .match-pick') ||
    target.matches('textarea, select, input:not([type="radio"], [type="checkbox"])')
  );
}
