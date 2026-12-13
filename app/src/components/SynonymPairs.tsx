import React from 'react';
import type { AnswerKey, Question, Response } from '../content/types';
import { MatchPick } from './MatchPick';

type Values = Record<string, string>;
const NONE = 'none';

/**
 * Give a word a partner (or `none`). Partners go both ways: the old partner is freed, and a partner that already
 * belongs to another pair is taken from it.
 */
export function pairWords(values: Values, wordId: string, partner: string): Values {
  const next = { ...values, [wordId]: partner },
    previous = values[wordId];
  if (previous && previous !== NONE && next[previous] === wordId) next[previous] = '';
  if (partner && partner !== NONE) {
    for (const [id, other] of Object.entries(next)) if (id !== wordId && other === partner) next[id] = '';
    const displaced = next[partner];
    if (displaced && displaced !== NONE && displaced !== wordId) next[displaced] = '';
    next[partner] = wordId;
  }
  return next;
}

/** Find-the-synonym-pairs questions: each word with a dropdown of the other words and "No partner" beside it. */
export function SynonymPairs({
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
  const taken = new Set(Object.values(values).filter(v => v && v !== NONE));
  return (
    <fieldset disabled={disabled} className="matching synonym-pairs">
      <legend>Choose a partner for each word, or No partner. A complete correct exercise counts as one correct answer.</legend>
      <ul className="match-list pairs">
        {q.blanks.map(blank => {
          const value = values[blank.id] || '',
            key = answer?.selections?.[blank.id],
            state = answer ? (key === value ? 'is-key' : 'is-wrong') : '';
          return (
            <li className={`match-row ${state}`} key={blank.id}>
              <span className="match-term">{blank.label}</span>
              <MatchPick
                blank={blank}
                value={value}
                used={taken}
                onPick={partner => onChange({ kind: 'blanks', values: pairWords(values, blank.id, partner) })}
              />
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
