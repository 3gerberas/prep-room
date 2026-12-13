import React, { createContext, useContext, useRef } from 'react';
import type { Shape } from '../../content/study';
import type { TrendGroupView } from '../../engine/studyTask1';
import { canPie, SCENES, SUBJECT, viewFor, VIEWS, YEARS, type Scene, type View } from '../../engine/trendScenes';
import { useRemembered } from '../../storage/remembered';

/**
 * Trend Words' pictures (the user, 2026-12-06, from `mockups/ielts-study-diagrams.html`): every movement drawn as a line graph, a bar chart, two pie charts or a table.
 * One choice, remembered as `study-diagram`, serves Read, Cards and Write. A drawing labels only the values its sentence gives; in a Write card nothing is labelled.
 */
const Choice = createContext<{ view: View; setView: (v: View) => void }>({ view: 'line', setView: () => undefined });
export function DiagramChoice({ children }: { children: React.ReactNode }) {
  const [view, setView] = useRemembered<View>('study-diagram', 'line', v => VIEWS.includes(v as View));
  return <Choice.Provider value={{ view, setView }}>{children}</Choice.Provider>;
}

/** The drawing keeps the same room (22) from the box on every side: the axis words at the left, the gridlines' ends at the right, the top line, the years at the foot. */
const W = 320,
  H = 190,
  L = 51,
  R = 22,
  T = 26,
  B = 38,
  YMAX = 80;
/** The five years sit evenly inside the plot, with the same room at both ends, so no label touches the axis or the edge. */
const px = (i: number) => L + 24 + (i * (W - L - R - 48)) / 4,
  py = (v: number) => T + (H - T - B) * (1 - v / YMAX);
const Axes = ({ labelled, at = px }: { labelled: boolean; at?: (i: number) => number }) => (
  <>
    {[0, 20, 40, 60, 80].map(t => (
      <React.Fragment key={t}>
        <line className={`ax${t ? '' : ' base'}`} x1={L} x2={W - R} y1={py(t)} y2={py(t)} />
        {labelled && (
          <text className="tx" x={L - 6} y={py(t) + 4} textAnchor="end">
            {t}%
          </text>
        )}
      </React.Fragment>
    ))}
    {YEARS.map((y, i) => (
      <text key={y} className="tx" x={at(i)} y={H - 22} textAnchor="middle">
        {y}
      </text>
    ))}
  </>
);

