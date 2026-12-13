import React, { useEffect, useLayoutEffect, useRef } from 'react';
import type { IeltsBook } from '../../content/ielts';
import { FocusBar } from '../../components/FocusBar';
import { Toggle } from '../../components/Toggle';
import { rangeOf, scoreTest } from '../../engine/ielts';
import { wordCount } from '../../engine/exam';
import { SECTIONS, type Gap, type SectionSkill, type Sitting } from '../../engine/ieltsSitting';
import type { SaveState } from '../../storage/attempts';
import { setUnsavedIelts } from '../../storage/activity';
import { saveFailureText } from '../../storage/saveFailure';

/**
 * The IELTS Full Test (Listening, Reading and Writing back to back): what its grid cell says, its setup, the screen between two sections and its
 * results. The sections themselves are the ordinary whole-test screens; where a Full Test stands is `engine/ieltsSitting.ts`.
 */
const NAME: Record<SectionSkill, string> = { listening: 'Listening', reading: 'Reading', writing: 'Writing' };
const STEP: Record<SectionSkill, string> = {
  listening: 'about 30 min, then 2 min to check',
  reading: '60 min · 3 passages',
  writing: '60 min · Task 1 and Task 2',
};
const RANGE_NAME = ['lowest', 'middle', 'top'];

/** The raw score of a Full Test's Listening or Reading, with the book's range it reached (-1 when the book prints none). */
function scored(book: IeltsBook, sitting: Sitting, skill: 'listening' | 'reading') {
  const s = sitting.sections[skill],
    test = skill === 'listening' ? book.listeningTests[sitting.test] : book.readingTests[sitting.test];
  if (!s || !test) return null;
  const { correct, total } = scoreTest(test, 0, s.responses);
  return { id: s.id, correct, total, range: rangeOf(test.guidance, correct), ranges: test.guidance };
}

/**
 * Between two sections and at the results, the last section's answers may still be unsaved (a storage failure, or the clock ending Writing). So both screens show
 * the failure with Retry Save, hold the browser's Back button and Exit behind a "Leave This Full Test?" question until the answers are saved, and never
 * look final over text that is not saved.
 */
type Saving = { save: SaveState; onRetry: () => void; onExit: () => void };
function useSavedGuard({ save, onExit }: Pick<Saving, 'save' | 'onExit'>) {
  const dialog = useRef<HTMLDialogElement>(null),
    unsaved = save.status !== 'saved';
  useLayoutEffect(() => {
    setUnsavedIelts(unsaved);
    return () => setUnsavedIelts(false);
  }, [unsaved]); // with the screen, as in IeltsReading
  useEffect(() => {
    const blocked = () => dialog.current?.showModal();
    window.addEventListener('gre-leave-blocked', blocked);
    return () => window.removeEventListener('gre-leave-blocked', blocked);
  }, []);
  const exit = () => (unsaved ? dialog.current?.showModal() : onExit());
  const leave = (
    <dialog ref={dialog} aria-label="Leave This Full Test">
      <h2>Leave This Full Test?</h2>
      <p>Your latest answers are not saved yet, so leaving now could lose them.</p>
      <div className="dialog-actions">
        <button onClick={() => dialog.current?.close()}>Keep Waiting</button>
        <button
          className="primary"
          onClick={() => {
            dialog.current?.close();
            setUnsavedIelts(false);
            onExit();
          }}
        >
          Leave Anyway
        </button>
      </div>
    </dialog>
  );
  return { exit, leave };
}
function SaveFailed({ save, onRetry }: Pick<Saving, 'save' | 'onRetry'>) {
  if (save.status !== 'error') return null;
  return (
    <div className="error" role="alert">
      <strong>Your latest IELTS answers have not been saved.</strong>
      <p>{saveFailureText(save.message)}</p>
      <button onClick={onRetry}>Retry Save</button>
    </div>
  );
}

/** What a test's Full Test cell says: Not Started, In Progress and the section it is at, or the last one's two scores. */
export function FullCellState({ book, sitting }: { book: IeltsBook; sitting?: Sitting }) {
  const state = !sitting
    ? 'Not Started'
    : sitting.next
      ? `In Progress: ${NAME[sitting.next]}`
      : `Last: L ${scored(book, sitting, 'listening')?.correct ?? '—'} · R ${scored(book, sitting, 'reading')?.correct ?? '—'}`;
  return <span className="detail">{state}</span>;
}

