import React, { useState } from 'react';
import type { Example, MapSheet, Numbers, Structure, TrendChart, Trends } from '../../content/study';
import { COMPASS, compassSentences, trendGroupViews, type TrendGroupView } from '../../engine/studyTask1';
import { emphasis, emphasisOf } from '../../engine/studyMark';
import { Compass } from './Compass';
import { Inline } from './StudyText';
import { TrendFigure, TrendWords, ViewSwitch } from './TrendFigure';

/** The reading sheets of IELTS Writing Task 1 (Report Structure, Trend Words, Numbers and Dates, Describing Maps) and the answers on their cards. */
const Chips = ({ words }: { words: readonly string[] }) => (
  <ul className="chips">
    {words.map(w => (
      <li key={w}>{w}</li>
    ))}
  </ul>
);
const Part = ({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) => (
  <section className="sheet-part">
    <h3>{title}</h3>
    {note && <p className="part-note">{note}</p>}
    {children}
  </section>
);
/** A pair of sentences: the habit to drop, struck through, and what to write. */
const Instead = ({ instead, write }: { instead?: string; write: string }) => (
  <div className="t1-pair">
    {instead && (
      <p>
        <b>Instead of:</b> <s>{instead}</s>
      </p>
    )}
    <p>
      <b>Write:</b> {write}
    </p>
  </div>
);
const Examples = ({ rows }: { rows: readonly (readonly [string, string])[] }) => (
  <details className="t1-examples">
    <summary>Examples</summary>
    <ul>
      {rows.map(([w, s], i) => (
        <li key={i}>
          <b>{w}:</b> <Inline text={emphasis(s, w)} />
        </li>
      ))}
    </ul>
  </details>
);

const START = { Start: 'the given', Presentation: 'pie chart', Verb: 'illustrates', Description: 'the proportion of' };
type Pick = typeof START;

/** The introduction builder: one word from each column makes the sentence. */
function Builder({ build }: { build: Structure['build'] }) {
  const [pick, setPick] = useState<Pick>(START),
    sentence = `The ${pick.Start.replace(/^the /, '')} ${pick.Presentation} ${pick.Verb} ${pick.Description}`;
  return (
    <div className="t1-build" role="group" aria-label="Build an Introduction">
      <div className="t1-build-cols">
        {(Object.keys(build) as (keyof Pick)[]).map(k => (
          <div key={k}>
            <h4>{k}</h4>
            <ul>
              {build[k].map(w => (
                <li key={w}>
                  <button type="button" aria-pressed={pick[k] === w} onClick={() => setPick({ ...pick, [k]: w })}>
                    {w}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="t1-sentence" aria-live="polite">
        {sentence} <i>…your topic</i>.
      </p>
    </div>
  );
}

export function StructureSheet({ data }: { data: Structure }) {
  return (
    <>
      <div className="t1-budget" role="img" aria-label={data.budget.map(b => `${b.name}, ${b.words}, ${b.sentences}`).join('; ')}>
        {data.budget.map(b => (
          <div key={b.name}>
            <b>{b.name}</b>
            <span>{b.words}</span>
            <em>{b.sentences}</em>
          </div>
        ))}
      </div>
      <p className="t1-budget-note">
        {data.total} {data.totalSentences}
      </p>
      <ol className="t1-steps">
        {data.steps.map((s, i) => (
          <li key={s.title} className={`t1-step${s.none ? ' none' : ''}`}>
            <span className="t1-no" aria-hidden={s.none || undefined}>
              {s.none ? '×' : i + 1}
            </span>
            <div>
              <h3>
                {s.title}
                {s.aside && <small>{s.aside}</small>}
              </h3>
              <p>{s.text}</p>
              {s.build && <Builder build={data.build} />}
              {s.write && <Instead instead={s.instead} write={s.write} />}
              {s.chips && <Chips words={s.chips} />}
              {s.examples && <Examples rows={s.examples} />}
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

const examplesOf = (words: readonly Example[]) => words.flatMap(w => (w.eg ?? []).map(s => [w.w, s] as const));

/** A movement: its picture in the chosen view (labelled with the figures of its sentence), all its words by part of speech, then the file's examples. */
function Group({ g, rows }: { g: TrendGroupView; rows: readonly (readonly [string, string])[] }) {
  return (
    <section className="t1-group">
      <h3>{g.name}</h3>
      <div className="t1-body">
        <div className="t1-pic">
          <TrendFigure shape={g.shape} labelled switcher />
        </div>
        <div>
          <TrendWords group={g} />
          {rows.length > 0 && <Examples rows={rows} />}
        </div>
      </div>
    </section>
  );
}

/** A small line chart, drawn from the points of its sentence: only the values the file gives are labelled, the line between them is a sketch. */
function Chart({ c }: { c: TrendChart }) {
  const W = 320,
    H = 150,
    L = 20,
    R = 20,
    T = 14,
    B = 26,
    max = Math.max(...c.line.map(p => p[1])) * 1.15;
  const x = (i: number) => L + (i * (W - L - R)) / 11,
    y = (v: number) => H - B - (v / max) * (H - B - T),
    value = (i: number) => c.line.find(p => p[0] === i)![1];
  return (
    <figure className="t1-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${c.title}: ${c.says}`}>
        <line className="axis" x1={L} y1={T} x2={L} y2={H - B} />
        <line className="axis" x1={L} y1={H - B} x2={W - R} y2={H - B} />
        {[...c.months].map((m, i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle">
            {m}
          </text>
        ))}
        <polyline className="line" points={c.line.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')} />
        {c.labels.map(([i, text]) => {
          const end = i === 11,
            falling = end && c.line.length > 1 && c.line[c.line.length - 2][1] > value(i); // a falling line's last label goes under it, clear of the line
          const room = y(value(i)) + 17 < H - B - 2; // else the label sits left of the point, under the line, above the axis
          return (
            <React.Fragment key={i}>
              <circle className="dot" cx={x(i)} cy={y(value(i))} r="3.6" />
              <text
                className="val"
                x={x(i) + (end ? (falling && !room ? -10 : -6) : 8)}
                y={y(value(i)) + (falling ? (room ? 17 : 9) : -8)}
                textAnchor={end ? 'end' : 'start'}
              >
                {text}
              </text>
            </React.Fragment>
          );
        })}
      </svg>
      <figcaption>
        <strong>{c.title}</strong>
        <span className="t1-axis">{c.axis}</span>
        <p>{c.says}</p>
        {c.more.map(m => (
          <p key={m}>
            <em>{m}</em>
          </p>
        ))}
      </figcaption>
    </figure>
  );
}

/** A sentence pattern as a table: one column for each part of the sentence, in order, its choices stacked under the heading, at every width (a narrow window scrolls the table inside its box, never the page); a choice is never broken across lines. */
function PatternTable({ p }: { p: Trends['patterns'][number] }) {
  return (
    <div className="t1-ptable" role="region" aria-label={p.title} tabIndex={0}>
      <table style={{ '--cols': p.cols.length } as React.CSSProperties}>
        <caption>{p.title}</caption>
        <thead>
          <tr>
            {p.cols.map(c => {
              const [mark, name] = c.head.split(' · ');
              return (
                <th key={c.head} scope="col">
                  <b>{mark}</b>
                  <span>{name}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          <tr>
            {p.cols.map(c => (
              <td key={c.head}>
                <ul>
                  {c.rows.map(r => (
                    <li key={r}>
                      {r.split(' · ').map((w, k) => (
                        <React.Fragment key={w}>
                          {k > 0 && (
                            <>
                              {' '}
                              <i aria-hidden="true">·</i>{' '}
                            </>
                          )}
                          <span>{w}</span>
                        </React.Fragment>
                      ))}
                    </li>
                  ))}
                </ul>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function TrendsSheet({ data }: { data: Trends }) {
  const views = trendGroupViews(data),
    rows = new Map([
      ...data.groups.map(g => [g.name, examplesOf(g.parts.flatMap(p => p.words))] as const),
      ...data.degree.map(d => [d.name, [...examplesOf(d.adverbs), ...examplesOf(d.adjectives)]] as const),
    ]);
  const group = (v: TrendGroupView) => <Group key={v.name} g={v} rows={rows.get(v.name)!} />;
  return (
    <>
      <Part title="Directions">
        <div className="t1-groups">{views.slice(0, data.groups.length).map(group)}</div>
      </Part>
      <Part title="How Big, How Fast" note={data.degreeNote}>
        <div className="t1-groups">{views.slice(data.groups.length).map(group)}</div>
        <div className="t1-pair">
          {data.agreement.map(a => (
            <p key={a.right}>
              <b>Write:</b> {a.right}
              {a.wrong && (
                <>
                  {' '}
                  <b className="t1-sep">Instead of:</b> <s>{a.wrong}</s>
                </>
              )}
            </p>
          ))}
        </div>
      </Part>
      <Part title="Words for the General Trend">
        <Chips words={data.general.map(w => w.w)} />
        <Examples rows={examplesOf(data.general)} />
      </Part>
      <Part title="Highest, Lowest and Comparing">
        <div className="t1-cols">
          <div>
            <h3>Highest and Lowest</h3>
            <Chips words={data.compare.highLow} />
          </div>
          <div>
            <h3>Comparing</h3>
            <Chips words={data.compare.comparing} />
          </div>
        </div>
      </Part>
      <Part title="Sentence Patterns" note={data.patternsNote}>
        <div className="t1-patterns">
          {data.patterns.map(p => (
            <PatternTable key={p.title} p={p} />
          ))}
        </div>
      </Part>
      <Part title="Charts With Their Sentences" note={data.chartsNote}>
        <div className="t1-charts">
          {data.charts.map(c => (
            <Chart key={c.title} c={c} />
          ))}
        </div>
      </Part>
      <Part title="Word Meanings">
        <dl className="t1-meanings">
          {data.meanings.map(([w, m]) => (
            <div key={w}>
              <dt>{w}</dt>
              <dd>{m}</dd>
            </div>
          ))}
        </dl>
      </Part>
    </>
  );
}

/** A ruled table of three columns (the user, 2026-12-07): what to say it with, how, and an example sentence. */
const Table = ({ head, rows }: { head: readonly string[]; rows: readonly (readonly React.ReactNode[])[] }) => (
  <div className="study-card study-table-scroll">
    <table className={`study-table t1-fixed${head.length === 3 ? ' three' : ''}`}>
      <thead>
        <tr>
          {head.map(h => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, k) => (
              <td key={k} className={k === 0 ? 'strong' : 'eg'}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
const Lines = ({ lines }: { lines: readonly string[] }) => (
  <>
    {lines.map((l, i) => (
      <React.Fragment key={i}>
        {i > 0 && <br />}
        <Inline text={l} />
      </React.Fragment>
    ))}
  </>
);
const Strong = ({ text }: { text: string }) => (
  <>{text.split(/(\*\*[^*]+\*\*)/).map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p))}</>
);

export function NumbersSheet({ data }: { data: Numbers }) {
  return (
    <>
      <Part title="Fractions and Proportions" note={data.fractionsNote}>
        <Table
          head={['Percentage', 'Say', 'Example']}
          rows={data.fractions.map(
            f =>
              [
                `${f.n}%`,
                <Lines lines={f.say.map((s, i) => (i ? `or ${s}` : s))} />,
                f.eg ? <Inline text={emphasisOf(f.eg, f.say)} /> : '–',
              ] as const,
          )}
        />
      </Part>
      <Part title="Big and Small Numbers">
        <Table head={['Number', 'Say']} rows={data.big.map(b => [b.n, b.say] as const)} />
      </Part>
      <Part title="Approximation Words">
        <Table
          head={['Word', 'Meaning', 'Example']}
          rows={data.approx.map(a => [a.w, a.use, <Inline text={emphasis(a.eg, a.w)} />] as const)}
        />
        <p className="t1-table-note">{data.approxNote}</p>
      </Part>
      <Part title="Small Rules for Numbers">
        <div className="t1-two">
          {data.rules.map(r => (
            <div key={r.title} className="t1-rule">
              <h4>{r.title}</h4>
              {r.text.map(t => (
                <p key={t}>
                  <Strong text={t} />
                </p>
              ))}
              {r.eg.map(e => (
                <p key={e} className="eg">
                  {e}
                </p>
              ))}
            </div>
          ))}
        </div>
      </Part>
      <Part title="Dates and Periods">
        <Table
          head={['Phrase', 'Example']}
          rows={data.dates.map(d => [d.phrase, <Lines lines={d.eg.map(l => emphasis(l, d.phrase))} />] as const)}
        />
        <div className="t1-two">
          {data.prepositions.map(p => (
            <div key={p.title} className="t1-rule">
              <h4>{p.title}</h4>
              <p className="eg">{p.eg.join(' · ')}</p>
            </div>
          ))}
        </div>
      </Part>
    </>
  );
}

/** A sentence with the words between ** ** highlighted. */
const Marked = ({ text }: { text: string }) => (
  <>{text.split(/(\*\*[^*]+\*\*)/).map((p, i) => (p.startsWith('**') ? <mark key={i}>{p.slice(2, -2)}</mark> : p))}</>
);

export function MapsSheet({ data, ours }: { data: MapSheet; ours?: Record<string, readonly string[]> }) {
  const [at, setAt] = React.useState(4),
    by = React.useMemo(() => compassSentences(data.directions, ours), [data, ours]),
    name = COMPASS[at];
  return (
    <>
      <Part title="Directions">
        <div className="t1-compass">
          <div className="t1-dial-box">
            <Compass at={at} onPoint={setAt} />
            <p className="t1-dial-hint">Drag the needle to a direction.</p>
          </div>
          <div className="t1-point" aria-live="polite">
            <p className="t1-phrase">to the {name} of</p>
            <p className="t1-frame">
              A is <mark>to the {name} of</mark> B.
            </p>
            <ul>
              {by[at].map(s => (
                <li key={s}>
                  <Marked text={s} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Part>
      <Part title="Where Things Are" note={data.placesNote}>
        <div className="study-card">
          <ul className="t1-sentences">
            {data.places.map(p => (
              <li key={p}>
                <Marked text={p} />
              </li>
            ))}
          </ul>
        </div>
      </Part>
      {data.groups.map(g => (
        <Part key={g.name} title={g.name}>
          <Table
            head={['Word', 'Example']}
            rows={g.rows.map(r => [r.w, <Inline text={emphasis(r.eg.replace(/\*\*/g, ''), r.w)} />] as const)}
          />
        </Part>
      ))}
    </>
  );
}