function Line({ s, shape, labelled }: { s: Scene; shape: Shape; labelled: boolean }) {
  const hi = shape === 'top' ? s.v.indexOf(Math.max(...s.v)) : shape === 'bottom' ? s.v.indexOf(Math.min(...s.v)) : -1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <Axes labelled={labelled} />
      <polyline className="ln" points={s.v.map((x, i) => `${px(i)},${py(x)}`).join(' ')} />
      {s.v.map((x, i) => (
        <circle
          key={i}
          className={`dot${s.show.includes(i) ? ' on' : ''}${i === hi ? ' hi' : ''}`}
          cx={px(i)}
          cy={py(x)}
          r={i === hi ? 6 : s.show.includes(i) ? 4.5 : 3}
        />
      ))}
    </svg>
  );
}
function Bars({ s, labelled }: { s: Scene; labelled: boolean }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <Axes labelled={labelled} />
      {s.v.map((x, i) => (
        <rect
          key={i}
          className={`bar${s.show.includes(i) ? ' on' : ''}`}
          x={px(i) - 15}
          y={py(x)}
          width="30"
          height={py(0) - py(x)}
          rx="3"
        />
      ))}
    </svg>
  );
}
/** A pie of three slices: the share (blue) and the rest split in two greys, which are not labelled. The share's number sits in a small chip at the centre, so both pies carry it in the same place. */
function Pie({ cx, v, labelled }: { cx: number; v: number; labelled: boolean }) {
  let a = -Math.PI / 2;
  const r = 54,
    cy = 78;
  return (
    <>
      {[v, (100 - v) * 0.6, (100 - v) * 0.4].map((p, k) => {
        const b = a + (p / 100) * 2 * Math.PI,
          d = `M${cx} ${cy}L${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}A${r} ${r} 0 ${p > 50 ? 1 : 0} 1 ${cx + r * Math.cos(b)} ${cy + r * Math.sin(b)}Z`;
        a = b;
        return <path key={k} className={`s${k}`} d={d} />;
      })}
      {labelled && (
        <>
          <rect className="chip" x={cx - 23} y={cy - 12} width="46" height="24" rx="12" />
          <text className="in" x={cx} y={cy + 4.5} textAnchor="middle">
            {v}%
          </text>
        </>
      )}
    </>
  );
}
function Pies({ s, labelled }: { s: Scene; labelled: boolean }) {
  const ends = [s.show[0], s.show[s.show.length - 1]];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {ends.map((i, k) => (
        <React.Fragment key={i}>
          <Pie cx={k ? 240 : 80} v={s.v[i]} labelled={labelled} />
          <text className="yr" x={k ? 240 : 80} y="160" textAnchor="middle">
            {YEARS[i]}
          </text>
        </React.Fragment>
      ))}
      <path className="arrow" d="M138 78h44m-8-6l8 6-8 6" />
    </svg>
  );
}
/** A complete table: a header row of the years its sentence gives, a row of the shares, every cell ruled. The numbers show here even in a Write card: a table cannot show a direction without them. */
function Table({ s }: { s: Scene }) {
  return (
    <table className={`t1-table${s.show.length > 3 ? ' wide' : ''}`}>
      <thead>
        <tr>
          <th scope="col">Cycle to work</th>
          {s.show.map(i => (
            <th key={i} scope="col">
              {YEARS[i]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Share of people</th>
          {s.show.map(i => (
            <td key={i}>{s.v[i]}%</td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

const ICONS: Record<View, [string, string, string]> = {
  // the button's name, its short word, its icon
  line: ['Line Graph', 'Line', 'M3 17l5-6 4 3 8-9'],
  bar: ['Bar Chart', 'Bars', 'M5 20V11M12 20V5M19 20v-9'],
  pies: ['Pie Charts', 'Pies', 'M12 3a9 9 0 1 0 9 9h-9zM15 3.4A9 9 0 0 1 20.6 9H15z'],
  table: ['Table', 'Table', 'M3 5h18v14H3zM3 10h18M9 5v14'],
};
/** The four views as one row of equal icon buttons under a picture (Left and Right move between them); Pie Charts is dimmed where two pies cannot draw the movement. */
export function ViewSwitch({ shape }: { shape?: Shape }) {
  const { view, setView } = useContext(Choice),
    group = useRef<HTMLDivElement>(null);
  const open = VIEWS.filter(v => !(v === 'pies' && shape && !canPie(shape))),
    now = shape ? viewFor(view, shape) : view;
  const move = (e: React.KeyboardEvent) => {
    const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
    if (!d) return;
    e.preventDefault();
    const to = open[(open.indexOf(now) + d + open.length) % open.length];
    setView(to);
    requestAnimationFrame(() => group.current?.querySelector<HTMLButtonElement>(`[data-view="${to}"]`)?.focus());
  };
  return (
    <div ref={group} className="t1-views" role="radiogroup" aria-label="Diagram" onKeyDown={move}>
      {VIEWS.map(v => {
        const off = !open.includes(v),
          [name, short, d] = ICONS[v];
        return (
          <button
            key={v}
            type="button"
            role="radio"
            data-view={v}
            aria-checked={now === v}
            aria-label={name}
            disabled={off}
            title={off ? 'Two pies show only the start and the end, so they cannot draw this movement.' : undefined}
            onClick={() => setView(v)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={d} />
            </svg>
            <span>{short}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The picture of a movement in the chosen view, with its sentence under it when labelled; `switcher` puts the four buttons under the picture. */
export function TrendFigure({ shape, labelled, switcher }: { shape: Shape; labelled: boolean; switcher?: boolean }) {
  const { view } = useContext(Choice),
    s = SCENES[shape],
    use = viewFor(view, shape),
    fell = use !== view;
  const draw =
    use === 'line' ? (
      <Line s={s} shape={shape} labelled={labelled} />
    ) : use === 'bar' ? (
      <Bars s={s} labelled={labelled} />
    ) : use === 'pies' ? (
      <Pies s={s} labelled={labelled} />
    ) : (
      <Table s={s} />
    );
  return (
    <div className="t1-figure">
      <figure className="t1-fig" role="img" aria-label={labelled ? `${SUBJECT} ${s.text}.` : `${ICONS[use][0]} of the movement`}>
        {draw}
      </figure>
      {switcher && <ViewSwitch shape={shape} />}
      {use === 'pies' && <p className="t1-note-line">Blue slice: people who cycle to work. Grey: everyone else.</p>}
      {fell && <p className="t1-note-line">Two pies show only the start and the end, so this movement is drawn as a line graph.</p>}
      {labelled && (
        <p className="t1-cap">
          {SUBJECT} {s.text}.
        </p>
      )}
    </div>
  );
}

/** Every word of a movement by part of speech, in equal boxes; the word `only` is marked. */
export function TrendWords({ group, only }: { group: TrendGroupView; only?: string }) {
  return (
    <div className="t1-words">
      {group.parts.map(p => (
        <div key={p.name} className="t1-part">
          <h4>
            {p.name}
            {p.sub && <small>{p.sub}</small>}
          </h4>
          <ul className="t1-chips">
            {p.words.map(w => (
              <li key={w} className={w === only ? 'on' : undefined}>
                {w}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {group.note && <p className="t1-gnote">{group.note}</p>}
    </div>
  );
}
