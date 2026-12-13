import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  comesBack,
  counts as countsOf,
  nextCard,
  PER_DAY,
  quiz,
  quizFor,
  scheduled,
  stage,
  type CardProgress,
  type Counts,
  type Grade,
  type Job,
  type QuizQuestion,
} from '../../engine/study';
import { newSessionId, type Carry, type Missed } from '../../engine/studySessions';
import { checkGap, type GapCard, type GapVerdict } from '../../engine/studyTask1';
import { Segmented } from '../ielts/SpeakingControls';
import { GapFace } from './Gap';

/** A card; `body`, when given, is shown in place of the plain back, `top` above the front (a movement's picture), and `gap` makes it a gap card: a picture and a sentence to write the missing word in. */
export type Card = {
  key: string;
  front: string;
  back: string;
  hint?: string;
  body?: React.ReactNode;
  top?: React.ReactNode | ((shown: boolean) => React.ReactNode);
  wide?: boolean;
  sentence?: boolean;
  gap?: GapCard;
}; // wide: the answer is a block of words that takes the card's width, as under a picture; sentence: the front is a sentence (a definition), set in text size

/** How many cards of a sheet are learned (have left learning): the count with its key, and under it a bar the width of the mode switch (green learned, yellow learning). */
export function LearnedCount({ keys, progress }: { keys: readonly string[]; progress: CardProgress }) {
  const learned = keys.filter(k => stage(progress, k) === 'learned').length,
    learning = keys.filter(k => stage(progress, k) === 'learning').length;
  const width = (n: number) => (n ? `max(4px, ${(n / keys.length) * 100}%)` : '0'); // one card of 570 still shows
  return (
    <div className="known-count">
      <span className="meter" aria-hidden="true">
        <span className="k" style={{ width: width(learned) }} />
        <span className="n" style={{ width: width(learning) }} />
      </span>
      <span className="tally k">
        <strong>{learned}</strong> of {keys.length} learned
      </span>
      {learning > 0 && <span className="tally n">{learning} learning</span>}
    </div>
  );
}

const typing = (e: KeyboardEvent) =>
  e.target instanceof HTMLElement && e.target.matches('input, textarea, select, [contenteditable="true"]');
const num = (cls: string, n: number) => <span className={n ? cls : `${cls} zero`}>{n}</span>;

/** A deck's Today panel: its New, Learning and Due counts, Study Now, and how many new cards a day. */
/** A deck's day: its counts, New Cards a Day, then Study Now (on a phone, in the app's Start bar over the tab bar, like the GRE page's Start). */
export function Today({
  name,
  counts,
  perDay,
  onPerDay,
  onStudy,
}: {
  name: string;
  counts: Counts;
  perDay: number;
  onPerDay: (n: number) => void;
  onStudy: () => void;
}) {
  const ready = counts.fresh + counts.learning + counts.due;
  return (
    <section className="today" aria-label={`Today in ${name}`}>
      <h3>{name}</h3>
      <dl>
        <dt>
          New<small>Not seen yet, up to {perDay} a day</small>
        </dt>
        <dd className={counts.fresh ? 'new' : 'zero'}>{counts.fresh}</dd>
        <dt>
          Learning<small>Seen today, coming back in minutes</small>
        </dt>
        <dd className={counts.learning ? 'lrn' : 'zero'}>{counts.learning}</dd>
        <dt>
          Due<small>Learned before, due again today</small>
        </dt>
        <dd className={counts.due ? 'due' : 'zero'}>{counts.due}</dd>
      </dl>
      <div className="per-day">
        <span aria-hidden="true">New Cards a Day</span>
        <Segmented
          className="speak-seg"
          label="New Cards a Day"
          value={String(perDay)}
          onChange={v => onPerDay(Number(v))}
          options={PER_DAY.map(n => [String(n), String(n)] as const)}
        />
      </div>
      <div className="start-bar write-start today-start">
        <div>
          <strong>Cards: {name}</strong>
          <p>{ready ? `${ready} card${ready === 1 ? '' : 's'} to study now` : 'Nothing to study now'}</p>
        </div>
        <button type="button" className="primary" onClick={onStudy}>
          Study Now
        </button>
      </div>
    </section>
  );
}

