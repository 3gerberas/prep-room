import React, { useEffect, useState } from 'react';
import { library, sectionName } from '../../content/library';
import type { Attempt, Section, WritingPrompt } from '../../content/types';
import { Toggle } from '../../components/Toggle';
import { describeTest, sectionSeconds, type Difficulty } from '../../engine/exam';
import {
  bookTimes,
  DIFFICULTY,
  ETS_TIMING_SOURCE,
  fullConfig,
  isDifficulty,
  PRESETS as FULL_PRESETS,
  secondNote,
  sectionConfig,
  type ExamConfig,
  type FullChoice,
} from '../exam/ExamSetup';
import { ROUTING_NOTE } from '../../engine/routing';
import { useRemembered } from '../../storage/remembered';
import { RouteBoard, sectionAttempts } from '../dashboard/RouteBoard';
import { WritingBoardPane } from '../writing/WritingPanel';
import type { Order } from './CollectionPractice';
import { testSets } from '../../content/testSets';
import { choiceOfTest } from '../../content/sources';
import { testState } from '../../engine/sessions';
import type { Exam } from '../../engine/exam';

const PRESETS = [
  [1, 'Standard'],
  [1.5, '1.5×'],
  [2, '2×'],
] as const;
const writingKey = (p: WritingPrompt) => `writing:${p.task}`;
const essayName = (p: WritingPrompt) => (p.task === 'issue' ? 'Issue Essay' : 'Argument Essay');
const nameOf = (s: Section) => (s.kind === 'practice_set' ? s.label.replace(/^Practice /, '') : sectionName(s));

interface Props {
  /** The tests to choose between: every test of the Tests kind (GregMat's three, each book's own test). `sourceId` is the source chosen on the page; `onTest` tells the page when a test of another source is chosen. */
  tests: string[];
  sourceId: string;
  onTest: (testId: string) => void;
  openEssay: (id: string) => void;
  attempts: Attempt[];
  open: (id: string) => void;
  start: (id: string) => void;
  blocked: boolean;
  ask: (config: ExamConfig, whole: boolean) => void;
  exams: Exam[];
  order: Order;
  onOrder: (order: Order) => void;
  startShuffled: (id: string) => void;
}

/**
 * The tests' sections as a board: choose a test and one of its sections, say how to run it (untimed or on a clock), then Start in the bar. One board for
 * every test, GregMat's and the books'. Practice: Full Test runs the whole test instead (timed or not, with GregMat's second sections adaptive or chosen,
 * and Practice Tools). A timed section or a full test is confirmed (`ask`, the GRE page's dialog), then the runner starts it at once; saved ones are in My Sessions.
 */
