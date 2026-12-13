import type { Shape } from '../content/study';

/**
 * The example figures behind Trend Words' pictures (the user, 2026-12-06): one scene for each movement, drawn as a line graph, a bar chart, two pie charts or a table.
 * The Task 1 file holds no figures, so these are ours and the card says so. `v` is the share in each of the five years; `show` are the years the sentence gives,
 * and only those are labelled in the picture (`tests/study-task1.test.ts` checks that every shown value and year is in the sentence).
 */
export const YEARS = [2000, 2005, 2010, 2015, 2020];
export const SUBJECT = 'The share of people who cycle to work';
export type Scene = { v: number[]; show: number[]; text: string };

export const SCENES: Record<Shape, Scene> = {
  up: { v: [24, 30, 44, 48, 62], show: [0, 2, 4], text: 'rose from 24% in 2000 to 44% in 2010 and 62% in 2020' },
  upLot: { v: [15, 18, 24, 52, 70], show: [0, 2, 4], text: 'was 15% in 2000 and 24% in 2010, then soared to 70% in 2020' },
  upSteady: { v: [20, 26, 32, 38, 44], show: [0, 2, 4], text: 'went up steadily from 20% in 2000 to 32% in 2010 and 44% in 2020' },
  top: { v: [30, 46, 60, 49, 38], show: [0, 2, 4], text: 'rose from 30% in 2000 to a peak of 60% in 2010, then fell to 38% in 2020' },
  down: { v: [45, 41, 34, 27, 20], show: [0, 2, 4], text: 'fell from 45% in 2000 to 34% in 2010 and 20% in 2020' },
  downLot: { v: [70, 66, 58, 22, 15], show: [0, 2, 4], text: 'was 70% in 2000 and 58% in 2010, then plunged to 15% in 2020' },
  downSteady: { v: [44, 38, 32, 26, 20], show: [0, 2, 4], text: 'went down steadily from 44% in 2000 to 32% in 2010 and 20% in 2020' },
  bottom: {
    v: [55, 40, 20, 34, 48],
    show: [0, 2, 4],
    text: 'fell from 55% in 2000 to a low of 20% in 2010, then recovered to 48% in 2020',
  },
  wave: { v: [30, 50, 25, 55, 35], show: [0, 1, 2, 3, 4], text: 'was 30% in 2000, 50% in 2005, 25% in 2010, 55% in 2015 and 35% in 2020' },
  flat: { v: [40, 40, 40, 40, 40], show: [0, 4], text: 'stayed at 40% from 2000 to 2020' },
  steep: { v: [26, 29, 32, 62, 65], show: [2, 3], text: 'jumped from 32% in 2010 to 62% in 2015' },
  slight: { v: [30, 30, 31, 32, 33], show: [0, 4], text: 'rose slightly from 30% in 2000 to 33% in 2020' },
  gradual: { v: [26, 28, 31, 34, 37], show: [0, 2, 4], text: 'rose gradually from 26% in 2000 to 31% in 2010 and 37% in 2020' },
};

export type View = 'line' | 'bar' | 'pies' | 'table';
export const VIEWS: readonly View[] = ['line', 'bar', 'pies', 'table'];
/** Two pies show only a start and an end, so they cannot draw a peak, a lowest point or going up and down. */
export const canPie = (shape: Shape) => shape !== 'top' && shape !== 'bottom' && shape !== 'wave';
/** The view a movement is really drawn in: the one chosen, or the line graph where two pies cannot show it. */
export const viewFor = (view: View, shape: Shape): View => (view === 'pies' && !canPie(shape) ? 'line' : view);
