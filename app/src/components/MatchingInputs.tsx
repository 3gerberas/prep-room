import React from 'react';
import type { AnswerKey, Question, Response } from '../content/types';
import { MatchPick } from './MatchPick';

const BLANK = /\s*_{3,}\s*/;
type Values = Record<string, string>;

/** Put a word in a place. Each word is used once, so any other place that held it is emptied. */
export function placeWord(values: Values, placeId: string, word: string): Values {
  const next = { ...values, [placeId]: word };
  if (word) for (const id of Object.keys(next)) if (id !== placeId && next[id] === word) next[id] = '';
  return next;
}

/** The text either side of the blank, with the spaces the blank used to carry. */
export function splitSentence(label: string) {
  const [before = '', after = ''] = label.split(BLANK);
  return { before: before ? `${before} ` : '', after: after && !/^[.,;:!?)”’]/.test(after) ? ` ${after}` : after };
}

/**
 * Match-each-item questions. When every item is a sentence with a blank, the choice sits inside the sentence,
 * above a bank of the words with the used ones struck through. Otherwise each item is a row with its choice beside it.
 */
export function MatchingInputs({
  question: q,
  response,
  onChange,
  disabled,
  answer,
}: {
  question: Question;
  response?: Response;
  onChange: (r: Response) => void;
  disabled: boolean;
  answer?: AnswerKey;
}) {
  const values: Values = response?.kind === 'blanks' ? response.values : {};
  const inSentences = q.blanks.every(b => BLANK.test(b.label ?? '')),
    bank = q.blanks[0].choices,
    used = new Set(Object.values(values).filter(Boolean));
  return (
    <fieldset disabled={disabled} className={`matching ${inSentences ? 'in-sentences' : ''}`}>
      <legend>Match each item. Use every option once.</legend>
      {inSentences && (
        <>
          <ul className="word-bank" aria-hidden="true">
            {bank.map(c => (
              <li key={c.id} className={used.has(c.id) ? 'used' : ''}>
                {c.content.text}
              </li>
            ))}
          </ul>
          <p className="hint" aria-live="polite">
            {used.size} of {q.blanks.length} placed
          </p>
        </>
      )}
      <ul className="match-list">
        {q.blanks.map(blank => {
          const value = values[blank.id] || '',
            key = answer?.selections?.[blank.id],
            state = answer ? (key === value ? 'is-key' : 'is-wrong') : '';
          const select = (
            <MatchPick
              blank={blank}
              value={value}
              used={used}
              onPick={word => onChange({ kind: 'blanks', values: placeWord(values, blank.id, word) })}
            />
          );
          const { before, after } = inSentences ? splitSentence(blank.label) : { before: '', after: '' };
          return (
            <li className={`match-row ${state}`} key={blank.id}>
              {inSentences ? (
                <p className="match-text">
                  {before}
                  {select}
                  {after}
                </p>
              ) : (
                <>
                  <span className="match-term">{blank.label}</span>
                  {select}
                </>
              )}
              {state === 'is-wrong' && (
                <p className={`match-answer ${state}`}>Correct answer: {blank.choices.find(c => c.id === key)?.content.text}</p>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
