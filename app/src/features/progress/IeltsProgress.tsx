import React, { useEffect, useRef, useState } from 'react';
import { ieltsBooks } from '../../content/ielts';
import { useRemembered } from '../../storage/remembered';
import { rangeOf } from '../../engine/ielts';
import type { IeltsSession } from '../../engine/ieltsSessions';
import { StatusBadge } from '../../components/StatusBadge';
import {
  kindAccuracy,
  partAverages,
  standing,
  testsDone,
  toRetry,
  wholeTests,
  type KindTally,
  type RetryRow,
  type PartAverage,
  type ScoredSkill,
  type Standing,
  type WholeTest,
} from '../../engine/ieltsProgress';

const RANGE_NAME = ['lowest', 'middle', 'top'];
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const bookLabel = (id: string) => ieltsBooks.find(b => b.id === id)?.label.replace('IELTS ', '') ?? id;
const one = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
const pct = (correct: number, total: number) => (total ? Math.round((correct / total) * 100) : 0);

/**
 * Progress, IELTS: for Listening or Reading (Writing and Speaking have no score), over both books: where you stand, your whole tests over time (a dot
 * per test, coloured by the book's range it reached, opening its review), where the marks go (by part and by kind of question, with the change), and
 * the tests done (each opens on the IELTS page). Raw scores only, never a band score.
 */
