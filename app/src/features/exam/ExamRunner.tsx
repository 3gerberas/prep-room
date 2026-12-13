import React, { useEffect, useRef, useState } from 'react';
import { library, stageSectionName } from '../../content/library';
import { Rich, transferInto } from '../../components/Question';
import {
  Explanation,
  MarkButton,
  NoMatch,
  QuestionBody,
  QuestionDesk,
  QuestionHead,
  Strip,
  type StripItem,
} from '../../components/QuestionDesk';
import { Toggle } from '../../components/Toggle';
import { FocusBar } from '../../components/FocusBar';
import { grade, hasResponse } from '../../engine/grading';
import { ROUTING_NOTE } from '../../engine/routing';
import {
  elapsedSeconds,
  examResults,
  formatTime,
  isWritingStage,
  promptOfStage,
  remainingSeconds,
  wordCount,
  type Exam,
  type ExamAction,
} from '../../engine/exam';
import { bookScaledScores, standardConditions } from '../../engine/bookScore';
import { Calculator } from './Calculator';
import { toolsFor } from '../../components/toolsFor';
import { reviewNavigation } from '../../engine/review';
import { EssaySamples } from '../../components/EssaySamples';
import { TimerClock } from '../../components/TimerClock';

/** The prompt an essay stage answers: its own in a fixed test. */
const promptOf = (stageId: string) => library.writingPrompts[promptOfStage(stageId) ?? ''];
/** The name of a stage: GregMat's one essay is "Analytical Writing"; a fixed test names each essay and numbers its sections ("Verbal 1"). */
export function stageName(id: string, hideRoute = false): string {
  if (id === 'writing') return 'Analytical Writing';
  if (isWritingStage(id)) return promptOf(id)?.task === 'argument' ? 'Argument Essay' : 'Issue Essay';
  return stageSectionName(library.sections[id], hideRoute);
}
/** The prompt a writing stage shows: its own in a fixed test, or the test's single essay prompt in GregMat's. */
function promptFor(exam: Exam, stageId: string) {
  const prompt = promptOf(stageId);
  return { task: prompt?.task ?? 'issue', content: prompt?.content ?? library.tests[exam.testId].writing! };
}
const REVIEW_FILTER = [
  ['all', 'All'],
  ['missed', 'Needs Review'],
  ['marked', 'Marked'],
] as const;
const sum = (rows: { correct: number; total: number }[], key: 'correct' | 'total') => rows.reduce((n, r) => n + r[key], 0);

interface Props {
  exam: Exam;
  now: number;
  dispatch: (action: ExamAction) => void;
  home: () => void;
  blocked: boolean;
  status: React.ReactNode;
  onFocus: (on: boolean) => void;
}

/** What the book's scaled scores are and are not. */
function ScaledNote({ standard }: { standard: boolean }) {
  return (
    <section className="routing-note">
      <h2>About These Scaled Scores</h2>
      <ul>
        <li>
          They come from the score conversion table that the book prints for this one practice test (raw number correct to a 130 to 170
          score). A partly right answer counts as wrong, as the book says.
        </li>
        <li>
          They are not an official GRE score, and they predict nothing about the real test. The book gets its percentile ranks from the ETS
          website, so none is shown here.
        </li>
        <li>
          {standard
            ? 'You took the test on the clock at standard time, the conditions the book assumes.'
            : 'You did not take the test on the clock at standard time, so these numbers are not what the book\u2019s conditions describe.'}
        </li>
        <li>The app does not score the essays. Open an essay stage below to compare yours with the book&rsquo;s sample essays.</li>
      </ul>
    </section>
  );
}

