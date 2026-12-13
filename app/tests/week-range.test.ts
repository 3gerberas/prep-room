import { describe, expect, it } from 'vitest';
import { weekRange } from '../src/features/progress/PerformanceCharts';
import { weekStart } from '../src/engine/performance';

describe('a week on the Performance chart', () => {
  it('runs Monday to Sunday: a Saturday belongs to the week of the Monday before it', () => {
    expect(weekStart(new Date(2026, 10, 21)).getDate()).toBe(16); // Saturday 21 November 2026 is in the week of Monday 16 November
  });
  it('is shown by its first and last days, with the month once, or twice across two months', () => {
    expect(weekRange('2026-11-16')).toMatch(/^Nov 16 – 22$/);
    expect(weekRange('2026-10-26')).toMatch(/^Oct 26 – Nov 1$/);
  });
});
