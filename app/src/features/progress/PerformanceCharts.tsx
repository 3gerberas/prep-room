import React from 'react';
import { library } from '../../content/library';
import { TOPIC_LABEL } from '../../content/labels';
import { CHECK_NOTE, difficultyCheck, questionsOutOfLine, tierSummary } from '../../engine/difficultyCheck';
import { calendar, FEW, tally, topicTallies, weekly, type Tally } from '../../engine/performance';
import { retryCandidates, summaries, type Observation } from '../../engine/progress';

type Item = Tally & { key: string; name: string; action?: React.ReactNode };
const pct = (t: Tally) => (t.percent === null ? '—' : `${t.percent}%`);
const answers = (n: number) => `${n} ${n === 1 ? 'answer' : 'answers'}`;
const shortDate = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
/** A week, Monday to Sunday, by its first and last days: "Nov 16 – 22", or "Oct 26 – Nov 1" across two months. */
export function weekRange(monday: string): string {
  const start = new Date(`${monday}T12:00:00`),
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 12);
  return `${shortDate(monday)} – ${end.toLocaleDateString(undefined, end.getMonth() === start.getMonth() ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`;
}

/** The exact figures behind a chart, one tap away. */
function Numbers({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="chart-numbers">
      <summary>Show Numbers</summary>
      <div className="numbers-scroll" role="region" tabIndex={0} aria-label={`Figures by ${head[0].toLowerCase()}`}>
        {' '}
        {/* a table wider than a phone scrolls here, so the page never does */}
        <table>
          <thead>
            <tr>
              {head.map(h => (
                <th scope="col" key={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={String(r[0])}>
                <th scope="row">{r[0]}</th>
                {r.slice(1).map((c, i) => (
                  <td key={i}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Horizontal bars, one per group: the name, the share correct and how many answers it rests on. A group with few answers is drawn faintly. */
function Bars({ items, label }: { items: Item[]; label: string }) {
  return (
    <ul className={`bars ${items.some(it => it.action) ? 'with-action' : ''}`} aria-label={label}>
      {items.map(it => (
        <li key={it.key} className={it.total < FEW ? 'few' : ''}>
          <span className="bar-name">{it.name}</span>
          <span className="bar-track" aria-hidden="true">
            <span style={{ width: `${it.percent ?? 0}%` }} />
          </span>
          <span className="bar-value">
            <b>{pct(it)}</b> <small>{answers(it.total)}</small>
          </span>
          {it.action}
        </li>
      ))}
    </ul>
  );
}
const numbersOf = (items: Item[]) => items.map(it => [it.name, `${it.correct} / ${it.total}`, pct(it)]);

/** The headline: overall accuracy, each subject, and accuracy week by week. */
function Overall({ rows, sessions }: { rows: Observation[]; sessions: number }) {
  const all = tally(rows),
    weeks = weekly(rows),
    seen = new Set(rows.map(r => r.questionId)).size;
  const subjects = summaries(rows, 'subject').map(s => ({
    key: s.label,
    name: s.label === 'quant' ? 'Quantitative' : 'Verbal',
    ...tally(rows.filter(r => r.subject === s.label)),
  }));
  const best = Math.max(...weeks.map(w => w.total), 1),
    last = [...weeks].reverse().find(w => w.total);
  return (
    <section className="insight-card perf-overall" aria-labelledby="perf-overall">
      <div className="perf-headline">
        <h2 id="perf-overall">Raw Accuracy</h2>
        <p className="perf-big">
          {all.percent ?? '—'}
          {all.percent !== null && <span>%</span>}
        </p>
        <p className="perf-of">
          {all.correct} of {answers(all.total)} correct
        </p>
        <ul className="perf-split">
          {subjects.map(s => (
            <li key={s.key}>
              <span>{s.name}</span>
              <b>{pct(s)}</b>
              <small>{answers(s.total)}</small>
            </li>
          ))}
        </ul>
        <p className="perf-meta">
          {sessions} completed {sessions === 1 ? 'session' : 'sessions'} · {seen} distinct {seen === 1 ? 'question' : 'questions'}
        </p>
      </div>
      <div className="perf-weeks">
        <h3>Accuracy by Week</h3>
        <div
          className="weeks"
          role="img"
          aria-label={
            last
              ? `Accuracy by week over the last 12 weeks; the latest week with answers, from ${shortDate(last.start)}, has ${pct(last)} of ${answers(last.total)} correct.`
              : 'No answers in the last 12 weeks.'
          }
        >
          {weeks.map((w, i) => (
            <div
              key={w.start}
              className={`week ${w.total < FEW ? 'few' : ''}`}
              title={
                w.total
                  ? `${weekRange(w.start)}: ${w.correct} of ${answers(w.total)} correct (${pct(w)})`
                  : `${weekRange(w.start)}: no answers`
              }
            >
              <span className="week-pct">{w.total ? pct(w) : '\u00a0'}</span>{' '}
              {/* an empty week keeps the line, so every bar starts at the same height */}
              <span className="week-bar">
                {w.total > 0 && <span style={{ height: `${Math.max(w.percent!, 2)}%`, opacity: 0.35 + (0.65 * w.total) / best }} />}
              </span>
              <span className="week-day">{i === weeks.length - 1 ? 'This Week' : shortDate(w.start)}</span>
            </div>
          ))}
        </div>
        <p className="hint">
          Each bar is a week, Monday to Sunday, named by its Monday. Bar height is accuracy; a stronger colour means more answers that week.
        </p>
        <Numbers
          head={['Week', 'Correct', 'Accuracy']}
          rows={weeks.filter(w => w.total).map(w => [weekRange(w.start), `${w.correct} / ${w.total}`, pct(w)])}
        />
      </div>
    </section>
  );
}

/** Topics, weakest first, each with a way straight into retrying its missed questions. */
function Topics({
  rows,
  retryRows,
  onRetry,
}: {
  rows: Observation[];
  retryRows: Observation[];
  onRetry: (subject: 'quant' | 'verbal', topic: string) => void;
}) {
  const items: Item[] = topicTallies(rows, library.tags).map(t => {
    const missed = retryCandidates(
      retryRows.filter(r => r.subject === t.subject && library.tags[r.questionId]?.topic === t.topic),
      'missed',
    ).length;
    return {
      ...t,
      key: t.topic,
      name: TOPIC_LABEL[t.topic],
      action:
        missed > 0 ? (
          <button
            className="bar-action"
            onClick={() => onRetry(t.subject, t.topic)}
            aria-label={`Retry ${missed} missed ${TOPIC_LABEL[t.topic]} ${missed === 1 ? 'question' : 'questions'}`}
          >
            Retry {missed}
          </button>
        ) : (
          <span className="bar-action" />
        ),
    };
  });
  return (
    <section className="insight-card" aria-labelledby="perf-topics">
      <h2 id="perf-topics">Topics, Weakest First</h2>
      {items.length ? <Bars items={items} label="Accuracy by topic" /> : <p>No answered questions have a topic yet.</p>}
      <p className="hint">
        Retry opens Retry Questions with that topic&rsquo;s missed questions. Faint bars rest on fewer than {FEW} answers.
      </p>
      <Numbers head={['Topic', 'Correct', 'Accuracy']} rows={numbersOf(items)} />
    </section>
  );
}

const LEVEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const;
const cell = (t: { correct: number; answered: number; percent: number | null }) =>
  t.answered ? `${t.correct} / ${t.answered} (${t.percent}%)` : '—';
/** Easy, Medium and Hard as bars, with the check of whether accuracy falls as questions get harder. */
function Difficulty({ rows }: { rows: Observation[] }) {
  const tiers = tierSummary(rows, library.tags),
    outOfLine = questionsOutOfLine(rows, library).length;
  const items: Item[] = tiers.map(t => ({
    key: t.tier,
    name: LEVEL[t.tier],
    correct: t.all.correct,
    total: t.all.answered,
    percent: t.all.percent,
  }));
  if (items.every(it => it.total === 0))
    return (
      <section className="insight-card" aria-labelledby="perf-difficulty">
        <h2 id="perf-difficulty">By Question Difficulty</h2>
        <p>
          None of the questions you answered has a difficulty level: quiz questions are not rated. Questions from GregMat&rsquo;s tests, the
          Official Guide and the ETS books are, so answer some of those to see Easy, Medium and Hard here.
        </p>
      </section>
    );
  return (
    <section className="insight-card" aria-labelledby="perf-difficulty">
      <h2 id="perf-difficulty">By Question Difficulty</h2>
      <Bars items={items} label="Accuracy by difficulty" />
      <p className="perf-note">{difficultyCheck(tiers)}</p>
      {outOfLine > 0 && (
        <p className="perf-note">
          {outOfLine} estimated {outOfLine === 1 ? 'question looks' : 'questions look'} out of line.
        </p>
      )}
      <p className="hint">{CHECK_NOTE} Only questions you answered are counted.</p>
      <Numbers
        head={['Level', 'Correct', 'Accuracy', 'Estimated', 'Rated by the source']}
        rows={tiers.map(t => [
          LEVEL[t.tier],
          `${t.all.correct} / ${t.all.answered}`,
          t.all.percent === null ? '—' : `${t.all.percent}%`,
          cell(t.estimated),
          cell(t.rated),
        ])}
      />
    </section>
  );
}

const level = (n: number) => (n === 0 ? 0 : n < 10 ? 1 : n < 30 ? 2 : n < 60 ? 3 : 4);
const WEEKDAYS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'],
  CAL_WEEKS = 26;
/** The last 26 weeks, one square per day, darker for more questions answered. */
function Calendar({ rows }: { rows: Observation[] }) {
  const weeks = calendar(rows, new Date(), CAL_WEEKS),
    days = weeks.flat().filter(d => !d.future),
    active = days.filter(d => d.count).length,
    count = days.reduce((n, d) => n + d.count, 0);
  return (
    <section className="insight-card perf-calendar" aria-labelledby="perf-calendar">
      <h2 id="perf-calendar">Practice Calendar</h2>
      <p className="perf-of">
        Practised on {active} of the last {days.length} days · {answers(count)}
      </p>
      <div
        className="calendar"
        role="img"
        aria-label={`Practice over the last ${CAL_WEEKS} weeks: ${active} days with answers, ${answers(count)}.`}
      >
        {WEEKDAYS.map((d, i) => (
          <span key={`d${i}`} className="cal-day" aria-hidden="true">
            {d}
          </span>
        ))}
        {weeks.flat().map(d => (
          <span
            key={d.day}
            className={`cal-cell ${d.future ? 'future' : ''}`}
            data-level={level(d.count)}
            title={d.future ? '' : `${shortDate(d.day)}: ${answers(d.count)}`}
          />
        ))}
      </div>
      <p className="cal-range" aria-hidden="true">
        <span>{shortDate(weeks[0][0].day)}</span>
        <span>Today</span>
      </p>
      <p className="cal-legend" aria-hidden="true">
        Fewer{' '}
        {[0, 1, 2, 3, 4].map(l => (
          <span key={l} data-level={l} />
        ))}{' '}
        More
      </p>
    </section>
  );
}

/** Question types or section routes as bars, most answered first. */
function Groups({
  rows,
  field,
  title,
  names,
}: {
  rows: Observation[];
  field: 'type' | 'difficulty';
  title: string;
  names: Record<string, string>;
}) {
  const items: Item[] = summaries(rows, field)
    .sort((a, b) => b.total - a.total)
    .map(g => ({ key: g.label, name: names[g.label] || g.label, correct: g.correct, total: g.total, percent: g.percent }));
  return (
    <section className="insight-card" aria-labelledby={`perf-group-${field}`}>
      <h2 id={`perf-group-${field}`}>{title}</h2>
      <Bars items={items} label={`Accuracy by ${title.toLowerCase()}`} />
      <Numbers head={['Group', 'Correct', 'Accuracy']} rows={numbersOf(items)} />
    </section>
  );
}

/** The Performance tab's charts for the filtered answers. `retryRows` are the answers the Retry tab would look at (its subject and test filters only). */
export function PerformanceCharts({
  rows,
  retryRows,
  sessions,
  names,
  onRetry,
}: {
  rows: Observation[];
  retryRows: Observation[];
  sessions: number;
  names: Record<string, string>;
  onRetry: (subject: 'quant' | 'verbal', topic: string) => void;
}) {
  if (!rows.length) return <p className="empty">Complete a practice session to see your performance.</p>;
  return (
    <div className="perf-grid">
      <Overall rows={rows} sessions={sessions} />
      <Topics rows={rows} retryRows={retryRows} onRetry={onRetry} />
      <Difficulty rows={rows} />
      <Calendar rows={rows} />
      <Groups rows={rows} field="type" title="Question Types" names={names} />
      <Groups rows={rows} field="difficulty" title="Section Routes" names={names} />
    </div>
  );
}
