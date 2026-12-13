import React, { useRef, useState } from 'react';
import { library, sectionName } from '../../content/library';
import type { Attempt } from '../../content/types';
import type { Action } from '../../engine/attempts';
import { hasResponse, sectionResults } from '../../engine/grading';
import type { SaveState } from '../../storage/attempts';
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
import { transferInto } from '../../components/Question';
import { Toggle } from '../../components/Toggle';
import { FocusBar } from '../../components/FocusBar';
import { SaveBadge } from '../../components/SaveBadge';
import { secondSectionFor } from '../../engine/routing';
import { Calculator } from '../exam/Calculator';
import { sectionTitle } from '../../content/titles';
import { useShortcuts } from './useShortcuts';
import { toolsFor } from '../../components/toolsFor';
import { reviewNavigation } from '../../engine/review';

const REVIEW_FILTER = [
  ['all', 'All'],
  ['missed', 'Needs Review'],
  ['marked', 'Marked'],
] as const;

export function Practice({
  attempt: a,
  dispatch,
  home,
  save,
  startSection,
}: {
  attempt: Attempt;
  dispatch: (action: Action) => void;
  home: () => void;
  save: SaveState['status'];
  startSection: (sectionId: string) => void;
}) {
  const s = library.sections[a.sectionId];
  const review = a.status === 'submitted';
  const [reviewIndex, setReviewIndex] = useState(0);
  const [filter, setFilter] = useState('all');
  const dialog = useRef<HTMLDialogElement>(null);
  const total = s.positions.length;
  const results = sectionResults(s, a, library);
  const reviewIndexes = s.positions.flatMap((p, i) =>
    filter === 'marked' ? (a.marked.includes(p.id) ? [i] : []) : filter === 'missed' && results.grades[p.id].correct ? [] : [i],
  );
  const navigation = reviewNavigation(reviewIndexes, reviewIndex);
  const index = review ? (navigation.index ?? 0) : Math.min(a.currentIndex, total - 1);
  const p = s.positions[index],
    q = library.questions[p.questionId],
    key = library.answers[p.questionId];
  const status = results.grades[p.id];
  const answered = s.positions.filter(p => hasResponse(a.responses[p.id])).length;
  const next = review ? secondSectionFor(s, results.correct, results.total, library) : undefined;
  const incomplete = Object.values(results.grades).filter(g => ['incomplete', 'invalid'].includes(g.status)).length;
  const go = (i: number) => {
    if (i < 0 || i >= total || (review && !reviewIndexes.includes(i))) return;
    if (review) setReviewIndex(i);
    else dispatch({ type: 'navigate', index: i });
  };
  const move = (step: number) => {
    const destination = review ? (step > 0 ? navigation.next : navigation.previous) : index + step;
    if (destination !== null) go(destination);
  };
  const mark = () => dispatch({ type: 'mark', positionId: p.id });
  useShortcuts({ review, go: move, mark });
  const tools = toolsFor(library, q.id, a.highlights?.[p.id], !review, (region, spans) =>
    dispatch({ type: 'highlight', positionId: p.id, region, spans }),
  );

  const items: StripItem[] = s.positions.flatMap((pos, i) => {
    const g = results.grades[pos.id],
      marked = a.marked.includes(pos.id),
      done = hasResponse(a.responses[pos.id]);
    const state = review ? g.status : done ? 'answered' : 'unanswered';
    if (review && ((filter === 'missed' && g.correct) || (filter === 'marked' && !marked))) return [];
    return [
      {
        id: pos.id,
        number: i + 1,
        marked,
        className: `${state} ${review ? 'review' : ''}`,
        label: `Question ${i + 1}${marked ? ', marked' : ''}, ${state}`,
      },
    ];
  });

  return (
    <div className="focus">
      <FocusBar
        exitText="← Exit"
        exitLabel="Back to GRE"
        onExit={home}
        title={sectionTitle(library, s)}
        sub={sectionName(s)}
        badge={review ? 'Section Complete' : 'Untimed Practice'}
        stack={review}
      >
        {review && (
          <span className="score">
            <b>
              {results.correct} / {results.total}
            </b>{' '}
            correct<span className="score-note"> · {results.percent}% raw, no scaled score</span>
          </span>
        )}
        {review && (
          <Toggle
            compact
            label="Show"
            value={filter}
            onChange={value => {
              setReviewIndex(index);
              setFilter(value);
            }}
            options={REVIEW_FILTER}
          />
        )}
        <SaveBadge status={save} />
        {!review && s.subject === 'quant' && (
          <Calculator
            key={a.id}
            onTransfer={
              q.type === 'numeric_entry'
                ? text => dispatch({ type: 'answer', positionId: p.id, response: transferInto(q, a.responses[p.id], text) })
                : undefined
            }
          />
        )}
        {!review && (
          <button className="primary" onClick={() => dialog.current?.showModal()}>
            Submit
          </button>
        )}
      </FocusBar>
      {next && (
        <div className="suggest">
          <p>
            <strong>Suggested next: {sectionName(next)}.</strong>{' '}
            <span>
              You got {results.correct} of {results.total}.
            </span>
          </p>
          <button className="primary" onClick={() => startSection(next.id)}>
            Start This Section
          </button>
        </div>
      )}
      {review && navigation.index === null ? (
        <NoMatch filter={filter} />
      ) : (
        <QuestionDesk
          label="Question"
          passages={q.passageIds.map(id => library.passages[id].content)}
          bodyKey={p.id}
          tools={tools}
          head={
            <QuestionHead
              number={index + 1}
              total={total}
              type={q.type}
              right={
                review ? (
                  <span className={`status ${status.status}`}>{status.status}</span>
                ) : (
                  <MarkButton marked={a.marked.includes(p.id)} onClick={mark} />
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
              backDisabled={review ? navigation.previous === null : index === 0}
              nextDisabled={review ? navigation.next === null : index === total - 1}
              note={
                review
                  ? 'Answers are locked after submission.'
                  : `${answered} of ${total} answered. Keys: arrows move, 1–9 choose, M marks.`
              }
            />
          }
        >
          <QuestionBody
            tools={tools}
            question={q}
            response={a.responses[p.id]}
            disabled={review}
            answer={review ? key : undefined}
            onChange={response => dispatch({ type: 'answer', positionId: p.id, response })}
          />
          {!review && ['incomplete', 'invalid'].includes(status.status) && (
            <p className="hint">{status.message || 'Check your answer format.'}</p>
          )}
          {review && <Explanation question={q} answer={key} explanation={library.explanations[p.explanationId]} />}
        </QuestionDesk>
      )}
      <dialog ref={dialog} aria-label="Submit This Section">
        <h2>Submit This Section?</h2>
        <p>
          {answered} of {total} questions have an answer.
        </p>
        <p>{incomplete} answers are incomplete or have an invalid format.</p>
        <p>After submission, your answers are locked and explanations become available.</p>
        <div className="dialog-actions">
          <button onClick={() => dialog.current?.close()}>Keep Practicing</button>
          <button
            className="primary"
            onClick={() => {
              dialog.current?.close();
              setReviewIndex(0);
              dispatch({ type: 'submit' });
            }}
          >
            Submit Section
          </button>
        </div>
      </dialog>
    </div>
  );
}
