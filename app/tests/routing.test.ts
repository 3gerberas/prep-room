import { describe, expect, it } from 'vitest';
import { library } from '../src/content/library';
import { routeFor, secondSectionFor } from '../src/engine/routing';
import { realLibrary } from './realLibrary';

describe('routeFor', () => {
  it('splits a 12-question first section into 0-5, 6-8 and 9-12', () => {
    const routes = Array.from({ length: 13 }, (_, correct) => routeFor(correct, 12));
    expect(routes.slice(0, 6)).toEqual(Array(6).fill('easy'));
    expect(routes.slice(6, 9)).toEqual(Array(3).fill('medium'));
    expect(routes.slice(9)).toEqual(Array(4).fill('hard'));
  });
  it('uses exact fractions at the edges for other lengths', () => {
    expect(routeFor(5, 10)).toBe('medium');
    expect(routeFor(4, 10)).toBe('easy');
    expect(routeFor(15, 20)).toBe('hard');
    expect(routeFor(14, 20)).toBe('medium');
  });
  it('rejects impossible scores', () => {
    expect(() => routeFor(13, 12)).toThrow();
    expect(() => routeFor(-1, 12)).toThrow();
    expect(() => routeFor(0, 0)).toThrow();
    expect(() => routeFor(1.5, 12)).toThrow();
  });
});

describe('secondSectionFor', () => {
  it.skipIf(!realLibrary)('finds the matching second section in the same test and subject', () => {
    const first = library.sections['test-3/verbal-first'] ?? library.sections['test-2/verbal-first'];
    expect(secondSectionFor(first, 10, 12, library)?.id).toBe(`${first.testId}/verbal-second-hard`);
    expect(secondSectionFor(first, 2, 12, library)?.id).toBe(`${first.testId}/verbal-second-easy`);
  });
  it.skipIf(!realLibrary)('gives nothing for a second section', () => {
    expect(secondSectionFor(library.sections['test-1/quant-second-easy'], 10, 15, library)).toBeUndefined();
  });
});
