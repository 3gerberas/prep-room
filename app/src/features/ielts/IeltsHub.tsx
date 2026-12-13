import React, { useEffect, useRef, useState } from 'react';
import { ieltsBooks, ready, SKILLS, type IeltsBook, type IeltsSkill } from '../../content/ielts';
import { takeRetry } from './retryIntent';
import { useRemembered } from '../../storage/remembered';
import { Toggle } from '../../components/Toggle';
import { Icon } from '../../components/Icon';
import { questionsOf, scoreTest } from '../../engine/ielts';
import { speakingCards, speakingDeck } from '../../engine/speaking';
import { runSeconds } from '../../engine/speakingRun';
import { wordCount } from '../../engine/exam';
import { createIeltsSession, secondsLeft, type IeltsSession } from '../../engine/ieltsSessions';
import { IeltsQueue, readIeltsSessions } from '../../storage/ieltsSessions';
import { adopt } from '../../storage/recovery';
import { getUnsavedIelts, setActivity } from '../../storage/activity';
import type { SaveState } from '../../storage/attempts';
import { pushRoute } from '../../routing';
import { IeltsReading } from './IeltsReading';
import { IeltsWriting } from './IeltsWriting';
import { SpeakingCardScreen } from './SpeakingCardScreen';
import { SpeakingTimedRun } from './SpeakingTimedRun';
import { unlockAudio } from './speech';
import { IeltsListening } from './IeltsListening';
import { ieltsRow, kindLabel } from '../../engine/sessions';
import { sectionSession, sittings, type Gap, type Sitting } from '../../engine/ieltsSitting';
import { BetweenSections, FullCellState, FullResults, FullTestSetup } from './FullTest';
import { StatusBadge } from '../../components/StatusBadge';
import { saveFailureText } from '../../storage/saveFailure';

type Choice = 'whole' | '1' | '2' | '3' | '4';
type Picked = { test: number; skill: IeltsSkill | 'full'; choice: Choice };
/** The cell and part last used (picked, started or resumed), remembered as "test:skill:part" so the IELTS page opens where you left; "full" is a test's Full Test. */
const CELL = /^([0-3]):(full|listening|reading|writing|speaking):(whole|[1-4])$/;
const cellOf = (v: string): Picked => {
  const [, test, skill, choice] = CELL.exec(v)!;
  return { test: +test, skill: skill as Picked['skill'], choice: choice as Choice };
};
/** A Full Test needs its Listening (with the recording), Reading and Writing. */
const fullReady = (book: IeltsBook, test: number) =>
  ready(book, 'listening') &&
  ready(book, 'reading') &&
  !!book.listeningTests[test] &&
  !!book.listeningAudio[test] &&
  !!book.readingTests[test] &&
  !!book.writingTests[test];
const SECTION_NAME = { listening: 'Listening', reading: 'Reading', writing: 'Writing' } as const;
const cellText = (p: Picked) => `${p.test}:${p.skill}:${p.choice}`;
/** What Start asks for: which book, test and passage (0 for the whole test, always on its 60-minute clock), and whether a passage runs on its 20-minute clock. */
type StartChoice = { bookId: string; test: number; skill: 'reading' | 'writing' | 'listening'; passage: number; timed: boolean };
const sessionFromHash = () => new URLSearchParams(location.hash.slice(1)).get('ielts') || null;
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
/** A session's raw score (a passage, or the whole test), from the book's key. */
const scoreOf = (s: IeltsSession) => {
  if (s.skill === 'writing') return null;
  const book = ieltsBooks.find(b => b.id === s.bookId),
    test = s.skill === 'listening' ? book?.listeningTests[s.test] : book?.readingTests[s.test];
  return test ? scoreTest(test, s.part, s.responses) : null;
};
/** Minutes left on a timed session's clock; a Listening session shows none (its deadline only records that the recording began). */
const clockLeft = (s: IeltsSession) => (s.skill === 'listening' ? null : secondsLeft(s));
const RECENT = 3;
/** Where a session stands, as the Continue card says it: the part, the question, and the time left on a clock. */
function whereIs(s: IeltsSession) {
  if (s.skill === 'writing') {
    const words = Object.values(s.essays ?? {}).reduce((n, text) => n + wordCount(text), 0),
      left = secondsLeft(s);
    return `${partName(s)} · ${words} words${left !== null ? ` · ${Math.ceil(left / 60)} min left` : ''}`;
  }
  const book = ieltsBooks.find(b => b.id === s.bookId),
    test = s.skill === 'listening' ? book?.listeningTests[s.test] : book?.readingTests[s.test];
  const numbers = (test ? (s.part === 0 ? test.passages : test.passages.filter(p => p.number === s.part)) : [])
    .flatMap(questionsOf)
    .map(q => q.number);
  const left = clockLeft(s);
  return `${partName(s)} · question ${numbers.indexOf(s.current) + 1} of ${numbers.length}${left !== null ? ` · ${Math.ceil(left / 60)} min left` : ''}`;
}
const partName = (s: IeltsSession) =>
  s.skill === 'writing'
    ? s.part === 0
      ? 'Both tasks'
      : `Task ${s.part}`
    : s.skill === 'listening'
      ? s.part === 0
        ? 'Whole recording'
        : `Part ${s.part}`
      : s.part === 0
        ? 'Whole test'
        : `Passage ${s.part}`;
