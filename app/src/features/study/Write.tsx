import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { WritingTask1, WritingTask2 } from '../../content/study';
import {
  alsoRight,
  check,
  corrected,
  DEFAULT_KINDS,
  formalQuestions,
  isRight,
  linkingQuestions,
  otherForms,
  round as randomRound,
  wordQuestions,
  wordRound,
  WRITE_KINDS,
  type Verdict,
  type WriteKind,
  type WriteQuestion,
} from '../../engine/studyWrite';
import { linkingGapQuestions } from '../../engine/studyLinkingGaps';
import { meaningQuestions } from '../../engine/studyMeanings';
import { packQuestions } from '../../engine/studyPacks';
import { newSessionId, type Carry, type Missed } from '../../engine/studySessions';
import { mapGapQuestions } from '../../engine/studyMaps';
import { checkGap, numberQuestions, trendGapQuestions } from '../../engine/studyTask1';
import { useRemembered } from '../../storage/remembered';
import { Segmented } from '../ielts/SpeakingControls';
import { GapFace } from './Gap';
import { headsOf, PackList, titleCase } from './PackFinder';
import { PackWindow } from './PackWindow';

type Result = { q: WriteQuestion; given: string; right: boolean };
type Checked = Verdict & { given: string; overridden?: boolean; fits?: boolean }; // fits: another word of the movement, counted right
/** How a typed answer is judged: a gap card also takes another word of its movement that fits, and says so. */
const judge = (q: WriteQuestion, typed: string): Verdict & { fits?: boolean } => {
  if (!q.gap) return check(typed, q.accepted);
  const r = checkGap(q.gap, typed);
  return r.verdict === 'fits' ? { verdict: 'right', near: r.near, close: false, fits: true } : (r as Verdict);
};
type Round = { items: WriteQuestion[]; at: number; results: Result[]; checked: Checked | null };
/** A round to run, from a sheet's setup: the page opens it full screen. */
export type WriteRun = { items: WriteQuestion[]; name: string; deck?: string; others?: (q: WriteQuestion) => WriteQuestion[] }; // deck: the side written on Formal Words, kept with the round in Previous Sessions
export type RoundReport = { id: string; right: number; total: number; missed: Missed[]; done: boolean; rest: string[] };

