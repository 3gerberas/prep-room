import React from 'react';
import type { ReadingTest } from '../../content/ielts';
import { rangeOf } from '../../engine/ielts';

/** The results of a whole Reading or Listening test: the raw score out of 40, the book's three score ranges with its own guidance (the one reached is marked), and each passage's (or part's) share. Never a band score. */
export function ReadingResults({
  test,
  correct,
  total,
  shares,
  noun = 'Passage',
}: {
  test: ReadingTest;
  correct: number;
  total: number;
  shares: { number: number; correct: number; total: number }[];
  noun?: string;
}) {
  const reached = rangeOf(test.guidance, correct);
  return (
    <section className="results">
      <div className="results-score">
        <strong>{correct}</strong>
        <span>out of {total}</span>
      </div>
      <p className="results-note">Raw score. The book gives no band score for it, and neither does Prep Room.</p>
      {test.guidance && test.guidanceText && (
        <ol className="results-ranges" aria-label="The book’s guidance for this test">
          {test.guidance.map(([low, high], i) => (
            <li key={low} aria-current={i === reached ? 'true' : undefined} className={i === reached ? 'reached' : ''}>
              <b>
                {low}–{high}
                {i === reached && <small> Your score</small>}
              </b>
              <span>
                If you score {low}–{high}, {test.guidanceText![i]}
              </span>
            </li>
          ))}
        </ol>
      )}
      <ul className="results-parts" style={{ '--parts': shares.length } as React.CSSProperties}>
        {shares.map(s => (
          <li key={s.number}>
            {noun} {s.number}
            <b>
              {s.correct} / {s.total}
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}
