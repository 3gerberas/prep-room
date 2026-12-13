import { useState } from 'react';

/** A choice kept on this device (not in saved sessions), so leaving a page and coming back finds the same screen. */
export function useRemembered<T extends string>(
  key: string,
  initial: T,
  valid: (value: string) => boolean = () => true,
): [T, (value: T) => void] {
  const [value, set] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved !== null && valid(saved) ? (saved as T) : initial;
    } catch {
      return initial;
    }
  });
  return [
    value,
    next => {
      set(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        /* the choice just is not remembered */
      }
    },
  ];
}
/** Sets a remembered choice from elsewhere, before the page that reads it opens (Performance's Retry button presets the Retry filters). */
export function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* the choice just is not remembered */
  }
}