/** Word List's decks, one per sublist, each with its counts and a Study button, as Anki's deck list. */
export function DeckList({
  rows,
  onStudy,
  names,
}: {
  rows: { deck: string; name: string; counts: Counts }[];
  onStudy: (deck: string) => void;
  names?: boolean;
}) {
  // names: long names, which wrap
  return (
    <div className="study-card decks">
      <table className={`deck-list${names ? ' names' : ''}`}>
        <thead>
          <tr>
            <th scope="col">Deck</th>
            <th scope="col" className="n">
              New
            </th>
            <th scope="col" className="n lrn-h">
              Learning
            </th>
            <th scope="col" className="n">
              Due
            </th>
            <th scope="col" className="go">
              <span className="sr-only">Study</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.deck}>
              <td className="name">{deckName(r.name)}</td>
              <td>{num('new', r.counts.fresh)}</td>
              <td className="lrn-c">{num('lrn', r.counts.learning)}</td>
              <td>{num('due', r.counts.due)}</td>
              <td>
                <button type="button" aria-label={`Study ${r.name}`} onClick={() => onStudy(r.deck)}>
                  Study
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "Sublist 10" as its word and its number, so a narrow card can show the number alone (the word is still read out). */
const deckName = (name: string) => {
  const m = /^(.*\s)(\d+)$/.exec(name);
  return m ? (
    <>
      <span className="deck-word">{m[1]}</span>
      {m[2]}
    </>
  ) : (
    name
  );
};

/** Nothing left for now: what comes tomorrow, a way to take more new cards, and the way back. */
export function Done({
  name,
  tomorrow,
  perDay,
  more,
  back,
}: {
  name: string;
  tomorrow: number;
  perDay: number;
  more?: () => void;
  back: { label: string; go: () => void };
}) {
  return (
    <div className="deck">
      <div className="deck-done">
        <h2>Done for Today</h2>
        <p className="muted">No more cards are due in {name} now.</p>
        <p className="done-next">
          Tomorrow: {tomorrow} due and up to {perDay} new.
        </p>
        <div className={`flash-actions${more ? '' : ' one'}`}>
          {more && (
            <button type="button" onClick={more}>
              Study 10 More New Cards
            </button>
          )}
          <button type="button" className="primary" onClick={back.go}>
            {back.label}
          </button>
        </div>
      </div>
    </div>
  );
}

/** A linking word's jobs, grouped by how formal the file's table says it is: each level named once, under the jobs it has there. */
export function JobsAnswer({ jobs, levels }: { jobs: readonly Job[]; levels: readonly string[] }) {
  const groups = [...new Set(jobs.map(j => j.level))].map(level => ({
    level,
    names: jobs.filter(j => j.level === level).map(j => j.meaning),
  }));
  return (
    <dl className="jobs-answer">
      {groups.map(g => (
        <div key={g.level}>
          <dt className="answer">{g.names.join(', ')}</dt>
          <dd>{levels[g.level]}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The grade a result suggests (the buttons stay yours to press): right is Good, almost and also fits Hard, wrong Again. */
const suggested = (r: GapVerdict): Grade => (r.verdict === 'right' ? 3 : r.verdict === 'wrong' ? 1 : 2);

const GRADES: [Grade, string, string][] = [
  [1, 'Again', 'again'],
  [2, 'Hard', 'hard'],
  [3, 'Good', 'good'],
  [4, 'Easy', 'easy'],
];

/**
 * Anki-style review of one deck: the question, Show Answer (Space, Enter, a click or a tap), then the answer under a line and
 * Again, Hard, Good, Easy (1 to 4; Space is Good), each with when the card comes back. Z is Undo.
 */
export function Review({
  name,
  deck,
  deckKeys,
  cards,
  progress,
  pinned,
  onAnswer,
  onUndo,
  canUndo,
  done,
  extra,
}: {
  name: string;
  deck: string;
  deckKeys: readonly string[];
  cards: ReadonlyMap<string, Card>;
  progress: CardProgress;
  pinned: string | null;
  onAnswer: (key: string, grade: Grade) => void;
  onUndo: () => void;
  canUndo: boolean;
  done: React.ReactNode;
  extra?: React.ReactNode;
}) {
  const [shown, setShown] = useState(false),
    face = useRef<HTMLDivElement>(null);
  const now = Date.now(),
    key = pinned && deckKeys.includes(pinned) ? pinned : nextCard(progress, deckKeys, deck, now),
    card = key ? cards.get(key) : undefined;
  // Keys read these, not the last render's values, so a fast key never answers a card twice or answers one not yet turned.
  const shownNow = useRef(false),
    busy = useRef(false);
  const [typed, setTyped] = useState(''),
    [result, setResult] = useState<GapVerdict | null>(null);
  const show = (on: boolean) => {
    shownNow.current = on;
    setShown(on);
    if (!on) {
      setTyped('');
      setResult(null);
    }
  };
  const check = () => {
    if (!card?.gap || shownNow.current) return;
    if (typed.trim().length > 1) setResult(checkGap(card.gap, typed));
    show(true);
  };
  useLayoutEffect(() => {
    busy.current = false;
  }, [key, progress.revision]);
  const grade = (g: Grade) => {
    if (!key || busy.current || !shownNow.current) return;
    busy.current = true;
    show(false);
    onAnswer(key, g);
  };
  const undo = () => {
    if (!canUndo || busy.current) return;
    busy.current = true;
    show(false);
    onUndo();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || typing(e) || document.querySelector('dialog[open]')) return;
      const free = e.target === document.body || e.target === face.current;
      if (e.key === 'z' || e.key === 'Z') undo();
      else if (!key || busy.current) return;
      else if (!shownNow.current && (e.key === ' ' || e.key === 'Enter') && free) {
        e.preventDefault();
        show(true);
      } else if (shownNow.current && /^[1-4]$/.test(e.key)) grade(Number(e.key) as Grade);
      else if (shownNow.current && e.key === ' ' && free) {
        e.preventDefault();
        grade(3);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!key || !card) return <>{done}</>;
  const c = countsOf(progress, deckKeys, deck, now),
    on = stage(progress, key) === 'new' ? 'new' : stage(progress, key) === 'learned' ? 'due' : 'lrn';
  return (
    <div className="deck">
      <div className="review-top">
        <p className="counts" aria-label={`New ${c.fresh}, Learning ${c.learning}, Due ${c.due}`}>
          {(
            [
              ['new', c.fresh],
              ['lrn', c.learning],
              ['due', c.due],
            ] as const
          ).map(([k, n]) => (
            <span key={k} aria-hidden="true" className={`${k}${n ? '' : ' zero'}${k === on ? ' on' : ''}`}>
              {n}
            </span>
          ))}
        </p>
        <span className="review-links">
          {extra}
          <button type="button" className="text-button" onClick={undo} disabled={!canUndo}>
            Undo
          </button>
        </span>
      </div>
      <div
        ref={face}
        className={`flash${shown ? ' shown turning' : ''}${card.gap ? ' gap' : ''}${card.top || card.wide ? ' t1-card' : ''}`}
        {...(shown || card.gap || card.top ? {} : { role: 'button', tabIndex: 0, 'aria-label': 'Turn Card', onClick: () => show(true) })}
      >
        <div className="flash-top">
          <span>{name}</span>
          <span>{on === 'new' ? 'New Card' : on === 'due' ? 'Review' : 'Learning'}</span>
        </div>
        {card.gap ? (
          <GapFace
            key={key}
            c={card.gap}
            typed={typed}
            onType={setTyped}
            shown={shown}
            verdict={result}
            wrote={typed.trim().length > 1 ? typed.trim() : ''}
            onEnter={check}
          />
        ) : (
          <div className="flash-face" aria-live="polite">
            {typeof card.top === 'function' ? card.top(shown) : card.top}
            <p className={`flash-front${card.sentence ? ' study-sentence' : ''}`}>{card.front}</p>
            {card.hint && <p className="flash-sub">{card.hint}</p>}
            {shown && (
              <>
                <hr className="rule-line" />
                <div className="flash-back">{card.body ?? <p className="answer">{card.back}</p>}</div>
              </>
            )}
          </div>
        )}
        {!shown && <p className="flash-hint">{card.gap ? 'Write the missing word' : 'Recall the answer, then show it'}</p>}
      </div>
      {shown ? (
        <div className="ease" role="group" aria-label="How Well Did You Know It?">
          {GRADES.map(([g, label, cls]) => (
            <button
              key={g}
              type="button"
              className={`${cls}${result && suggested(result) === g ? ' suggest' : ''}`}
              aria-label={`${label}, back in ${comesBack(scheduled(progress.cards[key], g, now), now)}`}
              onClick={() => grade(g)}
            >
              <kbd aria-hidden="true">{g}</kbd>
              <span aria-hidden="true">{label}</span>
              <small aria-hidden="true">{comesBack(scheduled(progress.cards[key], g, now), now)}</small>
            </button>
          ))}
        </div>
      ) : card.gap ? (
        <div className="answer-bar gap-bar">
          <button type="button" onClick={() => show(true)}>
            I Don’t Know
          </button>
          <button type="button" className="primary" onClick={check}>
            Check<kbd>Enter</kbd>
          </button>
        </div>
      ) : (
        <div className="answer-bar">
          <button type="button" className="show-answer primary" onClick={() => show(true)}>
            Show Answer<kbd>Space</kbd>
          </button>
        </div>
      )}
    </div>
  );
}

/** The quiz's start, on the page like Write's setup; Start Quiz opens it full screen. */
export function QuizStart({ name, about, onStart }: { name: string; about: string; onStart: () => void }) {
  return (
    <div className="deck">
      <section className="today write-setup starting" aria-label={`Quiz: ${name}`}>
        <h3>{name}</h3>
        <p className="about">{about}</p>
        <div className="start-bar write-start">
          <div>
            <strong>Quiz: {name}</strong>
            <p>10 questions</p>
          </div>
          <button type="button" className="primary" onClick={onStart}>
            Start Quiz
          </button>
        </div>
      </section>
    </div>
  );
}

export type QuizReport = { id: string; right: number; total: number; missed: Missed[]; done: boolean; rest: string[] };
/** A sheet's quiz (Linking Words, Trend Words): ten words that have one job each; which job (`ask`)? `noteOf` says more under the answer. After every answer it reports (`onReport`)
 * for Previous Sessions, so a quiz left half-way can be continued (`resume`: the words still to ask, and the answers already given). */
export function Quiz({
  jobs,
  meanings,
  ask,
  noteOf,
  resume,
  onReport,
}: {
  jobs: Map<string, Job[]>;
  meanings: string[];
  ask: string;
  noteOf: (q: QuizQuestion) => string;
  resume?: { markers: string[]; carry: Carry };
  onReport: (r: QuizReport) => void;
}) {
  const [questions, setQuestions] = useState<QuizQuestion[]>(() =>
      resume ? quizFor(jobs, meanings, resume.markers) : quiz(jobs, meanings),
    ),
    before = useRef(resume?.carry),
    [at, setAt] = useState(0),
    [picked, setPicked] = useState<string[]>([]);
  const nextButton = useRef<HTMLButtonElement>(null),
    first = useRef<HTMLButtonElement>(null);
  const q = questions[at],
    chosen = picked[at],
    quizId = useRef(resume?.carry.id ?? newSessionId()),
    answered = picked.filter(Boolean).length;
  useEffect(() => {
    if (!answered) return;
    const wrong = questions.filter((x, i) => picked[i] && picked[i] !== x.job.meaning),
      was = before.current;
    onReport({
      id: quizId.current,
      right: (was?.right ?? 0) + answered - wrong.length,
      total: (was?.total ?? 0) + answered,
      missed: [...(was?.missed ?? []), ...wrong.map(x => ({ key: x.marker, text: `${x.marker} (${x.job.meaning})` }))],
      done: answered === questions.length,
      rest: questions.slice(answered).map(x => x.marker),
    });
  }, [answered]);
  const moved = useRef(false);
  useEffect(() => {
    if (chosen) nextButton.current?.focus({ preventScroll: true });
  }, [chosen]);
  useEffect(() => {
    if (moved.current) first.current?.focus({ preventScroll: true });
    moved.current = true;
  }, [at, questions]);
  const restart = () => {
    quizId.current = newSessionId();
    before.current = undefined;
    setQuestions(quiz(jobs, meanings));
    setAt(0);
    setPicked([]);
  };
  if (!q) {
    const right = questions.filter((x, i) => picked[i] === x.job.meaning).length;
    return (
      <div className="quiz">
        <div className="deck-done">
          <h2>Quiz Done</h2>
          <p className="muted">
            {right} of {questions.length} right.
          </p>
          <div className="flash-actions one">
            <button type="button" className="primary" onClick={restart}>
              Start a New Quiz
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="quiz">
      <div className="flash">
        <div className="flash-top">
          <span>Quiz</span>
          <span>
            Question {at + 1} of {questions.length}
          </span>
        </div>
        <div className="flash-face">
          <p className="flash-front">{q.marker}</p>
          <p className="quiz-ask">{ask}</p>
        </div>
      </div>
      <div className="options" role="group" aria-label="Answers">
        {q.options.map((o, i) => (
          <button
            key={o}
            ref={i === 0 ? first : undefined}
            type="button"
            disabled={!!chosen}
            className={chosen ? (o === q.job.meaning ? 'right' : o === chosen ? 'wrong' : '') : ''}
            onClick={() =>
              setPicked(p => {
                const n = [...p];
                n[at] = o;
                return n;
              })
            }
          >
            {o}
          </button>
        ))}
      </div>
      {chosen && (
        <>
          <div className="verdict" role="status">
            <strong>{chosen === q.job.meaning ? 'Right.' : `Not quite: it is ${q.job.meaning}.`}</strong>
            <p>{noteOf(q)}</p>
          </div>
          <div className="flash-actions one">
            <button ref={nextButton} type="button" className="primary" onClick={() => setAt(at + 1)}>
              {at + 1 < questions.length ? 'Next Question' : 'See Your Result'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