/** What a grid cell says about its newest session: In Progress and where, or the raw score; nothing yet means Not Started. */
function CellState({ s }: { s?: IeltsSession }) {
  if (!s) return <span className="state">Not Started</span>;
  if (s.status === 'in_progress') {
    const left = clockLeft(s);
    return (
      <>
        <span className="state">In Progress</span>
        <span className="detail">
          {partName(s)}
          {left !== null ? `, ${Math.ceil(left / 60)} min left` : ''}
        </span>
      </>
    );
  }
  const score = scoreOf(s);
  return (
    <>
      {score ? (
        <span className="score">
          {score.correct} <small>/ {score.total}</small>
        </span>
      ) : (
        <span className="state">Finished</span>
      )}
      <span className="detail">
        {partName(s)}, {shortDate(s.submittedAt ?? s.updatedAt)}
      </span>
    </>
  );
}
type Setup = {
  options: [Choice, string, string?, string?][];
  /* value, name (the Start bar's and the button's accessible name), the button's text if shorter, a narrow row's text */ time?: string;
  note: React.ReactNode;
  summary: string[];
  start: string;
};

/** What a cell's setup offers: the parts to choose from, the clock for a single part, and the line that says what the choice means. */
function setupOf(book: IeltsBook, { test, skill }: Picked, choice: Choice, timed: boolean): Setup {
  const t = book.tests[test],
    whole = choice === 'whole';
  if (skill === 'reading') {
    const data = book.readingTests[test + 1]?.passages.find(p => p.number === +choice);
    const questions = data ? questionsOf(data).length : choice === '3' ? 14 : 13; // the book's usual 13, 13 and 14 until a passage has its data
    return {
      options: [
        ['whole', 'Whole Test', 'Whole'],
        ['1', 'Passage 1', 'Passage 1', 'Psg. 1'],
        ['2', 'Passage 2', 'Passage 2', 'Psg. 2'],
        ['3', 'Passage 3', 'Passage 3', 'Psg. 3'],
      ],
      time: whole ? '60 Minutes' : '20 Minutes',
      note: whole ? (
        timed ? (
          <>
            <b>As on the computer test:</b> all three passages on one 60-minute clock, moving freely between them. Your score is out of 40.
          </>
        ) : (
          <>
            <b>Whole test, no clock:</b> all three passages, moving freely between them. Your score is out of 40.
          </>
        )
      ) : (
        <>
          <b>
            Passage {choice}: {t.reading[+choice - 1]}.
          </b>{' '}
          {questions} questions, practised on their own; the answers open when you submit.
        </>
      ),
      summary: whole
        ? [timed ? '60 min' : 'Untimed', '40 questions', timed ? 'test conditions' : 'practice']
        : [timed ? '20 min' : 'Untimed', `${questions} questions`, 'practice'],
      start: whole ? 'Start Test' : 'Start Practice',
    };
  }
  if (skill === 'listening')
    return {
      options: [
        ['whole', 'Whole Recording', 'Whole'],
        ['1', 'Part 1', 'Part 1', 'Pt. 1'],
        ['2', 'Part 2', 'Part 2', 'Pt. 2'],
        ['3', 'Part 3', 'Part 3', 'Pt. 3'],
        ['4', 'Part 4', 'Part 4', 'Pt. 4'],
      ],
      note: whole ? (
        <>
          <b>As on the computer test:</b> the recording plays once with no pause, then you have 2 minutes to check. Keep the Mac&rsquo;s
          launcher running while you listen.
        </>
      ) : (
        <>
          <b>Part {choice}, 10 questions.</b> Pause, rewind and replay as often as you like; the book&rsquo;s audioscript, with the answers
          marked, opens after you submit.
        </>
      ),
      summary: whole ? ['About 30 min', '40 questions', 'plays once'] : ['10 questions', 'pause and replay', 'practice'],
      start: whole ? 'Start Test' : 'Start Practice',
    };
  if (skill === 'writing')
    return {
      options: [
        ['whole', 'Both Tasks'],
        ['1', 'Task 1'],
        ['2', 'Task 2'],
      ],
      time: whole ? '60 Minutes' : choice === '1' ? '20 Minutes' : '40 Minutes',
      note: whole ? (
        timed ? (
          <>
            <b>As on the computer test:</b> both tasks on one 60-minute clock, switching between them as you like. The book&rsquo;s sample
            answers open when you finish.
          </>
        ) : (
          <>
            <b>Both tasks, no clock:</b> switch between them as you like. The book&rsquo;s sample answers open when you finish.
          </>
        )
      ) : choice === '1' ? (
        <>
          <b>Task 1:</b> at least 150 words on {t.writing[0]}.
        </>
      ) : (
        <>
          <b>Task 2:</b> an essay of at least 250 words on {t.writing[1]}.
        </>
      ),
      summary: whole
        ? [timed ? '60 min' : 'Untimed', 'Task 1 and Task 2']
        : [
            timed ? (choice === '1' ? '20 min' : '40 min') : 'Untimed',
            choice === '1' ? 'at least 150 words' : 'at least 250 words',
            'practice',
          ],
      start: whole ? 'Start Both Tasks' : 'Start Practice',
    };
  const deck = book.speakingTests[test + 1] ? speakingDeck(book.speakingTests[test + 1], whole ? 0 : (+choice as 1 | 2 | 3)) : [],
    cards = deck.length,
    minutes = Math.ceil(runSeconds(deck) / 60); // `timed` here is the Timed Test mode
  return {
    options: [
      ['whole', 'All Parts'],
      ['1', 'Part 1', 'Part 1', 'Pt. 1'],
      ['2', 'Part 2', 'Part 2', 'Pt. 2'],
      ['3', 'Part 3', 'Part 3', 'Pt. 3'],
    ],
    note: timed ? (
      <>
        <b>As in the real test:</b> the examiner reads each question and your recording starts by itself, on the clock. You can stop an
        answer early.
      </>
    ) : whole ? (
      <>
        <b>All three parts, in the order of the exam.</b> Each question stays hidden until you reveal it.
      </>
    ) : choice === '1' ? (
      <>
        <b>Part 1.</b> Short answers about everyday topics.
      </>
    ) : choice === '2' ? (
      <>
        <b>Part 2.</b> A cue card: 1 minute to prepare, then up to 2 minutes to speak.
      </>
    ) : (
      <>
        <b>Part 3.</b> Discussion questions on a wider topic.
      </>
    ),
    summary: timed
      ? [`Up to ${minutes} min`, `${cards} ${cards === 1 ? 'card' : 'cards'}`, 'timed']
      : [`${cards} ${cards === 1 ? 'card' : 'cards'}`, 'recorded on this Mac'],
    start: timed ? 'Start Timed Test' : 'Start Speaking',
  };
}

