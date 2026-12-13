import React from 'react';
import { COMPASS } from '../../engine/studyTask1';

const DIRECTIONS: [string, number][] = [
  ['N', 0],
  ['NE', 45],
  ['E', 90],
  ['SE', 135],
  ['S', 180],
  ['SW', 225],
  ['W', 270],
  ['NW', 315],
];
const point = (angle: number, r: number) => [110 + r * Math.sin((angle * Math.PI) / 180), 110 - r * Math.cos((angle * Math.PI) / 180)];

/** The drawing: eight spokes and a needle turned to `angle`; the letter of the direction `at` is marked. */
function Dial({ at, angle, drag, ...svg }: { at: number; angle: number; drag?: boolean } & React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 220 220" aria-hidden="true" {...svg}>
      <circle className="ring" cx="110" cy="110" r="74" />
      {DIRECTIONS.map(([d, a]) => {
        const [x1, y1] = point(a, 20),
          [x2, y2] = point(a, 74),
          [tx, ty] = point(a, d.length === 1 ? 95 : 94);
        return (
          <React.Fragment key={d}>
            <line className="spoke" x1={x1} y1={y1} x2={x2} y2={y2} />
            <text className={`${d.length === 1 ? '' : 'minor'}${a === at * 45 ? ' on' : ''}`} x={tx} y={ty}>
              {d}
            </text>
          </React.Fragment>
        );
      })}
      <g className={`needle${drag ? ' drag' : ''}`} style={{ transform: `rotate(${angle}deg)` }}>
        <path className="tail" d="M110 150 L103 110 L117 110 Z" />
        <path className="arrow" d="M110 38 L119 110 L101 110 Z" />
        <circle className="tip" cx="110" cy="38" r="7" />
      </g>
      <circle className="hub" cx="110" cy="110" r="5" />
    </svg>
  );
}

/** A compass on a card, its needle at direction `at` (0 is north, clockwise); nothing to press. */
export const FixedCompass = ({ at }: { at: number }) => (
  <div className="study-dial">
    <Dial at={at} angle={at * 45} />
  </div>
);

/** The compass: its needle is dragged (or pointed with the arrow keys) and snaps to one of the eight directions, which `onPoint` reports. `locked` stops it moving. */
export function Compass({ at, onPoint, locked }: { at: number; onPoint: (i: number) => void; locked?: boolean }) {
  const [angle, setAngle] = React.useState(at * 45),
    [drag, setDrag] = React.useState(false),
    dragging = React.useRef(false);
  const grab = (on: boolean) => {
    dragging.current = on;
    setDrag(on);
    if (!on) setAngle(at * 45);
  };
  React.useEffect(() => {
    if (!dragging.current) setAngle(at * 45);
  }, [at]);
  const aim = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(),
      dx = e.clientX - (box.left + box.width / 2),
      dy = e.clientY - (box.top + box.height / 2);
    const a = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    setAngle(a);
    onPoint(Math.round(a / 45) % 8);
  };
  const keys = (e: React.KeyboardEvent) => {
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowUp'
        ? at + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
          ? at - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? 7
              : null;
    if (locked || to === null || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    onPoint((to + 8) % 8);
  };
  return (
    <div
      className="t1-dial"
      role="slider"
      tabIndex={locked ? -1 : 0}
      aria-label="Compass Needle"
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={7}
      aria-valuenow={at}
      aria-valuetext={`pointing ${COMPASS[at]}`}
      aria-disabled={locked || undefined}
      onKeyDown={keys}
    >
      <Dial
        at={at}
        angle={angle}
        drag={drag}
        aria-hidden="true"
        onPointerDown={e => {
          if (locked) return;
          grab(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          aim(e);
        }}
        onPointerMove={e => {
          if (dragging.current) aim(e);
        }}
        onPointerUp={() => grab(false)}
        onPointerCancel={() => grab(false)}
      />
    </div>
  );
}