/** A test's Full Test setup: the three sections in order, the choice between sections, and Start Full Test (or Continue, or the last results). */
export function FullTestSetup({
  test,
  sitting,
  gap,
  onGap,
  onStart,
  onOpen,
}: {
  test: number;
  sitting?: Sitting;
  gap: Gap;
  onGap: (g: Gap) => void;
  onStart: () => void;
  onOpen: (sittingId: string) => void;
}) {
  const going = sitting?.next ? sitting : undefined,
    done = sitting && !sitting.next ? sitting : undefined;
  return (
    <div className="setup-pane" role="group" aria-label={`Test ${test} Full Test`}>
      <ol className="full-steps">
        {SECTIONS.map(k => (
          <li key={k}>
            <b>{NAME[k]}</b>
            {STEP[k]}
          </li>
        ))}
      </ol>
      <p className="choice-note">
        <b>As on the test day:</b> the three sections one after another. Speaking is taken on its own, as in the real test.
      </p>
      <div className="mode-row">
        <Toggle
          label="Between Sections"
          value={gap}
          onChange={onGap}
          options={[
            ['ready', 'Start Each When Ready'],
            ['straight', 'Go Straight On'],
          ]}
        />
      </div>
      <div className={`start-bar ${going || done ? 'two-up' : ''}`}>
        <div>
          <strong>Full Test</strong>
          <p>{going ? `In progress: ${NAME[going.next!]}` : 'About 2 h 42 min · 80 questions and 2 essays'}</p>
        </div>
        <div className="start-actions">
          {going ? (
            <>
              <button onClick={onStart}>Start Over</button>
              <button className="primary" onClick={() => onOpen(going.id)}>
                Continue
              </button>
            </>
          ) : (
            <>
              {done && <button onClick={() => onOpen(done.id)}>See Last Results</button>}
              <button className="primary" onClick={onStart}>
                Start Full Test
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Between two sections: what is done, what comes next and its clock, and the button that begins it. Scores wait for the end, as on the test. */
export function BetweenSections({
  book,
  sitting,
  onBegin,
  ...saving
}: { book: IeltsBook; sitting: Sitting; onBegin: () => void } & Saving) {
  const next = sitting.next!,
    at = SECTIONS.indexOf(next),
    last = SECTIONS[at - 1],
    { exit, leave } = useSavedGuard(saving);
  return (
    <div className="focus ielts-full">
      <FocusBar
        exitText="← Exit"
        exitLabel="Back to IELTS"
        onExit={exit}
        title={`${book.label}, Test ${sitting.test}`}
        sub="Full Test"
        badge={`Section ${at} of 3 done`}
      />
      <SaveFailed {...saving} />
      <div className="between">
        <ol className="track" aria-label="Full Test sections">
          {SECTIONS.map((k, i) => (
            <li key={k} className={i < at ? 'done' : i === at ? 'next' : ''} aria-current={i === at ? 'step' : undefined}>
              <i aria-hidden="true">{i < at ? '✓' : i + 1}</i>
              <div>
                <b>{NAME[k]}</b>
                <span>{i < at ? 'Done' : `${i === at ? 'Up next' : 'Then'}: ${STEP[k]}`}</span>
              </div>
            </li>
          ))}
        </ol>
        <h2>{NAME[last]} is done</h2>
        <p>
          <span className="next-info">
            Next:{' '}
            {next === 'reading' ? 'Reading, three passages on one 60-minute clock' : 'Writing, Task 1 and Task 2 on one 60-minute clock'}
            .{' '}
          </span>
          The clock starts when you press Start {NAME[next]}. Your scores appear at the end.
        </p>
        <button className="primary" onClick={onBegin}>
          Start {NAME[next]}
        </button>
      </div>
      {leave}
    </div>
  );
}

/** The end of a Full Test: Listening and Reading out of 40 with the book's range, Writing's word counts (no score), each with its review. */
export function FullResults({
  book,
  sitting,
  onOpen,
  ...saving
}: { book: IeltsBook; sitting: Sitting; onOpen: (sessionId: string) => void } & Saving) {
  const essays = sitting.sections.writing?.essays ?? {},
    { exit, leave } = useSavedGuard(saving);
  return (
    <div className="focus ielts-full">
      <FocusBar
        exitText="← Exit"
        exitLabel="Back to IELTS"
        onExit={exit}
        title={`${book.label}, Test ${sitting.test}`}
        sub="Full Test"
        badge={saving.save.status === 'saved' ? 'Finished' : 'Not Saved Yet'}
      />
      <SaveFailed {...saving} />
      <section className="insight-card full-results" aria-labelledby="full-results">
        <h2 id="full-results">Full Test Results</h2>
        <table>
          <tbody>
            {(['listening', 'reading'] as const).map(k => {
              const r = scored(book, sitting, k);
              return (
                r && (
                  <tr key={k}>
                    <th scope="row">{NAME[k]}</th>
                    <td className="num">
                      {r.correct} <small>/ {r.total}</small>
                    </td>
                    <td className="why">
                      {r.range >= 0 && r.ranges
                        ? `The book’s ${RANGE_NAME[r.range]} range for this test (${r.ranges[r.range][0]}–${r.ranges[r.range][1]})`
                        : 'Raw score'}
                    </td>
                    <td>
                      <button onClick={() => onOpen(r.id)}>Review</button>
                    </td>
                  </tr>
                )
              );
            })}
            {sitting.sections.writing && (
              <tr>
                <th scope="row">Writing</th>
                <td className="words">
                  {['1', '2'].map(t => (
                    <div key={t}>
                      Task {t} · {wordCount(essays[t] ?? '')} words
                    </div>
                  ))}
                </td>
                <td className="why">No score: compare with the book’s samples</td>
                <td>
                  <button onClick={() => onOpen(sitting.sections.writing!.id)}>See the Samples</button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="hint">Raw scores only. The book gives no band score, and neither does Prep Room.</p>
      </section>
      {leave}
    </div>
  );
}
