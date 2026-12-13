import React, { useState } from 'react';
import { byDay, cardsIn, minutesOf, thisWeek, titleOf, unfinished, type Entry } from '../../engine/studyHistory';
import { StatusBadge } from '../../components/StatusBadge';
import { Segmented } from '../ielts/SpeakingControls';

type Filter = 'all' | 'cards' | 'write' | 'quiz';
const KIND = { cards: 'Cards', write: 'Write', quiz: 'Quiz' } as const;
const GRADES = ['Again', 'Hard', 'Good', 'Easy'],
  MIX = ['a', 'h', 'g', 'e'],
  PAGE = 20;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const time = (at: string) =>
  new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' AM', ' am').replace(' PM', ' pm');

/** What the button does, as its name says it. Continue goes on with a session left half-way; Retry does a finished one again: the deck, the missed words (or the sheet's round), a new quiz. */
export const buttonName = (e: Entry) =>
  unfinished(e)
    ? e.kind === 'cards'
      ? `Continue studying ${titleOf(e)}`
      : e.kind === 'quiz'
        ? `Continue the ${titleOf(e)} quiz`
        : `Continue writing ${titleOf(e)}`
    : e.kind === 'cards'
      ? `Study ${titleOf(e)} again`
      : e.kind === 'quiz'
        ? `Quiz ${titleOf(e)} again`
        : e.missed!.length
          ? `Write the ${e.missed!.length} missed again`
          : `Write ${titleOf(e)} again`;

function Row({ e, onReopen, ready }: { e: Entry; onReopen: (e: Entry) => void; ready: boolean }) {
  const missed = e.missed ?? [],
    shown = missed.slice(0, 3).map(m => m.text),
    more = missed.length - shown.length,
    left = unfinished(e),
    name = buttonName(e);
  const meta =
    e.kind === 'cards'
      ? `Cards · ${plural(cardsIn(e), 'card')} · ${minutesOf(e)} min · ${time(e.at)}`
      : left
        ? `${KIND[e.kind]} · ${e.right} right of ${plural(e.total!, 'answer')} · ${time(e.at)}`
        : `${KIND[e.kind]} · ${time(e.at)}`;
  return (
    <li className="session-row">
      <div className="study-session-text">
        <strong>{titleOf(e)}</strong>
        <p>{meta}</p>
        {e.kind === 'cards' && (
          <>
            <ul className="study-mix" aria-hidden="true">
              {e.grades!.map((n, i) => (n ? <li key={i} className={MIX[i]} style={{ flex: n }} /> : null))}
            </ul>
            <p className="study-mixtext">{e.grades!.map((n, i) => `${n} ${GRADES[i]}`).join(' · ')}</p>
          </>
        )}
        {e.kind !== 'cards' && shown.length > 0 && (
          <p className="study-missed">
            <b>Missed:</b> {shown.join(', ')}
            {more > 0 ? `, ${more} more` : ''}
          </p>
        )}
      </div>
      {left ? (
        <span className="badge pill quiet">Left Early</span>
      ) : e.kind === 'cards' ? (
        <span className="badge pill high">Done for Today</span>
      ) : (
        <StatusBadge score={{ correct: e.right!, total: e.total! }} done />
      )}
      <button type="button" aria-label={name} title={name} disabled={!ready} onClick={() => onReopen(e)}>
        {left ? 'Continue' : 'Retry'}
      </button>
    </li>
  );
}

/** Previous Sessions (the user, 2026-12-06; the preview `mockups/ielts-study-sessions.html`): this week, a filter, then every session by day, each with how it went and Continue (left half-way) or Retry. */
/** `ready` is false while the study sheets are still loading: Continue and Retry need them, so they wait rather than do nothing. */
export function StudySessions({
  list,
  onReopen,
  toWords,
  ready = true,
  now = Date.now(),
}: {
  list: readonly Entry[];
  onReopen: (e: Entry) => void;
  toWords: () => void;
  ready?: boolean;
  now?: number;
}) {
  const [filter, setFilter] = useState<Filter>('all'),
    [shown, setShown] = useState(PAGE);
  const head = (
    <header className="sheet-head">
      <div className="sheet-title">
        <h2>Sessions</h2>
        <p>Your Cards, Write and Quiz sessions, newest first.</p>
      </div>
    </header>
  );
  if (!list.length)
    return (
      <>
        {head}
        <div className="task-empty study-empty">
          <h2>No Sessions Yet</h2>
          <p>Answer a card, a Write question or a Quiz question and the session shows up here, with how it went and what you missed.</p>
          <button type="button" className="primary" onClick={toWords}>
            Go to Word List
          </button>
        </div>
      </>
    );
  const week = thisWeek(list, now),
    chosen = list.filter(e => filter === 'all' || e.kind === filter),
    page = chosen.slice(0, shown);
  const summary = week.studied
    ? [
        plural(week.studied, 'day') + ' studied',
        plural(week.cards, 'card'),
        week.writes && plural(week.writes, 'Write round'),
        week.quizzes && plural(week.quizzes, 'Quiz', 'Quizzes'),
      ].filter(Boolean)
    : ['No study yet this week.'];
  return (
    <>
      {head}
      <div className="study-week">
        <h3>This Week</h3>
        <p>
          {summary.map((t, i) => (
            <React.Fragment key={t}>
              {i ? ' ' : ''}
              <span>
                {t}
                {i < summary.length - 1 ? ' ·' : ''}
              </span>
            </React.Fragment>
          ))}
        </p>
        <ol className="study-days">
          {week.days.map((d, i) => (
            <li
              key={i}
              className={`${d.studied ? 'on' : 'off'}${d.today ? ' now' : ''}`}
              aria-label={`${d.name}: ${d.cards ? plural(d.cards, 'card') : d.studied ? 'studied' : 'no study'}`}
            >
              <i />
              <span aria-hidden="true">{d.letter}</span>
              <b aria-hidden="true">{d.cards || '–'}</b>
            </li>
          ))}
        </ol>
      </div>
      <div className="study-filter">
        <Segmented
          label="Show"
          value={filter}
          onChange={v => {
            setFilter(v);
            setShown(PAGE);
          }}
          options={[
            ['all', 'All'],
            ['cards', 'Cards'],
            ['write', 'Write'],
            ['quiz', 'Quiz'],
          ]}
        />
      </div>
      {chosen.length === 0 ? (
        <p className="empty">No {KIND[filter as 'cards'].toLowerCase()} sessions yet.</p>
      ) : (
        byDay(page, now).map(g => (
          <React.Fragment key={g.day}>
            <h3 className="study-day">
              {g.name}
              {g.date && <small>{g.date}</small>}
            </h3>
            <ul className="sessions study-sessions">
              {g.list.map(e => (
                <Row key={e.id} e={e} onReopen={onReopen} ready={ready} />
              ))}
            </ul>
          </React.Fragment>
        ))
      )}
      {chosen.length > shown && (
        <button type="button" className="study-more" onClick={() => setShown(shown + PAGE)}>
          Show Earlier Sessions
        </button>
      )}
    </>
  );
}