function Results({ exam }: { exam: Exam }) {
  const results = examResults(exam, library),
    correct = sum(results, 'correct'),
    total = sum(results, 'total'),
    book = bookScaledScores(exam, library);
  return (
    <>
      <div className="result-banner">
        <div>
          <h2>{exam.kind === 'full_test' ? 'Test Complete' : 'Timed Section Complete'}</h2>
          <p>{book ? 'Raw accuracy, with the book\u2019s scaled scores below' : 'Raw accuracy, no scaled score'}</p>
        </div>
        <div className="result-figure">
          <b>
            {correct} / {total}
          </b>
          <span>{Math.round((correct / total) * 100)}% correct</span>
        </div>
      </div>
      <div className="score-cards">
        {(['quant', 'verbal'] as const).map(subject => {
          const rows = results.filter(r => r.section.subject === subject);
          return (
            rows.length > 0 && (
              <div key={subject}>
                <strong>{subject === 'quant' ? 'Quantitative' : 'Verbal'}</strong>
                <p>
                  {sum(rows, 'correct')} / {sum(rows, 'total')} correct
                </p>
                {book && (
                  <p className="scaled">
                    {book[subject].scaled}
                    <small> scaled, from the book&rsquo;s table</small>
                  </p>
                )}
                <small>{formatTime(rows.reduce((n, r) => n + elapsedSeconds(r.stage), 0))} used</small>
              </div>
            )
          );
        })}
        <div>
          <strong>Total Active Time</strong>
          <p>{formatTime(exam.stages.reduce((n, s) => n + elapsedSeconds(s), 0))}</p>
          <small>Between-section waits excluded</small>
        </div>
      </div>
      {book && <ScaledNote standard={standardConditions(exam)} />}
      {exam.adaptive && (
        <section className="routing-note">
          <h2>How Your Second Sections Were Chosen</h2>
          <ul>
            {(['quant', 'verbal'] as const).flatMap(subject => {
              const r = exam.adaptive![subject];
              return r
                ? [
                    <li key={subject}>
                      <strong>{subject === 'quant' ? 'Quantitative' : 'Verbal'}:</strong> {r.correct} of {r.total} correct in the first
                      section led to the {r.route} second section.
                    </li>,
                  ]
                : [];
            })}
          </ul>
          <p className="hint">{ROUTING_NOTE}</p>
        </section>
      )}
    </>
  );
}

