import { describe, expect, it } from 'vitest';
import { centeringShift, gapsOf, shownSize } from '../src/components/figureCenter';
import { nextStep, ZOOM_LEVELS } from '../src/components/FigureZoom';

/** A white bitmap with one black mark covering columns x0..x1 and rows y0..y1. */
function bitmap(width: number, height: number, x0: number, x1: number, y0: number, y1: number) {
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) rgba.set([0, 0, 0, 255], (y * width + x) * 4);
  return rgba;
}

describe('white space around a drawing', () => {
  it('is measured on each side as a fraction of the drawing', () => {
    const gaps = gapsOf(bitmap(100, 50, 20, 59, 10, 29), 100, 50)!;
    expect(gaps.left).toBeCloseTo(0.2);
    expect(gaps.right).toBeCloseTo(0.4);
    expect(gaps.top).toBeCloseTo(0.2);
    expect(gaps.bottom).toBeCloseTo(0.4);
  });
  it('is not found in a blank bitmap', () => {
    expect(gapsOf(bitmap(10, 10, 0, -1, 0, -1), 10, 10)).toBeNull();
  });
  it('ignores pale shading and faint edges', () => {
    const rgba = bitmap(10, 10, 4, 5, 4, 5);
    rgba.set([240, 240, 240, 255], 0);
    expect(gapsOf(rgba, 10, 10)!.left).toBeCloseTo(0.4);
  });
});

describe('moving a drawing to the middle', () => {
  it('shifts toward the side with more white space, by half the difference', () => {
    const right = centeringShift({ left: 0.1, right: 0.3, top: 0.2, bottom: 0.2 }, { width: 600, height: 200 });
    expect(right.x).toBeCloseTo(60);
    expect(right.y).toBeCloseTo(0);
    const left = centeringShift({ left: 0.3, right: 0.1, top: 0.1, bottom: 0.3 }, { width: 600, height: 200 });
    expect(left.x).toBeCloseTo(-60);
    expect(left.y).toBeCloseTo(20);
  });
  it('is no shift for a drawing already centered', () => {
    const none = centeringShift({ left: 0.25, right: 0.25, top: 0.1, bottom: 0.1 }, { width: 500, height: 100 });
    expect(none.x).toBeCloseTo(0);
    expect(none.y).toBeCloseTo(0);
  });
  it('uses the size the drawing is shown at, not the size of its box', () => {
    expect(shownSize({ width: 700, height: 400 }, 1.5)).toEqual({ width: 600, height: 400 });
    expect(shownSize({ width: 300, height: 400 }, 1.5)).toEqual({ width: 300, height: 200 });
  });
});

describe('zoom steps', () => {
  it('start at the size that fits the screen and only grow from there', () => {
    expect(ZOOM_LEVELS[0]).toBe(1);
    expect([...ZOOM_LEVELS].sort((a, b) => a - b)).toEqual(ZOOM_LEVELS);
  });
  it('stop at both ends', () => {
    expect(nextStep(0, -1)).toBe(0);
    expect(nextStep(ZOOM_LEVELS.length - 1, 1)).toBe(ZOOM_LEVELS.length - 1);
    expect(nextStep(1, 1)).toBe(2);
    expect(nextStep(2, -1)).toBe(1);
  });
});