export function IeltsProgress({
  sessions,
  onOpen,
  onPractise,
  onRetry,
}: {
  sessions: IeltsSession[];
  onOpen: (id: string) => void;
  onPractise: (bookId: string, test: number, skill: ScoredSkill) => void;
  onRetry: (r: RetryRow) => void;
}) {
  const [skill, setSkill] = useRemembered<ScoredSkill>('ielts-progress-skill', 'listening', v => v === 'listening' || v === 'reading');
  const name = skill === 'listening' ? 'Listening' : 'Reading',
    unit = skill === 'listening' ? 'Part' : 'Passage';
  const tests = wholeTests(ieltsBooks, sessions, skill),
    parts = partAverages(ieltsBooks, sessions, skill),
    kinds = kindAccuracy(ieltsBooks, sessions, skill);
  const practised = sessions.filter(s => s.status === 'submitted' && s.skill === skill && s.part > 0).length;
  return (
    <div className="ielts-progress">
      <nav className="tabs skill-tabs" aria-label="Skill">
        {(['listening', 'reading'] as const).map(id => (
          <button key={id} aria-pressed={skill === id} onClick={() => setSkill(id)}>
            {id === 'listening' ? 'Listening' : 'Reading'}
          </button>
        ))}
      </nav>
      {parts.length === 0 ? (
        <p className="empty">
          Finish a {name} test or {unit.toLowerCase()} to see your progress.
        </p>
      ) : (
        <>
          <Stand stand={standing(tests)} name={name} />
          {tests.length > 0 && <ScoreLine tests={tests} onOpen={onOpen} />}
          <section className="insight-card" aria-labelledby="ielts-lose">
            <h2 id="ielts-lose">Where You Lose Marks</h2>
            <p className="sub">
              From every {name} you finished: {tests.length} whole {tests.length === 1 ? 'test' : 'tests'} and {practised} practised{' '}
              {practised === 1 ? unit.toLowerCase() : `${unit.toLowerCase()}s`}.
            </p>
            <div className="lose">
              <Parts parts={parts} unit={unit} />
              <Kinds kinds={kinds} />
            </div>
          </section>
          <ToRetry rows={toRetry(ieltsBooks, sessions, skill)} name={name} unit={unit} onRetry={onRetry} />
        </>
      )}
      <section className="insight-card" aria-labelledby="ielts-done">
        <h2 id="ielts-done">Tests Done</h2>
        <p className="sub">Your latest whole-test score for each test. Click one to practise it.</p>
        <div className="done">
          {ieltsBooks.map(book => (
            <React.Fragment key={book.id}>
              <span className="book">{bookLabel(book.id)}</span>
              {testsDone(book, sessions, skill).map(t => {
                const ranges = (skill === 'listening' ? book.listeningTests : book.readingTests)[t.test]?.guidance,
                  top = t.correct !== undefined && rangeOf(ranges, t.correct) === 2;
                const what =
                  t.correct !== undefined
                    ? `${t.correct}`
                    : t.parts.length
                      ? `${unit}${t.parts.length > 1 ? 's' : ''} ${t.parts.join(', ')}`
                      : 'Not yet';
                return (
                  <button
                    key={t.test}
                    className={`chip ${t.correct === undefined ? 'todo' : ''} ${top ? 'top' : ''}`}
                    aria-label={`${bookLabel(book.id)} Test ${t.test} ${name}: ${t.correct !== undefined ? `${t.correct} of ${t.total}` : what}`}
                    onClick={() => onPractise(book.id, t.test, skill)}
                  >
                    Test {t.test}
                    <b>{what}</b>
                  </button>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Your latest whole test, large, with the first, the best and the change since the first, and the book's range it reached. */
function Stand({ stand, name }: { stand: Standing | null; name: string }) {
  if (!stand)
    return (
      <section className="insight-card stand-card">
        <p className="sub">Finish a whole {name} test to see where you stand: your score out of 40, and how it moves from test to test.</p>
      </section>
    );
  const { latest } = stand,
    range = latest.range >= 0 && latest.ranges ? latest.ranges[latest.range] : null,
    change = stand.change;
  return (
    <section className="insight-card stand-card" aria-label={`Where you stand in ${name}`}>
      <div className="stand">
        <div>
          <p className="big">
            {latest.correct}
            <span>/ {latest.total}</span>
          </p>
          <p className="stand-what">
            Your latest whole test: {bookLabel(latest.bookId)}, Test {latest.test}, on {day(latest.at)}.
          </p>
        </div>
        {stand.count > 1 ? (
          <ul className="stand-facts">
            <li>
              First whole test<b>{stand.first}</b>
            </li>
            <li>
              Best<b>{stand.best}</b>
            </li>
            <li className={change > 0 ? 'up' : change < 0 ? 'down' : ''}>
              Since your first<b>{change > 0 ? `+${change}` : change}</b>
            </li>
          </ul>
        ) : (
          <p className="stand-what">Your first whole test. Finish another to see how your score moves.</p>
        )}
      </div>
      {range && (
        <p className="range-note">
          {latest.correct} is in the book’s {RANGE_NAME[latest.range]} range for that test ({range[0]}–{range[1]}). If you score {range[0]}–
          {range[1]}, {latest.rangeText![latest.range]}
        </p>
      )}
    </section>
  );
}

/** The width an element is drawn at, followed as the window changes, so a chart's text keeps its real size. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null),
    [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current!,
      seen = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return [ref, width] as const;
}

const DOT = ['var(--line-strong)', 'color-mix(in srgb, var(--pen) 45%, var(--surface))', 'var(--pen)'];

/** Each whole test as a dot on a 0 to 40 scale, in order, joined; its colour is the book's range it reached; a dot opens its review. */
function ScoreLine({ tests, onOpen }: { tests: WholeTest[]; onOpen: (id: string) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>(),
    H = 250,
    top = 24,
    bottom = 218,
    left = 40,
    right = 20;
  const step = tests.length > 1 ? (width - left - right - 60) / (tests.length - 1) : 0;
  const x = (i: number) => (tests.length > 1 ? left + 30 + i * step : (left + width - right) / 2),
    y = (t: WholeTest) => bottom - (t.correct / t.total) * (bottom - top);
  const every = step ? Math.max(1, Math.ceil(150 / step)) : 1,
    labelled = (i: number) => i === tests.length - 1 || (tests.length - 1 - i) % every === 0;
  const kinds = new Set(tests.map(t => t.range));
  return (
    <section className="insight-card score-line" aria-labelledby="ielts-line">
      <h2 id="ielts-line">Whole Tests Over Time</h2>
      <p className="sub">Each dot is one whole test, scored out of 40. Click a dot to open its review.</p>
      <div ref={ref}>
        {width > 0 && (
          <svg
            width={width}
            height={H}
            role="group"
            aria-label={`Your whole tests: ${tests.map(t => `${t.book} Test ${t.test}, ${t.correct}`).join('; ')}`}
          >
            {[0, 10, 20, 30, 40].map(v => {
              const gy = bottom - (v / 40) * (bottom - top);
              return (
                <g key={v}>
                  <line x1={left} x2={width - right} y1={gy} y2={gy} className={v ? 'grid' : 'axis'} />
                  <text x={left - 10} y={gy + 4} textAnchor="end" className="tick">
                    {v}
                  </text>
                </g>
              );
            })}
            {tests.length > 1 && <polyline points={tests.map((t, i) => `${x(i)},${y(t)}`).join(' ')} className="joined" />}
            {tests.map((t, i) => (
              <g
                key={t.id}
                role="button"
                tabIndex={0}
                className="dot"
                aria-label={`${t.book} Test ${t.test}, ${t.correct} of ${t.total}, ${day(t.at)}: open its review`}
                onClick={() => onOpen(t.id)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpen(t.id);
                  }
                }}
              >
                <circle cx={x(i)} cy={y(t)} r={16} className="hit" />
                <circle
                  cx={x(i)}
                  cy={y(t)}
                  r={8}
                  style={t.range >= 0 ? { fill: DOT[t.range] } : undefined}
                  className={t.range < 0 ? 'open' : ''}
                />
                {(step >= 26 || i === tests.length - 1) && (
                  <text x={x(i)} y={y(t) - 15} textAnchor="middle" className="score">
                    {t.correct}
                  </text>
                )}
                {labelled(i) && (
                  <text x={x(i)} y={H - 10} textAnchor="middle" className="label">
                    {t.book} Test {t.test} · {day(t.at)}
                  </text>
                )}
              </g>
            ))}
          </svg>
        )}
      </div>
      <ul className="legend">
        {[2, 1, 0]
          .filter(r => kinds.has(r))
          .map(r => (
            <li key={r}>
              <i style={{ background: DOT[r] }} />
              the book’s {RANGE_NAME[r]} range for that test
            </li>
          ))}
        {kinds.has(-1) && (
          <li>
            <i className="open" />
            no ranges in that book (Cambridge 20)
          </li>
        )}
      </ul>
    </section>
  );
}

/** Average marks per attempt at each part or passage. */
function Parts({ parts, unit }: { parts: PartAverage[]; unit: string }) {
  return (
    <div>
      <h3>By {unit}</h3>
      <ul className="rows" aria-label={`Average marks by ${unit.toLowerCase()}`}>
        {parts.map(p => (
          <li key={p.part}>
            <span className="name">
              {unit} {p.part}
            </span>
            <span className="val">
              {one(Math.round((p.correct / p.attempts) * 10) / 10)}
              <small>of {one(Math.round((p.total / p.attempts) * 10) / 10)}</small>
            </span>
            <span className="track">
              <span style={{ width: `${pct(p.correct, p.total)}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <p className="foot">Average marks per attempt at each {unit.toLowerCase()}.</p>
    </div>
  );
}

/** The share right by kind of question, weakest first, and how the latest three attempts compare with the ones before. */
function Kinds({ kinds }: { kinds: KindTally[] }) {
  const change = (k: KindTally) => {
    if (k.recent === undefined) return null;
    const diff = k.recent - k.before!;
    return diff >= 5 ? (
      <span className="change up">
        ▲ {k.recent}% in your latest three, up from {k.before}%
      </span>
    ) : diff <= -5 ? (
      <span className="change down">
        ▼ {k.recent}% in your latest three, down from {k.before}%
      </span>
    ) : (
      <span className="change">{k.recent}% in your latest three, about the same as before</span>
    );
  };
  return (
    <div>
      <h3>By Question Type, Weakest First</h3>
      <ul className="rows" aria-label="Accuracy by question type">
        {kinds.map(k => (
          <li key={k.kind}>
            <span className="name">{k.name}</span>
            <span className="val">
              {k.percent}%
              <small>
                {k.correct} of {k.total}
              </small>
            </span>
            <span className="track">
              <span style={{ width: `${k.percent}%` }} />
            </span>
            {change(k)}
          </li>
        ))}
      </ul>
      <p className="foot">The change compares your latest three attempts with the ones before, once you have more than three.</p>
    </div>
  );
}

const SHOWN = 5;
/** The parts or passages whose latest attempt missed questions, weakest first, each with Start Retry (a new attempt at that part or passage, untimed). */
function ToRetry({ rows, name, unit, onRetry }: { rows: RetryRow[]; name: string; unit: string; onRetry: (r: RetryRow) => void }) {
  const [all, setAll] = useState(false),
    shown = all ? rows : rows.slice(0, SHOWN),
    plural = `${unit}s`;
  return (
    <section className="insight-card to-retry" aria-labelledby="ielts-retry">
      <h2 id="ielts-retry">{plural} to Retry</h2>
      <p className="sub">
        The latest attempt at each {name} {unit.toLowerCase()} you finished, weakest first.{' '}
        {unit === 'Part' ? 'A part leaves' : 'A passage leaves'} this list once an attempt gets every question right.
      </p>
      {rows.length === 0 ? (
        <p className="empty">
          Nothing to retry. Every {name} {unit.toLowerCase()} you finished was answered fully right in its latest attempt.
        </p>
      ) : (
        <>
          <ul className="sessions">
            {shown.map(r => (
              <li className="session-row" key={`${r.bookId}/${r.test}/${r.part}`}>
                <div>
                  <strong>
                    Test {r.test} · {unit} {r.part}
                  </strong>
                  <p>
                    {r.book} · {r.whole ? 'whole test' : 'practised alone'}, {day(r.at)} · {r.missed} missed
                  </p>
                </div>
                <StatusBadge score={{ correct: r.correct, total: r.total }} done />
                <button aria-label={`Start Retry: ${r.book}, Test ${r.test}, ${unit} ${r.part}`} onClick={() => onRetry(r)}>
                  Start Retry
                </button>
              </li>
            ))}
          </ul>
          {rows.length > SHOWN && (
            <button className="text-button more" onClick={() => setAll(a => !a)}>
              {all ? `Show Fewer ${plural}` : `Show All ${rows.length} ${plural}`}
            </button>
          )}
          <p className="hint">
            Start Retry begins that {unit.toLowerCase()} again, untimed
            {unit === 'Part' ? ', with its recording; the audioscript shows after you submit' : ''}. It is a new attempt, and its score
            counts in the charts above like any practice.
          </p>
        </>
      )}
    </section>
  );
}