const Shuffle = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path
      d="M3 7h3.5c2 0 3.2.9 4.3 2.6l2.4 4.8c1.1 1.7 2.3 2.6 4.3 2.6H21M3 17h3.5c2 0 3.2-.9 4.3-2.6M13.2 9.6C14.3 7.9 15.5 7 17.5 7H21M18 4l3 3-3 3M18 14l3 3-3 3"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** The setup: what the round asks (`children`: the sheet's own choices), how many questions, and Start Writing. */
export function WriteSetup({
  title,
  about,
  total,
  emptyNote,
  children,
  onStart,
}: {
  title: string;
  about: string;
  total: number;
  emptyNote?: string;
  children: React.ReactNode;
  onStart: () => void;
}) {
  return (
    <div className="deck">
      <section className="today write-setup starting" aria-label={`Write: ${title}`}>
        <h3>{title}</h3>
        <p className="about">{about}</p>
        {children}
        {/* The app's Start bar (the user, 2026-12-05): on a phone pinned above the tab bar, as on the GRE and IELTS pages. */}
        <div className="start-bar write-start">
          <div>
            <strong>Write: {title}</strong>
            <p>
              {total
                ? `${total.toLocaleString('en-US')} question${total === 1 ? '' : 's'} to draw from`
                : (emptyNote ?? 'Tick at least one kind to ask for')}
            </p>
          </div>
          <button type="button" className="primary" disabled={!total} onClick={onStart}>
            Start Writing
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * A Write round, like Quizlet's Write: the prompt, what to write, and an answer line; Check (Enter) or I Don't Know. A right answer
 * says so with the other answers taken; a slip of a letter or two is corrected letter by letter; a wrong one shows the answer, which you
 * write once to go on, or Count It as Right. Random Form (Word List) swaps the question for another form of the same word.
 * At the end, the score and the missed ones, which can be written again. After every answer it reports (`onReport`) for Previous Sessions: the score so far and the
 * questions still to ask, so a round left half-way can be continued (`carry`: the answers already given in the round it continues).
 */
export function WriteRound({
  items,
  name,
  others,
  carry,
  onNew,
  onReport,
}: {
  items: WriteQuestion[];
  name: string;
  others?: (q: WriteQuestion) => WriteQuestion[];
  carry?: Carry;
  onNew: () => void;
  onReport: (r: RoundReport) => void;
}) {
  const [round, setRound] = useState<Round>({ items, at: 0, results: [], checked: null }),
    [typed, setTyped] = useState(''),
    roundId = useRef(carry?.id ?? newSessionId()),
    before = useRef(carry);
  const field = useRef<HTMLInputElement>(null),
    next = useRef<HTMLButtonElement>(null),
    result = useRef<HTMLDivElement>(null);
  const q = round.items[round.at],
    c = round.checked,
    done = round.at === round.items.length,
    actions = useRef<HTMLDivElement>(null);
  useAboveKeyboard(actions, !done);
  const answered = round.results.length + (c ? 1 : 0); // the question just checked counts, though Next has not been pressed
  useEffect(() => {
    if (!answered) return;
    const here = [...round.results.map(r => ({ q: r.q, right: r.right })), ...(c ? [{ q, right: c.verdict === 'right' }] : [])],
      wrong = here.filter(r => !r.right),
      was = before.current;
    onReport({
      id: roundId.current,
      right: (was?.right ?? 0) + here.length - wrong.length,
      total: (was?.total ?? 0) + here.length,
      missed: [...(was?.missed ?? []), ...wrong.map(r => ({ key: r.q.key, text: r.q.answer }))],
      done,
      rest: round.items.slice(answered).map(x => x.key),
    });
  }, [answered, c, done]);
  useEffect(() => {
    if (done) result.current?.focus({ preventScroll: true });
    else if (c?.verdict === 'right') next.current?.focus({ preventScroll: true });
    else field.current?.focus({ preventScroll: true });
  }, [round.at, c, done]);

  if (done)
    return (
      <Summary
        round={round}
        again={() => {
          roundId.current = newSessionId();
          before.current = undefined;
          setRound({ items: round.results.filter(r => !r.right).map(r => r.q), at: 0, results: [], checked: null });
          setTyped('');
        }}
        onNew={onNew}
        focus={result}
      />
    );
  const missed = !!c && c.verdict !== 'right',
    copied = missed && isRight(typed, q.accepted);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!c) {
      if (typed.trim().length > (q.gap ? 1 : 0)) {
        setRound({ ...round, checked: { ...judge(q, typed), given: typed.trim() } });
        setTyped('');
      }
    } else if (!missed || copied) goOn();
  };
  const goOn = () => {
    setRound({
      ...round,
      at: round.at + 1,
      checked: null,
      results: [...round.results, { q, given: c!.given, right: c!.verdict === 'right' }],
    });
    setTyped('');
  };
  const dontKnow = () => {
    setRound({ ...round, checked: { ...judge(q, ''), given: '' } });
    setTyped('');
  };
  const swap = () => {
    const pool = others!(q);
    const items = [...round.items];
    items[round.at] = pool[Math.floor(Math.random() * pool.length)];
    setRound({ ...round, items });
    setTyped('');
  };
  const rightSoFar = round.results.filter(r => r.right).length,
    last = round.at + 1 === round.items.length;
  const pool = others?.(q) ?? [];

  return (
    <div className="deck write">
      <div className="write-top">
        <ol className="write-track" aria-hidden="true">
          {round.items.map((x, i) => (
            <li key={i} className={i < round.results.length ? (round.results[i].right ? 'right' : 'wrong') : i === round.at ? 'now' : ''} />
          ))}
        </ol>
        <span className="write-tally">
          {rightSoFar} right, {round.results.length - rightSoFar} missed
        </span>
      </div>
      <form className="flash" onSubmit={submit} aria-label={`Question ${round.at + 1} of ${round.items.length}`}>
        <div className="flash-top">
          <span>{name}</span>
          <span>
            Question {round.at + 1} of {round.items.length}
          </span>
        </div>
        {q.gap ? (
          <>
            <GapFace
              c={q.gap}
              typed={typed}
              onType={setTyped}
              shown={!!c}
              verdict={c ? { verdict: c.fits ? 'fits' : c.verdict, near: c.near, close: c.close } : null}
              wrote={c?.given ?? ''}
              field={field}
            />
            {missed && (
              <div className="answer-line t1-gap-copy">
                <label htmlFor="write-copy">Write the answer to go on</label>
                <input
                  id="write-copy"
                  ref={field}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  enterKeyHint="go"
                  value={typed}
                  onChange={e => setTyped(e.target.value)}
                />
              </div>
            )}
          </>
        ) : (
          <div className="flash-face">
            <p className="flash-front">{q.prompt}</p>
            {q.part && <p className="pos">{q.part}</p>}
            <p className="write-ask">
              {q.ask[0]}
              <b>{q.ask[1]}</b>
              {q.ask[2]}
            </p>
            {others && !c && (
              <button
                type="button"
                className="text-button reroll"
                onClick={swap}
                disabled={!pool.length}
                title={pool.length ? undefined : 'This word has no other form among those ticked'}
              >
                <Shuffle />
                Random Form
              </button>
            )}
            {!missed && (
              <div className={`answer-line${c ? ' right' : ''}`}>
                <label htmlFor="write-answer">Your answer</label>
                <input
                  id="write-answer"
                  ref={field}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  enterKeyHint="go"
                  value={c ? c.given : typed}
                  readOnly={!!c}
                  onChange={e => setTyped(e.target.value)}
                />
              </div>
            )}
            {c && (
              <div className="write-result">
                {c.verdict === 'right' ? (
                  <>
                    <p className="says right" role="status">
                      {c.overridden ? 'Counted as right.' : 'Right.'}
                    </p>
                    {!c.overridden && alsoRight(q.accepted, c.near).length > 0 && (
                      <p className="also">Also right: {alsoRight(q.accepted, c.near).join(' / ')}</p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="says missed" role="status">
                      {c.verdict === 'almost' ? 'Almost: check the spelling.' : c.given ? 'Not quite.' : 'Here is the answer.'}
                    </p>
                    <dl>
                      {c.given && (
                        <>
                          <dt>You wrote</dt>
                          <dd>
                            {c.close ? (
                              corrected(c.given, c.near).map((m, i) =>
                                m.kind === 'del' ? (
                                  <del key={i}>{m.text}</del>
                                ) : m.kind === 'ins' ? (
                                  <ins key={i}>{m.text}</ins>
                                ) : (
                                  <React.Fragment key={i}>{m.text}</React.Fragment>
                                ),
                              )
                            ) : (
                              <del>{c.given}</del>
                            )}
                          </dd>
                        </>
                      )}
                      <dt>{q.label}</dt>
                      <dd className="correct">{q.answer}</dd>
                    </dl>
                  </>
                )}
              </div>
            )}
            {missed && (
              <div className="answer-line">
                <label htmlFor="write-copy">Write the answer to go on</label>
                <input
                  id="write-copy"
                  ref={field}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  enterKeyHint="go"
                  value={typed}
                  onChange={e => setTyped(e.target.value)}
                />
              </div>
            )}
          </div>
        )}
      </form>
      <div className="write-actions" ref={actions}>
        {!c ? (
          <>
            <button type="button" className="quiet" onClick={dontKnow}>
              I Don’t Know
            </button>
            <button type="button" className="primary" onClick={submit}>
              Check<kbd>Enter</kbd>
            </button>
          </>
        ) : (
          <>
            {missed && c.given && (
              <button
                type="button"
                className="quiet"
                onClick={() => setRound({ ...round, checked: { ...c, verdict: 'right', overridden: true } })}
              >
                Count It as Right
              </button>
            )}
            <button ref={next} type="button" className="primary" disabled={missed && !copied} onClick={goOn}>
              {last ? 'See Your Result' : 'Next Question'}
              <kbd>Enter</kbd>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** On a phone the keyboard covers the bottom of the window: while an answer box has focus, scroll just enough that the buttons under the
 * card stay above the keyboard (the user, 2026-12-05). The visual viewport is the part not under the keyboard. */
function useAboveKeyboard(below: React.RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const vv = window.visualViewport;
    const fit = () => {
      const el = below.current;
      if (!el || !(document.activeElement instanceof HTMLInputElement)) return;
      const stage = el.closest<HTMLElement>('.study-stage'),
        covered = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      stage?.style.setProperty('--keyboard', `${covered}px`); // room under the round, so the stage can scroll its buttons above the keyboard
      const over = el.getBoundingClientRect().bottom + 10 - (vv ? vv.offsetTop + vv.height : window.innerHeight);
      if (over <= 0) return;
      if (stage) stage.scrollTop += over;
      else window.scrollBy(0, over);
    };
    let timer = 0;
    const later = () => {
      fit();
      clearTimeout(timer);
      timer = window.setTimeout(fit, 350);
    }; // again once the keyboard has opened
    document.addEventListener('focusin', later);
    vv?.addEventListener('resize', fit);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('focusin', later);
      vv?.removeEventListener('resize', fit);
    };
  }, [on, below]);
}

function Summary({
  round,
  again,
  onNew,
  focus,
}: {
  round: Round;
  again: () => void;
  onNew: () => void;
  focus: React.RefObject<HTMLDivElement | null>;
}) {
  const missed = round.results.filter(r => !r.right);
  return (
    <div className="deck">
      <section className="today write-setup" aria-label="Round Result">
        <div className="write-score" ref={focus} tabIndex={-1}>
          {round.results.length - missed.length} of {round.results.length}
          <small>{missed.length ? 'right in this round' : 'right: every one'}</small>
        </div>
        {missed.length > 0 && (
          <ul className="missed-list">
            {missed.map(r => (
              <li key={r.q.key}>
                <span className="q">
                  {r.q.prompt}
                  {r.q.kind && <i> {r.q.ask[1]}</i>}
                </span>
                <span className="a">
                  {r.given ? (
                    <>
                      You wrote <del>{r.given}</del>.{' '}
                    </>
                  ) : (
                    'Not written. '
                  )}
                  Answer: <b>{r.q.answer}</b>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="write-actions">
          {missed.length > 0 ? (
            <>
              <button type="button" className="quiet" onClick={onNew}>
                New Round
              </button>
              <button type="button" className="primary" onClick={again}>
                Write the {missed.length} Missed Again
              </button>
            </>
          ) : (
            <button type="button" className="primary" onClick={onNew}>
              New Round
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

type Start = (run: WriteRun) => void;
/** A sheet's Write setup; Start Writing hands the round to the page, which runs it full screen (New Round and Exit come back here). */
function WriteSheet({
  name,
  deck,
  about,
  total,
  emptyNote,
  options,
  make,
  others,
  onStart,
}: {
  name: string;
  deck?: string;
  about: string;
  total: number;
  emptyNote?: string;
  options: React.ReactNode;
  make: () => WriteQuestion[];
  others?: (q: WriteQuestion) => WriteQuestion[];
  onStart: Start;
}) {
  return (
    <WriteSetup
      title={name}
      about={about}
      total={total}
      emptyNote={emptyNote}
      onStart={() => onStart({ items: make(), name, deck, others })}
    >
      {options}
    </WriteSetup>
  );
}

type Size = '10' | '20' | 'all';
const useSize = () => useRemembered<Size>('study-write-size', '10', v => v === '10' || v === '20' || v === 'all');
const sizeOf = (size: Size) => (size === 'all' ? Infinity : Number(size));
const Questions = ({ size, setSize }: { size: Size; setSize: (s: Size) => void }) => (
  <div className="opt">
    <span aria-hidden="true">Questions</span>
    <Segmented
      label="Questions"
      value={size}
      onChange={setSize}
      options={[
        ['10', '10'],
        ['20', '20'],
        ['all', 'All'],
      ]}
    />
  </div>
);

/** Word List: Ask With Packs (a meaning and one letter, write the word) or Forms (a named form of a word); one pack found by typing a word, or all of them. */
export function WordsWrite({ data, onStart }: { data: WritingTask2; onStart: Start }) {
  const [packText, setPackText] = useRemembered<string>('study-packs', '', v => /^[a-z,-]*$/.test(v)),
    [winHead, setWinHead] = useState('');
  const [ask, setAsk] = useRemembered<'packs' | 'forms'>('study-write-words', 'packs', v => v === 'packs' || v === 'forms');
  const [kindText, setKindText] = useRemembered(
    'study-write-kinds',
    DEFAULT_KINDS.join(','),
    v => v === '' || v.split(',').every(k => WRITE_KINDS.some(([x]) => x === k)),
  );
  const [size, setSize] = useSize();
  const kinds = (kindText ? kindText.split(',') : []) as WriteKind[],
    forms = ask === 'forms';
  const heads = useMemo(
      () => data.words.sublists.flatMap(s => s.words.map(w => w.word)).filter(h => data.packs.packs[h]?.cards.length),
      [data],
    ),
    picked = useMemo(() => headsOf(packText, data.packs), [data, packText]),
    setPicked = (v: string[]) => setPackText(v.join(','));
  const used = useMemo(() => (picked.length ? picked : heads), [picked, heads]);
  const all = useMemo(() => packQuestions(used, data.packs), [data, used]),
    formQs = useMemo(() => wordQuestions(data.parts, used), [data, used]);
  const tick = (k: WriteKind, on: boolean) =>
    setKindText(
      WRITE_KINDS.map(([x]) => x)
        .filter(x => (x === k ? on : kinds.includes(x)))
        .join(','),
    );
  const name = `${forms ? 'Forms: ' : ''}${picked.length === 0 ? 'All Packs' : picked.length === 1 ? `${titleCase(data.packs.packs[picked[0]].name)} Pack` : `${picked.length} Packs`}`;
  return (
    <WriteSheet
      name={name}
      deck={forms ? undefined : 'packs'}
      onStart={onStart}
      emptyNote={forms && kinds.length ? 'No question of the ticked kinds in these packs. Tick another kind.' : undefined}
      total={forms ? formQs.filter(q => kinds.includes(q.kind!)).length : all.length}
      about={
        forms
          ? 'Each question names a word and the form to write: a noun, a plural, a past tense, an antonym and so on. Spelling counts.'
          : 'Each card shows a meaning, the part of speech and the first letter. Write the word, whichever word of its pack it is. Spelling counts.'
      }
      make={() => (forms ? wordRound(formQs, kinds, data.parts, sizeOf(size)) : randomRound(all, sizeOf(size)))}
      others={forms ? q => otherForms(formQs, q, kinds) : undefined}
      options={
        <>
          <div className="opt grid">
            <span aria-hidden="true">Packs</span>
            <PackList bare heads={heads} packs={data.packs} ticked={picked} onTick={setPicked} onOpen={setWinHead} />
          </div>
          {winHead && (
            <PackWindow
              head={winHead}
              packs={data.packs}
              parts={data.parts}
              picked={picked.includes(winHead)}
              onClose={() => setWinHead('')}
              onToggle={() => {
                setPicked(picked.includes(winHead) ? picked.filter(x => x !== winHead) : [...picked, winHead]);
                setWinHead('');
              }}
            />
          )}
          <div className="opt">
            <span aria-hidden="true">Ask With</span>
            <Segmented
              label="Ask With"
              value={ask}
              onChange={setAsk}
              options={[
                ['packs', 'Packs'],
                ['forms', 'Forms'],
              ]}
            />
          </div>
          {forms && (
            <div className="opt grid">
              <span aria-hidden="true">Ask For</span>
              <fieldset className="kind-boxes">
                <legend className="sr-only">Ask For</legend>
                {WRITE_KINDS.map(([k, label]) => (
                  <label
                    key={k}
                    className={
                      [kinds.includes(k) ? 'on' : '', formQs.some(q => q.kind === k) ? '' : 'none'].filter(Boolean).join(' ') || undefined
                    }
                    title={formQs.some(q => q.kind === k) ? undefined : `These packs have no ${label.toLowerCase()} to ask`}
                  >
                    <input type="checkbox" checked={kinds.includes(k)} onChange={e => tick(k, e.target.checked)} />
                    {label}
                  </label>
                ))}
              </fieldset>
            </div>
          )}
          <Questions size={size} setSize={setSize} />
        </>
      }
    />
  );
}

/** Formal Words: which side you write, and how many questions. */
export function FormalWrite({ data, keys, onStart }: { data: WritingTask2; keys: string[]; onStart: Start }) {
  const [side, setSide] = useRemembered<'formal' | 'informal'>('study-write-side', 'formal', v => v === 'formal' || v === 'informal');
  const [size, setSize] = useSize();
  const all = useMemo(() => formalQuestions(data.formal.pairs, keys, side), [data, keys, side]);
  return (
    <WriteSheet
      name="Formal Words"
      deck={side}
      onStart={onStart}
      total={all.length}
      about="Read one side of a pair and write the other. Any one of the choices is right. Spelling counts."
      make={() => randomRound(all, sizeOf(size))}
      options={
        <>
          <div className="opt">
            <span aria-hidden="true">You Write</span>
            <Segmented
              label="You Write"
              value={side}
              onChange={setSide}
              options={[
                ['formal', 'Formal'],
                ['informal', 'Everyday'],
              ]}
            />
          </div>
          <Questions size={size} setSize={setSize} />
        </>
      }
    />
  );
}

/** Linking Words (the user, 2026-12-07, like Trend Words): the file's sentence with the linking word to write (one letter shown), or a job at a level, where any word of that cell of the table is right. */
export function LinkingWrite({ data, onStart }: { data: WritingTask2; onStart: Start }) {
  const [size, setSize] = useSize();
  const [ask, setAsk] = useRemembered<'sentences' | 'jobs'>('study-write-linking', 'sentences', v => v === 'sentences' || v === 'jobs');
  const sentences = useMemo(() => linkingGapQuestions(data.linking, data.linkingGaps), [data]),
    jobs = useMemo(() => linkingQuestions(data.linking.table, data.linking.levels), [data]);
  const all = ask === 'sentences' ? sentences : jobs;
  return (
    <WriteSheet
      name="Linking Words"
      deck={ask}
      onStart={onStart}
      total={all.length}
      about={
        ask === 'sentences'
          ? 'Each card shows a sentence from the file with a linking word missing, and one letter to start it. Write the word. Another word that the file groups with it also fits and counts. Spelling counts.'
          : 'Read a job and how formal the word should be, and write a linking word that fits. Any word from that cell of the table is right.'
      }
      make={() => randomRound(all, sizeOf(size))}
      options={
        <>
          <div className="opt">
            <span aria-hidden="true">Ask With</span>
            <Segmented
              label="Ask With"
              value={ask}
              onChange={setAsk}
              options={[
                ['sentences', 'Sentences'],
                ['jobs', 'Jobs'],
              ]}
            />
          </div>
          <Questions size={size} setSize={setSize} />
        </>
      }
    />
  );
}

/** Trend Words: gap cards, a picture of the movement and a sentence with the word to write (one letter shown). */
export function TrendsWrite({ data, onStart }: { data: WritingTask1; onStart: Start }) {
  const [size, setSize] = useSize();
  const all = useMemo(() => trendGapQuestions(data.trends, data.gaps), [data]);
  return (
    <WriteSheet
      name="Trend Words"
      onStart={onStart}
      total={all.length}
      about="Each card shows a movement and a sentence with a word missing, and one letter to start it. Write the word. Another word of the same movement also fits and counts. Spelling counts."
      make={() => randomRound(all, sizeOf(size))}
      options={<Questions size={size} setSize={setSize} />}
    />
  );
}

/** Numbers and Dates: a number to say in words; any phrase the file gives for it is right. */
export function NumbersWrite({ data, onStart }: { data: WritingTask1; onStart: Start }) {
  const [size, setSize] = useSize();
  const all = useMemo(() => numberQuestions(data.numbers), [data]);
  return (
    <WriteSheet
      name="Numbers and Dates"
      onStart={onStart}
      total={all.length}
      about="Read a number and write how to say it: a fraction, a proportion or a rough amount. Any phrase the file gives for it is right. Spelling counts."
      make={() => randomRound(all, sizeOf(size))}
      options={<Questions size={size} setSize={setSize} />}
    />
  );
}

/** Describing Maps (the user, 2026-12-07): the sentences of its words and of the compass, from every deck or one; another word of the group that fits also counts. */
export function MapsWrite({ data, onStart }: { data: WritingTask1; onStart: Start }) {
  const [size, setSize] = useSize();
  const [from, setFrom] = useRemembered<string>('study-write-maps', 'all', v => v === 'all' || v === 'directions' || /^[1-4]$/.test(v));
  const all = useMemo(() => mapGapQuestions(data.maps, data.mapGaps), [data]),
    groups = data.maps.groups.map(g => g.name);
  const group = /^[1-4]$/.test(from) ? groups[Number(from) - 1] : null,
    name = from === 'all' ? 'All Decks' : (group ?? 'Directions');
  const asked = useMemo(() => all.filter(q => from === 'all' || q.gap!.group === (group ?? 'Directions')), [all, from, group]);
  return (
    <WriteSheet
      name={name}
      onStart={onStart}
      total={asked.length}
      about="Each card shows a sentence from the file with a word or phrase missing, and one letter to start it. For a direction, the compass shows where the needle points. Write the missing words. Another word of the same group that fits also counts. Spelling counts."
      make={() => randomRound(asked, sizeOf(size))}
      options={
        <>
          <div className="opt grid study-deck-opt">
            <span aria-hidden="true">Deck</span>
            <Segmented
              className="sublist-row study-deck-row"
              label="Deck"
              value={from}
              onChange={setFrom}
              options={[
                ['all', 'All'],
                ['directions', 'Directions'],
                ...groups.map((g, i) => [String(i + 1), data.mapGaps.short[g]] as const),
              ]}
            />
          </div>
          <Questions size={size} setSize={setSize} />
        </>
      }
    />
  );
}
