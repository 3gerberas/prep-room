import { afterEach, describe, expect, it, vi } from 'vitest';
import { getActivity, setActivity } from '../src/storage/activity';

describe('a running clock reported by a page', () => {
  afterEach(() => vi.useRealTimers());
  const running = { pending: false, error: false, active: true, timed: true };
  it('stops counting as running when its time is up, though nothing reports again', () => {
    vi.useFakeTimers();
    setActivity('clock', running, Date.now() + 60_000);
    vi.advanceTimersByTime(59_000);
    expect(getActivity().timed).toBe(true);
    vi.advanceTimersByTime(1_000);
    expect(getActivity()).toMatchObject({ timed: false, active: true });
  });
  it('follows the newest report', () => {
    vi.useFakeTimers();
    setActivity('clock', running, Date.now() + 1_000);
    setActivity('clock', running, Date.now() + 120_000);
    vi.advanceTimersByTime(5_000);
    expect(getActivity().timed).toBe(true);
    setActivity('clock', { ...running, timed: false });
    expect(getActivity().timed).toBe(false);
  });
});