export function OriginalSections({
  tests,
  sourceId,
  onTest,
  openEssay,
  attempts,
  open,
  start,
  blocked,
  ask,
  exams,
  order,
  onOrder,
  startShuffled,
}: Props) {
  const [mode, setMode] = useState<'untimed' | 'timed'>('untimed'),
    [multiplier, setMultiplier] = useState<number>(1);
  const [run, setRun] = useRemembered<'section' | 'full'>('board-mode', 'full', v => v === 'section' || v === 'full'),
    full = run === 'full';
  const [timing, setTiming] = useRemembered<'timed' | 'untimed'>('exam-timing', 'timed', v => v === 'timed' || v === 'untimed');
  const [second, setSecond] = useRemembered<'adaptive' | 'manual'>('exam-second', 'adaptive', v => v === 'adaptive' || v === 'manual');
  const [quant, setQuant] = useRemembered<Difficulty>('exam-quant', 'medium', isDifficulty),
    [verbal, setVerbal] = useRemembered<Difficulty>('exam-verbal', 'medium', isDifficulty);
  const [preset, setPreset] = useRemembered<string>('exam-preset', '1', v => FULL_PRESETS.some(([id]) => id === v));
  const [tools, setTools] = useRemembered<'on' | 'off'>('exam-tools', 'off', v => v === 'on' || v === 'off');
  const firstOf = (source: string) => tests.find(t => library.tests[t].sourceId === source) ?? tests[0];
  const [testId, setTestId] = useState(() => firstOf(sourceId)),
    [key, setKey] = useState('');
  useEffect(() => {
    if (library.tests[testId].sourceId !== sourceId) setTestId(firstOf(sourceId));
  }, [sourceId]); // a source chosen elsewhere (the phone's source list) opens its first test
  const choose = (id: string) => {
    setTestId(id);
    onTest(id);
  };
  const test = library.tests[testId],
    fixed = test.format === 'fixed',
    sections = test.sectionIds.map(id => library.sections[id]);
  const prompts = Object.values(library.writingPrompts).filter(p => p.sourceId === test.sourceId && (!p.testId || p.testId === testId));
  const prompt = prompts.find(p => writingKey(p) === key),
    writing = !!prompt;
  const section = sections.find(s => s.key === key) ?? sections.find(s => s.subject === 'quant' && s.stage === 1) ?? sections[0];
  const rows = sectionAttempts(section.id, attempts),
    begin = () => (order === 'shuffled' ? startShuffled(section.id) : start(section.id));
  const unfinished = rows.find(a => a.status === 'in_progress'),
    finished = rows.find(a => a.status === 'submitted');
  return (
    <section className="original" aria-label="Practice test sections">
      {tests.length > 1 && (
        <div className="test-sets" role="group" aria-label="Practice test">
          {testSets(tests.map(id => library.tests[id])).map((set, _, sets) => (
            <div className="test-set" key={set.name}>
              {sets.length > 1 && <span className="test-set-name">{set.name}</span>}
              {/* Each test is a cell like the IELTS grid's (the user, 2026-12-05): its name, then where it stands, the left edge coloured by it. */}
              <div className="test-cells">
                {set.tests.map(({ test, name }) => {
                  const state = testState(test.id, { attempts, exams }, library),
                    id = `test-state-${test.id.replace(/\W/g, '-')}`;
                  return (
                    <button
                      key={test.id}
                      className={`cell test-cell ${state.kind}`}
                      aria-label={test.title}
                      aria-describedby={id}
                      data-choice={choiceOfTest(library, test.id)}
                      aria-pressed={test.id === testId}
                      onClick={() => choose(test.id)}
                    >
                      <span className="score">{name}</span>
                      <span className="state" id={id}>
                        {state.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="full-test-link practice-row">
        <span className="setup-name" aria-hidden="true">
          Practice
        </span>
        <Toggle
          label="Practice"
          hideLabel
          value={run}
          onChange={setRun}
          options={[
            ['full', 'Full Test'],
            ['section', 'One Section'],
          ]}
        />
      </div>
      {!full && (
        <RouteBoard
          testId={testId}
          selectedKey={writing ? key : section.key}
          attempts={attempts}
          onSelect={k => {
            setKey(k);
            setRun('section');
          }}
          writing={prompts.map(p => ({
            key: writingKey(p),
            label: essayName(p),
            text: 'Essay prompt',
            selected: prompt === p,
            onSelect: () => {
              setKey(writingKey(p));
              setRun('section');
            },
          }))}
        />
      )}
      {full ? (
        <FullTestPane
          testId={testId}
          fixed={fixed}
          shape={describeTest(test, library)}
          choice={{ timing, second, quant, verbal, preset, tools }}
          set={{ setTiming, setSecond, setQuant, setVerbal, setPreset, setTools }}
          blocked={blocked}
          begin={c => ask(fullConfig(testId, c), true)}
        />
      ) : writing ? (
        <WritingBoardPane prompt={prompt!} blocked={blocked} openEssay={openEssay} />
      ) : (
        <>
          <div className="mode-row">
            <Toggle
              label="How"
              value={mode}
              onChange={setMode}
              options={[
                ['untimed', 'Untimed'],
                ['timed', 'Timed'],
              ]}
            />
            {mode === 'timed' && <Toggle label="Time" value={multiplier} onChange={setMultiplier} options={PRESETS} />}
            {mode === 'timed' && (
              <Toggle
                label="Practice Tools"
                value={tools}
                onChange={setTools}
                options={[
                  ['off', 'Off'],
                  ['on', 'On'],
                ]}
              />
            )}
            {mode === 'untimed' && (
              <Toggle
                label="Question Order"
                value={order}
                onChange={onOrder}
                options={[
                  ['book', fixed ? 'Book Order' : 'Source Order'],
                  ['shuffled', 'Shuffled'],
                ]}
              />
            )}
          </div>
          <div className={`start-bar${mode === 'untimed' && (finished ? 1 : 0) + (unfinished ? 2 : 1) > 1 ? ' two-up' : ''}`}>
            {' '}
            {/* two or more buttons: on a phone they get a row of their own */}
            {mode === 'untimed' ? (
              <>
                <div>
                  <strong>{nameOf(section)}</strong>
                  <p>
                    {section.positions.length} questions · untimed{finished && !unfinished ? ' · you have finished this one before' : ''}
                  </p>
                </div>
                <div className="start-actions">
                  {finished && (
                    <button disabled={blocked} onClick={() => open(finished.id)}>
                      Review Last Attempt
                    </button>
                  )}
                  {unfinished && (
                    <>
                      <button disabled={blocked} onClick={begin}>
                        Start a New Attempt{order === 'shuffled' ? ', shuffled' : ''}
                      </button>
                      <button className="primary" disabled={blocked} onClick={() => open(unfinished.id)}>
                        Resume Practice
                      </button>
                    </>
                  )}
                  {!unfinished && (
                    <button className="primary" disabled={blocked} onClick={begin}>
                      {order === 'shuffled' ? 'Start Shuffled Practice' : 'Start Practice'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div>
                  <strong>{nameOf(section)}</strong>
                  <p>
                    {section.positions.length} questions · {Number(((sectionSeconds(library, section) * multiplier) / 60).toFixed(1))}{' '}
                    minutes · the clock cannot be paused
                  </p>
                </div>
                <div className="start-actions">
                  <button
                    className="primary"
                    disabled={blocked}
                    onClick={() => ask(sectionConfig(testId, section.id, multiplier, { quant, verbal, tools }), false)}
                  >
                    Start Timed Section
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}

type Setters = {
  setTiming: (v: FullChoice['timing']) => void;
  setSecond: (v: FullChoice['second']) => void;
  setQuant: (v: Difficulty) => void;
  setVerbal: (v: Difficulty) => void;
  setPreset: (v: string) => void;
  setTools: (v: FullChoice['tools']) => void;
};

/** Practice: Full Test. The whole test's choices, the timing it follows, and Begin Full Test; a book's test has fixed sections, so no Second Sections. */
function FullTestPane({
  testId,
  fixed,
  shape,
  choice,
  set,
  blocked,
  begin,
}: {
  testId: string;
  fixed: boolean;
  shape: ReturnType<typeof describeTest>;
  choice: FullChoice;
  set: Setters;
  blocked: boolean;
  begin: (c: FullChoice) => void;
}) {
  const timed = choice.timing === 'timed';
  return (
    <>
      {/* The choices as a ledger (the user, 2026-12-07): each row's name at the left, its buttons at the right with its one line under them; the long notes sit in one disclosure. */}
      <div className="full-setup">
        <div className="setup-row">
          <span className="setup-name" aria-hidden="true">
            Timing
          </span>
          <div className="setup-body">
            <div className="setup-choices">
              <Toggle
                label="How"
                hideLabel
                value={choice.timing}
                onChange={set.setTiming}
                options={[
                  ['timed', 'Timed'],
                  ['untimed', 'Untimed'],
                ]}
              />
              {timed && <Toggle label="Time" hideLabel value={choice.preset} onChange={set.setPreset} options={FULL_PRESETS} />}
            </div>
            <p className="setup-hint" role="note">
              {!timed ? (
                'No clock. Stop and come back whenever you like: your answers, marks and essay save as you go.'
              ) : fixed ? (
                `${bookTimes(testId)}.`
              ) : (
                <>
                  Writing 30 min · Quantitative 21 / 26 min · Verbal 18 / 23 min ·{' '}
                  <a href={ETS_TIMING_SOURCE} target="_blank" rel="noreferrer">
                    ETS timing preset ↗
                  </a>
                </>
              )}
            </p>
          </div>
        </div>
        {!fixed && (
          <div className="setup-row">
            <span className="setup-name" aria-hidden="true">
              Second Sections
            </span>
            <div className="setup-body">
              <div className="setup-choices">
                <Toggle
                  label="Second Sections"
                  hideLabel
                  value={choice.second}
                  onChange={set.setSecond}
                  options={[
                    ['adaptive', 'Adaptive'],
                    ['manual', 'I Choose'],
                  ]}
                />
              </div>
              {choice.second === 'manual' && (
                <div className="setup-choices sub">
                  <Toggle label="Second Quantitative Difficulty" value={choice.quant} onChange={set.setQuant} options={DIFFICULTY} />
                  <Toggle label="Second Verbal Difficulty" value={choice.verbal} onChange={set.setVerbal} options={DIFFICULTY} />
                </div>
              )}
              <p className="setup-hint">{secondNote(choice.second)}</p>
            </div>
          </div>
        )}
        <div className="setup-row">
          <span className="setup-name" aria-hidden="true">
            Practice Tools
          </span>
          <div className="setup-body">
            <div className="setup-choices">
              <Toggle
                label="Practice Tools"
                hideLabel
                value={choice.tools}
                onChange={set.setTools}
                options={[
                  ['off', 'Off'],
                  ['on', 'On'],
                ]}
              />
            </div>
            <p className="setup-hint">On adds a keyword underline and a highlighter.</p>
          </div>
        </div>
        <details className="setup-more">
          <summary>How Scoring Works</summary>
          {!timed && <p>Each section still locks when you finish it, and answers stay hidden until the whole test is done.</p>}
          {fixed ? (
            <>
              <p>
                {timed
                  ? 'This is the book’s own timing for its practice test; the current computer test has shorter, differently sized sections. The time presets stretch every essay and section.'
                  : 'The book’s own timing is not used without a clock.'}
              </p>
              <p>
                Results show the number right per section and the book’s own scaled scores for this test. The app does not score the essays;
                the book’s sample essays appear when you finish.
              </p>
            </>
          ) : (
            <p>
              {choice.second === 'adaptive' ? ROUTING_NOTE : 'Second-section difficulty is your manual choice.'} Scaled scores are not
              estimated; results show raw counts.
            </p>
          )}
        </details>
      </div>
      <div className="start-bar">
        <div>
          <strong>Full Test</strong>
          <p>
            {timed ? `${Math.round(shape.minutes * Number(choice.preset))} min` : 'Untimed'} · {shape.essayPhrase} and {shape.questions}{' '}
            questions{fixed ? ' · the book’s order' : choice.second === 'adaptive' ? ' · adaptive' : ''}
          </p>
        </div>
        <div className="start-actions">
          <button className="primary" disabled={blocked} onClick={() => begin(choice)}>
            Begin Full Test
          </button>
        </div>
      </div>
    </>
  );
}
