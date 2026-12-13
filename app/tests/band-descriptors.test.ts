import { describe, expect, it } from 'vitest';
import { conversions, DESCRIBED_BANDS, descriptors } from '../src/content/bandDescriptors';
import { realLibrary } from './realLibrary';

const names = (skill: keyof typeof descriptors) => descriptors[skill].map(c => c.name);

describe('band descriptors', () => {
  it.skipIf(!realLibrary)('gives each skill its four criteria', () => {
    expect(names('speaking')).toEqual(['Fluency & Coherence', 'Lexical Resource', 'Grammar & Accuracy', 'Pronunciation']);
    expect(names('task1')).toEqual(['Task Achievement', 'Coherence & Cohesion', 'Lexical Resource', 'Grammar & Accuracy']);
    expect(names('task2')).toEqual(['Task Response', 'Coherence & Cohesion', 'Lexical Resource', 'Grammar & Accuracy']);
  });
  it('describes bands 9 to 5 and no other, each point once', () => {
    for (const criterion of Object.values(descriptors).flat()) {
      expect(Object.keys(criterion.bands).sort()).toEqual([...DESCRIBED_BANDS].sort());
      for (const lines of Object.values(criterion.bands)) {
        expect(lines.length).toBeGreaterThan(0);
        expect(new Set(lines).size).toBe(lines.length);
        for (const line of lines) expect(line).toMatch(/^[A-Z].*[^.]$/);
      }
    }
  });
  it('keeps Writing Task 1 to the Academic wording', () => {
    const lines = descriptors.task1.flatMap(c => Object.values(c.bands).flat());
    expect(lines.filter(l => /GT:|General Training|Academic:/.test(l))).toEqual([]);
  });
  it.skipIf(!realLibrary)('asks for an overview in Task 1 band 7', () => {
    expect(descriptors.task1[0].bands['7'].some(line => /overview/i.test(line))).toBe(true);
  });
  it.each(['listening', 'reading'] as const)('runs the %s table from band 9.0 to 5.0 with no gap in the scores', skill => {
    const rows = conversions[skill];
    expect(rows.map(r => r[0])).toEqual(['9.0', '8.5', '8.0', '7.5', '7.0', '6.5', '6.0', '5.5', '5.0']);
    const ranges = rows.map(r => r[1].split('–').map(Number));
    expect(ranges[0][1]).toBe(40);
    ranges.slice(1).forEach(([low, high], i) => {
      expect(high).toBe(ranges[i][0] - 1);
      expect(low).toBeLessThanOrEqual(high);
    });
  });
});
