import { expect, it } from 'vitest';
import { reviewNavigation } from '../src/engine/review';
it('steps over excluded indexes and stops at the filtered boundaries', () => {
  expect(reviewNavigation([0, 2, 8], 2)).toEqual({ index: 2, previous: 0, next: 8 });
  expect(reviewNavigation([0, 2, 8], 0).previous).toBeNull();
  expect(reviewNavigation([0, 2, 8], 8).next).toBeNull();
});
it('moves to the first matching question when the current question is excluded', () => {
  expect(reviewNavigation([2, 8], 4)).toEqual({ index: 2, previous: null, next: 8 });
});
it('represents an empty filter without a fabricated question', () => {
  expect(reviewNavigation([], 3)).toEqual({ index: null, previous: null, next: null });
});
it('a single match has no previous or next question', () => {
  expect(reviewNavigation([8], 8)).toEqual({ index: 8, previous: null, next: null });
});