function StageFlow({
  exam,
  current,
  hide,
  scores,
  onPick,
}: {
  exam: Exam;
  current: string;
  hide: boolean;
  scores?: Record<string, string>;
  onPick?: (i: number) => void;
}) {
  return (
    <ol className="stage-flow" aria-label="Test stages">
      {exam.stages.map((s, i) => (
        <li key={s.id} aria-current={current === s.id ? 'step' : undefined}>
          <button disabled={!onPick} onClick={() => onPick?.(i)}>
            <span>{i + 1}</span>
            {stageName(s.id, hide)}
            <small>
              {scores?.[s.id] ??
                (s.status === 'expired'
                  ? 'Time expired'
                  : s.status === 'submitted'
                    ? 'Finished'
                    : s.status === 'active'
                      ? 'In Progress'
                      : 'Not Started')}
            </small>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** The book's scored sample essays for a prompt, with the readers' comments, to compare with your own once the test is finished. */
export function ExamRunner({ exam, now, dispatch, home, blocked, status, onFocus }: Props) {
  const complete = exam.status === 'completed';
  const [reviewStage, setReviewStage] = useState(exam.kind === 'full_test' ? 0 : exam.currentStage);
  const [reviewQuestion, setReviewQuestion] = useState(0),
    [filter, setFilter] = useState('all');
  const stage = exam.stages[complete ? reviewStage : exam.currentStage];
  const dialog = useRef<HTMLDialogElement>(null);
  const writing = isWritingStage(stage.id),
    section = writing ? undefined : library.sections[stage.id];
  const reviewIndexes =
    section?.positions.flatMap((p, i) =>
      !complete ||
      filter === 'all' ||
      (filter === 'marked'
        ? stage.attempt!.marked.includes(p.id)
        : !grade(library.questions[p.questionId], library.answers[p.questionId], stage.attempt!.responses[p.id]).correct)
        ? [i]
        : [],
    ) ?? [];
  const navigation = reviewNavigation(reviewIndexes, reviewQuestion);
  const index = complete ? (navigation.index ?? 0) : stage.attempt?.currentIndex || 0;
  const position = section?.positions[index],
    question = position && library.questions[position.questionId];
  const response = position && stage.attempt!.responses[position.id];
  const left = remainingSeconds(stage, now),
    locked = complete || stage.status !== 'active' || (!exam.untimed && left === 0);
  const answered = section?.positions.filter(p => hasResponse(stage.attempt!.responses[p.id])).length || 0;
  const validation = question && grade(question, library.answers[question.id], response || undefined);
  const focusing = !complete && stage.status !== 'pending';
  // The whole test, including the screens between its stages, hides the menu: it comes back only when the test is complete.
  useEffect(() => {
    onFocus(!complete);
    return () => onFocus(false);
  }, [complete]);
  const action = (a: Omit<ExamAction, 'stageId'>) => dispatch({ ...a, stageId: stage.id } as ExamAction);
  const go = (i: number) => {
    if (!section || i < 0 || i >= section.positions.length || (complete && !reviewIndexes.includes(i))) return;
    if (complete) setReviewQuestion(i);
    else dispatch({ type: 'navigate', index: i, stageId: stage.id });
  };
  const move = (step: number) => {
    const destination = complete ? (step > 0 ? navigation.next : navigation.previous) : index + step;
    if (destination !== null) go(destination);
  };
  const title = library.tests[exam.testId].title,
    previous = exam.stages[exam.currentStage - 1],
    previousWasEssay = !!previous && !!exam.fixed && isWritingStage(previous.id);
  const hide = !!exam.adaptive && !complete;
  const scores = complete
    ? Object.fromEntries(
        examResults(exam, library).map(r => [
          r.stage.id,
          `${r.correct} / ${r.total} correct${r.stage.status === 'expired' ? ', time expired' : ''}`,
        ]),
      )
    : undefined;

  const items: StripItem[] = section
    ? section.positions.flatMap((p, i) => {
        const g = complete
          ? grade(library.questions[p.questionId], library.answers[p.questionId], stage.attempt!.responses[p.id])
          : undefined;
        const marked = stage.attempt!.marked.includes(p.id),
          state = g ? g.status : hasResponse(stage.attempt!.responses[p.id]) ? 'answered' : 'unanswered';
        if (complete && ((filter === 'marked' && !marked) || (filter === 'missed' && g!.correct))) return [];
        return [
          {
            id: p.id,
            number: i + 1,
            marked,
            disabled: !complete && locked,
            className: `${state} ${complete ? 'review' : ''}`,
            label: `Question ${i + 1}${marked ? ', marked' : ''}, ${state}`,
          },
        ];
      })
    : [];

  const essayPrompt = writing ? promptFor(exam, stage.id) : undefined;
  const essay = (
    <div className="desk">
      <div className="desk-main split">
        <aside className="desk-passage" aria-label="Writing prompt" tabIndex={0}>
          <h2>{essayPrompt?.task === 'argument' ? 'Analyze an Argument' : 'Analyze an Issue'}</h2>
          {essayPrompt && <Rich content={essayPrompt.content} />}
        </aside>
        <div className="desk-question essay">
          <div className="desk-head">
            <label htmlFor="essay" className="desk-count">
              Your Essay
            </label>
            <span className="muted">{wordCount(stage.essay || '')} words</span>
          </div>
          <textarea
            id="essay"
            aria-label="Your Essay"
            value={stage.essay || ''}
            readOnly={locked}
            spellCheck={false}
            onChange={e => dispatch({ type: 'essay', text: e.target.value, stageId: stage.id })}
            placeholder="Develop your position and support it with reasons and examples…"
          />
          {complete && <p className="hint">{`Saved draft · ${formatTime(elapsedSeconds(stage))} used`}</p>}
          {complete && <EssaySamples key={stage.id} promptId={promptOfStage(stage.id)} />}
        </div>
      </div>
    </div>
  );

  const tools =
    exam.tools && question && position
      ? toolsFor(library, question.id, stage.attempt!.highlights?.[position.id], !locked, (region, spans) =>
          dispatch({ type: 'highlight', positionId: position.id, region, spans, stageId: stage.id }),
        )
      : undefined;
  const questions =
    section && complete && navigation.index === null ? (
      <NoMatch filter={filter} />
    ) : (
      section &&
      question &&
      position && (
        <QuestionDesk
          tools={tools}
          label="Timed question"
          passages={question.passageIds.map(id => library.passages[id].content)}
          bodyKey={position.id}
          head={
            <QuestionHead
              number={index + 1}
              total={section.positions.length}
              type={question.type}
              right={
                complete ? (
                  <span className={`status ${validation!.status}`}>{validation!.status}</span>
                ) : (
                  <MarkButton
                    disabled={locked}
                    marked={stage.attempt!.marked.includes(position.id)}
                    onClick={() => dispatch({ type: 'mark', positionId: position.id, stageId: stage.id })}
                  />
                )
              }
            />
          }
          strip={
            <Strip
              items={items}
              current={index}
              onGo={go}
              onBack={() => move(-1)}
              onNext={() => move(1)}
              backDisabled={complete ? navigation.previous === null : index === 0 || locked}
              nextDisabled={complete ? navigation.next === null : index === section.positions.length - 1 || locked}
              note={
                complete
                  ? `${formatTime(elapsedSeconds(stage))} used · ${stage.status === 'expired' ? 'Time expired' : 'Submitted'}`
                  : `${answered} of ${section.positions.length} have a response`
              }
            />
          }
        >
          <QuestionBody
            tools={tools}
            question={question}
            response={response || undefined}
            disabled={locked}
            answer={complete ? library.answers[question.id] : undefined}
            onChange={r => dispatch({ type: 'answer', positionId: position.id, response: r, stageId: stage.id })}
          />
          {!complete && ['invalid', 'incomplete'].includes(validation!.status) && <p className="hint">{validation!.message}</p>}
          {complete && (
            <Explanation
              question={question}
              answer={library.answers[question.id]}
              explanation={library.explanations[position.explanationId]}
            />
          )}
        </QuestionDesk>
      )
    );

  const finishDialog = (
    <dialog ref={dialog} aria-label={`Finish ${writing ? 'Writing' : 'This Section'}`}>
      <h2>Finish {writing ? 'Writing' : 'This Section'}?</h2>
      {section ? (
        <>
          <p>
            {answered} of {section.positions.length} questions have a response; {section.positions.length - answered} unanswered.
          </p>
          <p>
            {
              section.positions.filter(p =>
                ['invalid', 'incomplete'].includes(
                  grade(library.questions[p.questionId], library.answers[p.questionId], stage.attempt!.responses[p.id]).status,
                ),
              ).length
            }{' '}
            answers are incomplete or invalid.
          </p>
          <div className="finish-grid">
            {section.positions.map((p, i) => (
              <button
                key={p.id}
                onClick={() => {
                  dialog.current?.close();
                  go(i);
                }}
              >
                Question {i + 1} · {hasResponse(stage.attempt!.responses[p.id]) ? 'Response saved' : 'Unanswered'}
                {stage.attempt!.marked.includes(p.id) ? ' · Marked' : ''}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p>Your essay has {wordCount(stage.essay || '')} words.</p>
      )}
      <p>
        This stage will lock.{' '}
        {exam.kind === 'full_test'
          ? 'Solutions remain hidden until you finish the full test.'
          : 'Your results and explanations will appear.'}{' '}
        {!exam.untimed && ' The clock continues while this dialog is open.'}
      </p>
      <div className="dialog-actions">
        <button onClick={() => dialog.current?.close()}>Keep Working</button>
        <button
          className="primary"
          disabled={blocked}
          onClick={() => {
            dialog.current?.close();
            action({ type: 'finish' });
          }}
        >
          Confirm Finish
        </button>
      </div>
    </dialog>
  );

  if (focusing)
    return (
      <div className="focus">
        <FocusBar
          exitText="← GRE"
          onExit={home}
          title={title}
          sub={stageName(stage.id, hide)}
          badge={`${exam.kind === 'full_test' ? (exam.untimed ? 'Untimed Full Test' : 'Full Test') : 'Timed Section'} · ${exam.currentStage + 1} of ${exam.stages.length}`}
        >
          {stage.status === 'active' && !exam.untimed && <TimerClock left={left} text={formatTime(left)} />}
          {status}
          {section?.subject === 'quant' && (
            <Calculator
              key={stage.id}
              onTransfer={
                question?.type === 'numeric_entry' && position && !locked
                  ? text =>
                      dispatch({
                        type: 'answer',
                        positionId: position.id,
                        response: transferInto(question, response || undefined, text),
                        stageId: stage.id,
                      })
                  : undefined
              }
            />
          )}
          <button className="primary" disabled={locked || blocked} onClick={() => dialog.current?.showModal()}>
            Submit
          </button>
        </FocusBar>
        {section ? questions : essay}
        {finishDialog}
      </div>
    );

  if (!complete)
    return (
      <div className="focus">
        <FocusBar
          exitText="← GRE"
          onExit={home}
          title={title}
          badge={`${exam.kind === 'full_test' ? (exam.untimed ? 'Untimed Full Test' : 'Full Test') : 'Timed Section'} · ${exam.currentStage + 1} of ${exam.stages.length}`}
        >
          {status}
        </FocusBar>
        <div className="between-page">
          <StageFlow exam={exam} current={stage.id} hide={hide} scores={scores} onPick={undefined} />
          <section className="between-stage">
            <h2>
              {previous.status === 'expired'
                ? `Time expired. This ${previousWasEssay ? 'essay' : 'section'} is now locked.`
                : `${previousWasEssay ? 'Essay' : 'Section'} finished. It is now locked.`}
            </h2>
            <p>
              {previousWasEssay ? `Your essay is ${blocked ? '' : 'saved and '}locked.` : 'The previous section is locked.'} Answers and
              explanations stay hidden until the full test is complete.
            </p>
            <h3>Next: {stageName(stage.id, hide)}</h3>
            <p>
              {exam.untimed
                ? 'There is no clock for this test.'
                : `${stage.durationSeconds! / 60} minutes. The next clock has not started.`}
            </p>
            <button disabled={blocked} className="primary" onClick={() => action({ type: 'start' })}>
              {writing ? 'Start Next Essay' : 'Start Next Section'}
            </button>
            {blocked && <small>Waiting for the previous section to save.</small>}
          </section>
        </div>
      </div>
    );

  return (
    <div className="page">
      <div className="page-top">
        <button className="text-button" onClick={home}>
          ← GRE
        </button>
        {status}
      </div>
      <h1>{title}</h1>
      <Results exam={exam} />
      <StageFlow
        exam={exam}
        current={stage.id}
        hide={hide}
        scores={scores}
        onPick={i => {
          setReviewStage(i);
          setReviewQuestion(0);
          setFilter('all');
        }}
      />
      <>
        <p className="hint">
          Choose a stage above to review.
          {exam.kind === 'full_test' &&
            (exam.fixed
              ? ' Your essays are saved for you to compare with the book\u2019s samples; the app gives no writing score.'
              : ' Essay saved for your review; no automatic writing score.')}
        </p>
        {section && (
          <Toggle
            compact
            label="Show"
            value={filter}
            onChange={value => {
              setReviewQuestion(index);
              setFilter(value);
            }}
            options={REVIEW_FILTER}
          />
        )}
        <div className="inline-desk">{section ? questions : essay}</div>
      </>
    </div>
  );
}
