import type { TestDefinition } from './types';

/** The tests in sets, one per book or site, each tile named by what is left after the set's name ("ETS Official Guide Practice Test 1" is "Practice Test 1" under "ETS Official Guide"). A title with no set name is GregMat's. */
export function testSets(tests: TestDefinition[]): { name: string; tests: { test: TestDefinition; name: string }[] }[] {
  const sets = new Map<string, { test: TestDefinition; name: string }[]>();
  for (const test of tests) {
    const m = test.title.match(/^(.+?)\s+(Practice Test \d+)$/),
      set = m ? m[1] : 'GregMat';
    sets.set(set, [...(sets.get(set) ?? []), { test, name: m ? m[2] : test.title }]);
  }
  return [...sets].map(([name, list]) => ({ name, tests: list }));
}
