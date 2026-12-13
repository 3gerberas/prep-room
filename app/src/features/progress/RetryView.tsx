import React, { useEffect, useRef, useState } from 'react';
import { library, sectionName } from '../../content/library';
import { Explanation, MarkButton, QuestionBody, QuestionDesk, QuestionHead, Strip, type StripItem } from '../../components/QuestionDesk';
import { transferInto } from '../../components/Question';
import { FocusBar } from '../../components/FocusBar';
import { Calculator } from '../exam/Calculator';
import { sectionTitle } from '../../content/titles';
import { grade, hasResponse } from '../../engine/grading';
import { positionMap, type Drill, type DrillAction } from '../../engine/progress';
import { formatTime } from '../../engine/exam';
import { drillTitle } from '../../content/drillTitle';
import { TIER_LABEL, TOPIC_LABEL } from '../../content/labels';
import { toolsFor } from '../../components/toolsFor';
import { TimerClock } from '../../components/TimerClock';

interface Props {
  drill: Drill;
  dispatch: (a: DrillAction) => void;
  home: () => void;
  status: React.ReactNode;
}

export function RetryView({ drill: d, dispatch, home, status }: Props) {
  const complete = d.status === 'submitted',
    [reviewIndex, setReviewIndex] = useState(0),
    dialog = useRef<HTMLDialogElement>(null);
  const [now, setNow] = useState(Date.now()),
    left = d.clock ? Math.max(0, Math.ceil((d.clock.deadline - now) / 1000)) : null;
  useEffect(() => {
    if (!d.clock || complete) return;
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, [complete, d.clock]);
  useEffect(() => {
    if (left === 0 && !complete) dispatch({ type: 'expire' });
  }, [left, complete]);
  const total = d.positionIds.length,
    i = complete ? reviewIndex : d.currentIndex,
    id = d.positionIds[i],
    ref = positionMap(library).get(id)!;
  const q = library.questions[ref.position.questionId],
    key = library.answers[q.id],
    response = d.responses[id],
    g = grade(q, key, response);
  const grades = d.positionIds.map(pid => {
    const pq = library.questions[positionMap(library).get(pid)!.position.questionId];
    return grade(pq, library.answers[pq.id], d.responses[pid]);
  });
  const correct = grades.filter(x => x.correct).length,
    answered = d.positionIds.filter(pid => hasResponse(d.responses[pid])).length;
  const tools = toolsFor(library, q.id, d.highlights?.[id], !complete, (region, spans) =>
    dispatch({ type: 'highlight', id, region, spans }),
  );
  const go = (index: number) => {
    if (index < 0 || index >= total) return;
    if (complete) setReviewIndex(index);
    else dispatch({ type: 'navigate', index });
  };
  const items: StripItem[] = d.positionIds.map((pid, j) => {
    const marked = d.marked.includes(pid),
      state = complete ? grades[j].status : hasResponse(d.responses[pid]) ? 'answered' : 'unanswered';
    return {
      id: pid,
      number: j + 1,
      marked,
      className: `${state} ${complete ? 'review' : ''}`,
      label: `Retry question ${j + 1}${marked ? ', marked' : ''}, ${state}`,
    };
  });
  return (
    <div className="focus">
      <FocusBar
        exitText={d.plan ? '← GRE' : '← Progress & Retries'}
        onExit={home}
        title={d.plan ? drillTitle(d, library) : 'Focused Retry'}
        sub={
          d.plan
            ? `${total} questions`
            : `${sectionTitle(library, ref.section)} · ${sectionName(ref.section)} · Original question ${ref.position.number}`
        }
        badge={complete ? (d.plan ? 'Set complete' : 'Retry complete') : d.clock ? 'Timed' : 'Untimed practice'}
        stack={complete}
      >
        {complete && (
          <span className="score">
            <b>
              {correct} / {total}
            </b>{' '}
            correct<span className="score-note"> · {Math.round((correct / total) * 100)}%</span>
          </span>
        )}
        {!complete && left !== null && <TimerClock left={left} text={formatTime(left)} />}
        {status}
        {!complete && q.subject === 'quant' && (
          <Calculator
            onTransfer={
              q.type === 'numeric_entry' ? text => dispatch({ type: 'answer', id, response: transferInto(q, response, text) }) : undefined
            }
          />
        )}
        {!complete && (
          <button className="primary" onClick={() => dialog.current?.showModal()}>
            Submit
          </button>
        )}
      </FocusBar>
      <QuestionDesk
        label="Retry question"
        passages={q.passageIds.map(pid => library.passages[pid].content)}
        bodyKey={id}
        tools={tools}
        head={
          <QuestionHead
            number={i + 1}
            total={total}
            type={q.type}
            right={
              complete ? (
                <span className={`status ${g.status}`}>{g.status}</span>
              ) : (
                <MarkButton marked={d.marked.includes(id)} onClick={() => dispatch({ type: 'mark', id })} />
              )
            }
          />
        }
        strip={
          <Strip
            items={items}
            current={i}
            onGo={go}
            onBack={() => go(i - 1)}
            onNext={() => go(i + 1)}
            backDisabled={i === 0}
            nextDisabled={i === total - 1}
            note={complete ? 'Submitted answers are locked.' : `${answered} of ${total} answered`}
          />
        }
      >
        <QuestionBody
          tools={tools}
          question={q}
          response={response}
          disabled={complete}
          answer={complete ? key : undefined}
          onChange={r => dispatch({ type: 'answer', id, response: r })}
        />
        {complete && d.clock && d.submittedAt === new Date(d.clock.deadline).toISOString() && (
          <p role="status" className="hint">
            Time expired. This set was submitted automatically.
          </p>
        )}
        {!complete && ['invalid', 'incomplete'].includes(g.status) && <p className="hint">{g.message}</p>}
        {complete && d.plan && (
          <p className="from">
            <strong>
              {[
                library.tags[q.id]?.tier
                  ? TIER_LABEL[library.tags[q.id].tier!] + (library.tags[q.id].tierBasis === 'estimated' ? ' (estimated)' : '')
                  : TIER_LABEL.unrated,
                library.tags[q.id]?.topic && TOPIC_LABEL[library.tags[q.id].topic!],
              ]
                .filter(Boolean)
                .join(' · ')}
              .
            </strong>{' '}
            From {sectionTitle(library, ref.section)}, {sectionName(ref.section)}, question {ref.position.number}.
          </p>
        )}
        {complete && <Explanation question={q} answer={key} explanation={library.explanations[ref.position.explanationId]} />}
      </QuestionDesk>
      {!complete && (
        <dialog ref={dialog} aria-label={`Submit This ${d.plan ? 'Set' : 'Retry'}`}>
          <h2>Submit This {d.plan ? 'Set' : 'Retry'}?</h2>
          <p>
            {answered} of {total} questions have a response. Submission locks answers and reveals explanations.
            {d.clock && ' The clock continues while this dialog is open.'}
          </p>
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
              {d.plan ? 'Submit Set' : 'Submit Retry'}
            </button>
          </div>
        </dialog>
      )}
    </div>
  );
}
