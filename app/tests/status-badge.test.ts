import { describe, expect, it } from 'vitest';
import { scoreTone } from '../src/components/StatusBadge';

describe('the colour of a score pill: red under 50%, yellow from 50% to under 90%, green from 90%', () => {
  it('is red under half', () => {
    expect(scoreTone(0, 40)).toBe('low');
    expect(scoreTone(4, 12)).toBe('low');
    expect(scoreTone(19, 40)).toBe('low');
    expect(scoreTone(49, 100)).toBe('low');
  });
  it('is yellow from half up to just under 90%', () => {
    expect(scoreTone(1, 2)).toBe('mid');
    expect(scoreTone(51, 100)).toBe('mid');
    expect(scoreTone(9, 12)).toBe('mid');
    expect(scoreTone(89, 100)).toBe('mid');
    expect(scoreTone(179, 200)).toBe('mid'); // 89.5%
  });
  it('is green from 90% up', () => {
    expect(scoreTone(9, 10)).toBe('high');
    expect(scoreTone(36, 40)).toBe('high');
    expect(scoreTone(40, 40)).toBe('high');
  });
  it('treats nothing to score as red, not an error', () => {
    expect(scoreTone(0, 0)).toBe('low');
  });
});