/** The setup under the grid: the choices for the picked cell and the Start bar. */
function SetupPane({
  book,
  picked,
  sessions,
  onChoice,
  onStart,
  onOpen,
  onSpeak,
}: {
  book: IeltsBook;
  picked: Picked;
  sessions: IeltsSession[];
  onChoice: (c: Choice) => void;
  onStart: (s: StartChoice) => void;
  onOpen: (id: string) => void;
  onSpeak: (part: 0 | 1 | 2 | 3, timed: boolean) => void;
}) {
  const choice = picked.choice,
    [timed, setTimed] = useState(choice === 'whole'),
    [mode, setMode] = useState<'practice' | 'timed'>('practice'); // the whole test starts on its clock; a passage starts untimed; Speaking is practice unless you choose the Timed Test
  const s = setupOf(book, picked, choice, picked.skill === 'speaking' ? mode === 'timed' : timed),
    skill = SKILLS.find(([id]) => id === picked.skill)![1],
    title = `Test ${picked.test + 1} ${skill}`;
  const pick = (c: Choice) => {
    onChoice(c);
    setTimed(c === 'whole');
  };
  const part = choice === 'whole' ? 0 : +choice,
    readingTest = book.readingTests[picked.test + 1],
    listeningTest = book.listeningTests[picked.test + 1];
  const canStart =
    picked.skill === 'writing'
      ? !!book.writingTests[picked.test + 1]
      : picked.skill === 'speaking'
        ? !!book.speakingTests[picked.test + 1]
        : picked.skill === 'listening'
          ? !!listeningTest &&
            !!book.listeningAudio[picked.test + 1] &&
            (part === 0 ? listeningTest.passages.length === 4 : listeningTest.passages.some(p => p.number === part))
          : picked.skill === 'reading' &&
            !!readingTest &&
            (part === 0 ? readingTest.passages.length === 3 : readingTest.passages.some(p => p.number === part));
  // Only the newest attempt at this passage counts: an older one left by Start Over is never offered again.
  const newestHere = canStart
    ? sessions.find(x => x.bookId === book.id && x.test === picked.test + 1 && x.skill === picked.skill && x.part === part)
    : undefined;
  const going = newestHere?.status === 'in_progress' ? newestHere : undefined;
  // Review Last Attempt, as on the GRE board: the newest submitted attempt at this part, even while a newer one is in progress. Speaking keeps no attempts.
  const finished = canStart
    ? sessions
        .filter(
          x =>
            x.bookId === book.id && x.test === picked.test + 1 && x.skill === picked.skill && x.part === part && x.status === 'submitted',
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    : undefined;
  const start = () =>
    picked.skill === 'speaking'
      ? (unlockAudio(), onSpeak(part as 0 | 1 | 2 | 3, mode === 'timed'))
      : onStart({
          bookId: book.id,
          test: picked.test + 1,
          skill: picked.skill === 'writing' || picked.skill === 'listening' ? picked.skill : 'reading',
          passage: part,
          timed: picked.skill === 'listening' ? false : timed,
        }); // a Listening session has no clock: the recording is the clock
  return (
    <div className="setup-pane" role="group" aria-label={title}>
      <div className="mode-row">
        <Toggle
          label={skill === 'Reading' ? 'Passages' : skill === 'Writing' ? 'Tasks' : 'Parts'}
          value={choice}
          onChange={pick}
          options={s.options.map(([v, name, text, short]) => [v, name, false, text ? { text, short } : undefined] as const)}
        />
        {picked.skill === 'speaking' && (
          <Toggle
            label="Mode"
            value={mode}
            onChange={setMode}
            options={[
              ['practice', 'Practice'],
              ['timed', 'Timed Test'],
            ]}
          />
        )}
        {s.time && (
          <Toggle
            label="Time"
            value={timed ? 'clock' : 'untimed'}
            onChange={v => setTimed(v === 'clock')}
            options={[
              ['untimed', 'Untimed'],
              ['clock', s.time],
            ]}
          />
        )}
      </div>
      <p className="choice-note">{s.note}</p>
      <div className={`start-bar ${going || finished ? 'two-up' : ''}`}>
        {' '}
        {/* two or more buttons: on a phone they get a row of their own */}
        <div>
          <strong>{s.options.find(([c]) => c === choice)![1]}</strong>
          <p>
            {going
              ? `In progress: ${Object.values(going.responses).filter(a => a.trim()).length} answered${clockLeft(going) !== null ? `, ${Math.ceil(clockLeft(going)! / 60)} min left` : ''}`
              : s.summary.join(' · ')}
          </p>
        </div>
        <div className="start-actions">
          {finished && (
            <button disabled={!ieltsRow(finished).usable} onClick={() => onOpen(finished.id)}>
              Review Last Attempt
            </button>
          )}
          {going ? (
            <>
              <button onClick={start}>Start Over</button>
              <button className="primary" onClick={() => onOpen(going.id)}>
                Continue
              </button>
            </>
          ) : (
            <button className="primary" disabled={!canStart} onClick={start}>
              {s.start}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The IELTS page: a row per test, its Full Test first and then a column per skill, as the book is laid out; picking a cell opens its setup below. */
export function IeltsHub({
  onFocus,
  onSeeAll,
  onBands,
  onStudy,
}: {
  onFocus: (on: boolean) => void;
  onSeeAll: () => void;
  onBands: () => void;
  onStudy: () => void;
}) {
  const [bookId, setBookId] = useRemembered('ielts-book', ieltsBooks[0].id, id => ieltsBooks.some(b => b.id === id));
  const book = ieltsBooks.find(b => b.id === bookId)!;
  const [cell, setCell] = useRemembered<string>('ielts-cell', '0:reading:whole', v => CELL.test(v));
  const picked = cellOf(cell),
    setPicked = (p: Picked) => setCell(cellText(p));
  const shown = (picked.skill === 'full' ? fullReady(book, picked.test + 1) : ready(book, picked.skill))
    ? picked
    : { ...picked, skill: 'writing' as const, choice: 'whole' as const };
  const [gap, setGap] = useRemembered<Gap>('ielts-full-gap', 'ready', v => v === 'ready' || v === 'straight');
  const waits = SKILLS.filter(([skill]) => !ready(book, skill));
  const [sessions, setSessions] = useState<IeltsSession[]>([]),
    [loaded, setLoaded] = useState(false),
    [loadError, setLoadError] = useState('');
  const [openId, setOpenId] = useState<string | null>(sessionFromHash);
  const [card, setCard] = useState<{ test: number; part: 0 | 1 | 2 | 3; timed: boolean } | null>(null); // an open Speaking card: nothing of it is a saved session
  const [save, setSave] = useState<SaveState>({ status: 'saved' });
  const queue = useRef<IeltsQueue | null>(null);
  if (!queue.current) queue.current = new IeltsQueue(setSave);
  const load = () =>
    readIeltsSessions()
      .then(rows => {
        adopt('ielts', rows);
        setSessions(rows);
        setLoaded(true);
        setLoadError('');
        retryNow(rows);
      })
      .catch(e => setLoadError((e as Error).message));
  useEffect(() => {
    void load();
  }, []);
  // A sync or a restored backup changed what is stored: read it again, unless a change of this page's own is still being saved.
  useEffect(() => {
    const imported = () => {
      if (!queue.current?.pending) void load();
    };
    window.addEventListener('gre-imported', imported);
    return () => window.removeEventListener('gre-imported', imported);
  }, []);
  // An unsaved passage is not closed here: the app's guard puts the address back and asks first.
  useEffect(() => {
    const follow = () => {
      if (!getUnsavedIelts()) setOpenId(sessionFromHash());
    };
    window.addEventListener('hashchange', follow);
    window.addEventListener('popstate', follow);
    return () => {
      window.removeEventListener('hashchange', follow);
      window.removeEventListener('popstate', follow);
    };
  }, []);
  const store = (s: IeltsSession) => {
    setSessions(rows => [s, ...rows.filter(r => r.id !== s.id)]);
    queue.current!.enqueue(s);
  };
  useEffect(() => {
    // closing the tab while a change is still being saved asks first, as on the other pages
    const unload = (e: BeforeUnloadEvent) => {
      if (queue.current?.pending) e.preventDefault();
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, []);
  // Backups and My Sessions wait while an IELTS change is saving, and know a timed passage is running.
  useEffect(() => {
    const going = sessions.filter(s => s.status === 'in_progress');
    setActivity(
      'ielts',
      {
        pending: save.status === 'saving',
        error: save.status === 'error',
        active: going.length > 0,
        timed: going.some(s => !!secondsLeft(s)),
      },
      Math.max(0, ...going.map(s => s.deadline ?? 0)),
    );
  }, [save, sessions]);
  const open = (id: string | null) => {
    setOpenId(id);
    pushRoute(id ? `#ielts=${id}` : '#ielts');
    window.scrollTo(0, 0);
  };
  const startNew = (c: StartChoice) => {
    const book = ieltsBooks.find(b => b.id === c.bookId)!;
    const test = c.skill === 'listening' ? book.listeningTests[c.test] : book.readingTests[c.test],
      passage = test?.passages.find(p => p.number === c.passage) ?? test?.passages[0];
    const first = c.skill === 'writing' ? (c.passage === 2 ? 2 : 1) : questionsOf(passage)[0].number; // a Writing session starts on Task 1, or on Task 2 when that is all it holds
    const s = createIeltsSession({
      id: crypto.randomUUID(),
      bookId: c.bookId,
      test: c.test,
      skill: c.skill,
      part: c.passage,
      first,
      timed: c.timed,
    });
    store(s);
    open(s.id);
  };
  /** Start Retry on the Progress page: that part or passage begins at once, untimed, or its unfinished attempt is continued (read once, as the sessions load). */
  function retryNow(rows: IeltsSession[]) {
    const r = takeRetry();
    if (!r) return;
    const here = rows.find(s => s.bookId === r.bookId && s.test === r.test && s.skill === r.skill && s.part === r.part);
    if (here?.status === 'in_progress') open(here.id);
    else startNew({ bookId: r.bookId, test: r.test, skill: r.skill, passage: r.part, timed: false });
  }
  // A Full Test opens at "#ielts=full:<id>"; an unfinished section of one, however it is opened, opens its Full Test, which shows that section,
  // the screen before the next one, or the results.
  const opened = loaded ? sessions.find(s => s.id === openId) : undefined,
    allSittings = sittings(sessions);
  const sittingId = openId?.startsWith('full:')
    ? openId.slice(5)
    : opened?.sitting && opened.status === 'in_progress'
      ? opened.sitting.id
      : null;
  const sitting = sittingId ? allSittings.find(f => f.id === sittingId) : undefined,
    current = sitting?.next ? sitting.sections[sitting.next] : undefined;
  const active = sitting ? (current?.status === 'in_progress' ? current : undefined) : opened;
  useEffect(() => {
    if (sitting && openId !== `full:${sitting.id}`) {
      setOpenId(`full:${sitting.id}`);
      history.replaceState(history.state, '', `#ielts=full:${sitting.id}`);
    }
  }, [sitting?.id]);
  const beginNext = (f: Sitting) => {
    const s = sectionSession({ id: crypto.randomUUID(), sittingId: f.id, bookId: f.bookId, test: f.test, gap: f.gap, skill: f.next! });
    store(s);
    window.scrollTo(0, 0);
  };
  const startFull = () => {
    const id = crypto.randomUUID();
    store(sectionSession({ id: crypto.randomUUID(), sittingId: id, bookId: book.id, test: shown.test + 1, gap, skill: 'listening' }));
    open(`full:${id}`);
  };
  useEffect(() => {
    if (sitting?.next && !current && sitting.gap === 'straight') beginNext(sitting);
  }, [sitting?.id, sitting?.next]); // Go Straight On: the next section begins at once
  useEffect(() => {
    // whatever opens a session or a Full Test (Start, Continue, Resume, My Sessions), the page comes back to its cell and part
    if (sitting) {
      setBookId(sitting.bookId);
      setPicked({ test: sitting.test - 1, skill: 'full', choice: 'whole' });
      return;
    }
    if (!active) return;
    setBookId(active.bookId);
    setPicked({
      test: active.test - 1,
      skill: active.sitting ? 'full' : active.skill,
      choice: active.part === 0 ? 'whole' : (String(active.part) as Choice),
    }); // a Full Test's section belongs to its Full Test
  }, [active?.id, sitting?.id]);
  const activeBook = active && ieltsBooks.find(b => b.id === active.bookId),
    activeWriting = active?.skill === 'writing' ? activeBook?.writingTests[active.test] : undefined;
  const activeTest = active?.skill === 'reading' ? activeBook?.readingTests[active!.test] : undefined,
    activeListening =
      active?.skill === 'listening' && activeBook?.listeningAudio[active.test] ? activeBook.listeningTests[active.test] : undefined, // a Listening session whose recording is not here is not opened
    activePassage = activeTest?.passages.find(p => p.number === active!.part) ?? (active?.part === 0 ? activeTest?.passages[0] : undefined);
  // Full screen only while a passage runs, and always handed back, however the passage closes.
  const activeSpeaking = card ? book.speakingTests[card.test] : undefined;
  useEffect(() => {
    if (!activePassage && !activeWriting && !activeSpeaking && !activeListening && !sitting) return;
    onFocus(true);
    return () => onFocus(false);
  }, [!!activePassage || !!activeWriting || !!activeSpeaking || !!activeListening || !!sitting]);
  if (loadError)
    return (
      <div role="alert" className="error">
        <h3>Saved IELTS Sessions Are Unavailable</h3>
        <p>{loadError}</p>
        <button onClick={() => void load()}>Retry Loading</button>
      </div>
    );
  if (card && activeSpeaking)
    return card.timed ? (
      <SpeakingTimedRun
        key={`${book.id}/${card.test}/${card.part}/timed`}
        book={book}
        test={activeSpeaking}
        part={card.part}
        onExit={() => setCard(null)}
      />
    ) : (
      <SpeakingCardScreen
        key={`${book.id}/${card.test}/${card.part}`}
        book={book}
        test={activeSpeaking}
        part={card.part}
        onExit={() => setCard(null)}
      />
    );
  if (active && activeBook && activeWriting)
    return (
      <IeltsWriting
        key={active.id}
        book={activeBook}
        test={activeWriting}
        session={active}
        saveState={save}
        update={store}
        onRetry={() => queue.current!.retry()}
        onExit={() => open(null)}
      />
    );
  if (active && activeBook && activeListening)
    return (
      <IeltsListening
        key={active.id}
        book={activeBook}
        test={activeListening}
        session={active}
        saveState={save}
        update={store}
        onRetry={() => queue.current!.retry()}
        onExit={() => open(null)}
      />
    );
  if (active && activeBook && activeTest && activePassage)
    return (
      <IeltsReading
        key={active.id}
        book={activeBook}
        test={activeTest}
        passage={activePassage}
        session={active}
        saveState={save}
        update={store}
        onRetry={() => queue.current!.retry()}
        onExit={() => open(null)}
      />
    );
  const sittingBook = sitting && ieltsBooks.find(b => b.id === sitting.bookId);
  if (sitting && sittingBook && !sitting.next)
    return (
      <FullResults
        book={sittingBook}
        sitting={sitting}
        onOpen={open}
        save={save}
        onRetry={() => queue.current!.retry()}
        onExit={() => open(null)}
      />
    );
  if (sitting && sittingBook && !current)
    return (
      <BetweenSections
        book={sittingBook}
        sitting={sitting}
        onBegin={() => beginNext(sitting)}
        save={save}
        onRetry={() => queue.current!.retry()}
        onExit={() => open(null)}
      />
    );
  const failed = save.status === 'error' && (
    <div className="error" role="alert">
      <strong>Your latest IELTS answers have not been saved.</strong>
      <p>{saveFailureText(save.message)}</p>
      <button onClick={() => queue.current!.retry()}>Retry Save</button>
    </div>
  );
  const byNewest = [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const unfinished = byNewest.find(s => s.status === 'in_progress' && ieltsRow(s).usable),
    recent = byNewest.slice(0, RECENT);
  // A Full Test between two sections has no session in progress, so the Continue card offers it when it is newer than any unfinished session.
  const waiting = allSittings.find(f => f.next && !f.sections[f.next]),
    waitingFirst = waiting && (!unfinished || waiting.updatedAt > unfinished.updatedAt) ? waiting : undefined;
  const sittingOf = (test: number) => allSittings.find(f => f.bookId === book.id && f.test === test);
  const newest = (test: number, skill: IeltsSkill) =>
    skill === 'reading' || skill === 'writing' || skill === 'listening'
      ? sessions.find(s => s.bookId === book.id && s.test === test && s.skill === skill)
      : undefined;
  return (
    <div className="ielts-hub">
      {failed}
      <div className="page-top ielts-title">
        <h1>IELTS</h1>
      </div>
      <p className="lede">
        Each Cambridge test has four skills. Practise one on its own, or take Listening, Reading and Writing back to back as a Full Test.
      </p>
      {/* Study and Band Descriptors stand over the books' panel as two tiles of one style, Study first (the user, 2026-12-05; both white with a navy edge, 2026-12-07); the Continue card stands under them (the user, 2026-12-06). */}
      <div className="ielts-extras">
        <button className="extra-tile" onClick={onStudy} aria-labelledby="extra-study-name" aria-describedby="extra-study">
          <span className="tile-icon">
            <Icon name="study" />
          </span>
          <span className="tile-text">
            <strong id="extra-study-name">Study</strong>
            <small id="extra-study">Word lists, linking words, essay rules and a model essay.</small>
          </span>
        </button>
        <button className="extra-tile" onClick={onBands} aria-labelledby="extra-bands-name" aria-describedby="extra-bands">
          <span className="tile-icon">
            <Icon name="bands" />
          </span>
          <span className="tile-text">
            <strong id="extra-bands-name">Band Descriptors</strong>
            <small id="extra-bands">What examiners look for at each band, skill by skill.</small>
          </span>
        </button>
      </div>
      {waitingFirst ? (
        <div className="continue">
          <div>
            <h2>
              {ieltsBooks.find(b => b.id === waitingFirst.bookId)?.label} Test {waitingFirst.test} Full Test
            </h2>
            <p>Next: {SECTION_NAME[waitingFirst.next!]}</p>
          </div>
          <button className="primary" onClick={() => open(`full:${waitingFirst.id}`)}>
            Continue Where You Left Off
          </button>
        </div>
      ) : (
        unfinished && (
          <div className="continue">
            <div>
              <h2>{ieltsRow(unfinished).title}</h2>
              <p>{whereIs(unfinished)}</p>
            </div>
            <button className="primary" onClick={() => open(unfinished.id)}>
              Continue Where You Left Off
            </button>
          </div>
        )
      )}
      <section className="original ielts-board" aria-label="IELTS tests">
        <div className="book-pick">
          <Toggle
            label="Book"
            value={book.id}
            onChange={setBookId}
            options={ieltsBooks.map(b => [b.id, b.label.replace('Cambridge ', '')] as const)}
          />
        </div>
        <div className="skills-grid" role="group" aria-label="Tests by skill">
          <span className="col-head">Full Test</span>
          {SKILLS.map(([id, name]) => (
            <span key={id} className="col-head">
              {name}
            </span>
          ))}
          {waits.length > 0 && (
            <div className="cell waits block" role="note">
              <span className="state">{waits.map(w => w[1]).join(' and ')} Wait for the Answer Key</span>
              <span className="detail">
                The book has no answer key pages for them. Add printed pages 118 to 125 to the book folder and they open here.
              </span>
            </div>
          )}
          {book.tests.map((t, i) => (
            <React.Fragment key={t.number}>
              {fullReady(book, t.number) &&
                (f => (
                  <button
                    className={`cell full ${!f ? 'new' : f.next ? 'going' : 'done'}`}
                    style={{ gridRow: i + 2, gridColumn: 1 }}
                    aria-pressed={shown.test === i && shown.skill === 'full'}
                    aria-label={`Test ${t.number} Full Test`}
                    onClick={() => setPicked({ test: i, skill: 'full', choice: 'whole' })}
                  >
                    <span className="skill">Full Test</span>
                    <span className="score">Test {t.number}</span>
                    <FullCellState book={book} sitting={f} />
                  </button>
                ))(sittingOf(t.number))}
              {SKILLS.map(([skill, name], j) => {
                const last = newest(t.number, skill);
                return (
                  ready(book, skill) && (
                    <button
                      key={skill}
                      className={`cell ${skill === 'speaking' ? 'always' : !last ? 'new' : last.status === 'in_progress' ? 'going' : 'done'}`}
                      style={{ gridRow: i + 2, gridColumn: j + 2 }}
                      aria-pressed={shown.test === i && shown.skill === skill}
                      aria-label={`Test ${t.number} ${name}`}
                      onClick={() =>
                        setPicked({ test: i, skill, choice: shown.test === i && shown.skill === skill ? shown.choice : 'whole' })
                      }
                    >
                      <span className="skill">{name}</span>
                      {skill === 'speaking' ? (
                        <>
                          <span className="state">Practice Cards</span>
                          <span className="detail">
                            {book.speakingTests[t.number] ? `${speakingCards(book.speakingTests[t.number]).length} cards` : ''}
                          </span>
                        </>
                      ) : (
                        <CellState s={last} />
                      )}
                    </button>
                  )
                );
              })}
            </React.Fragment>
          ))}
        </div>
        {shown.skill === 'full' ? (
          <FullTestSetup
            key={`${book.id}-${shown.test}-full`}
            test={shown.test + 1}
            sitting={sittingOf(shown.test + 1)}
            gap={gap}
            onGap={setGap}
            onStart={startFull}
            onOpen={id => open(`full:${id}`)}
          />
        ) : (
          <SetupPane
            key={`${book.id}-${shown.test}-${shown.skill}`}
            book={book}
            picked={shown}
            sessions={sessions}
            onChoice={c => setPicked({ ...shown, choice: c })}
            onStart={startNew}
            onOpen={open}
            onSpeak={(part, timed) => setCard({ test: shown.test + 1, part, timed })}
          />
        )}
      </section>
      <h2 className="page-heading">Recent Practice</h2>
      {recent.length === 0 ? (
        <p className="empty">No sessions yet. Pick a test above and start practising.</p>
      ) : (
        <>
          <ul className="sessions">
            {recent.map(s => {
              const r = ieltsRow(s);
              return (
                <li className="session-row" key={s.id}>
                  <div>
                    <strong>{r.title}</strong>
                    <p>
                      {kindLabel[r.kind]} · {r.detail} · {new Date(r.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusBadge score={r.score} done={r.done} />
                  <button disabled={!r.usable} onClick={() => open(s.id)}>
                    {r.done ? 'Review' : 'Resume'}
                  </button>
                </li>
              );
            })}
          </ul>
          <button className="text-button see-all" onClick={onSeeAll}>
            See All Sessions
          </button>
        </>
      )}
    </div>
  );
}
