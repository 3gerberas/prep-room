import React, { useState } from 'react';
import { COMPASS, type GapCard } from '../../engine/studyTask1';
import type { Card } from './Cards';
import { Compass, FixedCompass } from './Compass';

/** Describing Maps' cards (the user, 2026-12-07): a word in its sentence, and the compass both ways. */
const phrase = (c: GapCard) => `to the ${c.word} of`;
const Sentence = ({ c }: { c: GapCard }) => (
  <p className="study-map-sentence">
    {c.before}
    <strong>
      <em>{c.gap}</em>
    </strong>
    {c.after}
  </p>
);

/** A word's card: its sentence with the word left out and its first letter shown; the back fills it in and lists the words that also fit. */
export const sentenceCard = (c: GapCard): Card => ({
  key: c.key,
  front: `${c.before}______${c.after}`,
  hint: `${c.group} · starts with ${c.word[0]}`,
  back: c.word,
  wide: true,
  sentence: true,
  body: (
    <div className="study-mean-back">
      <Sentence c={c} />
      {c.others.length > 0 && <p className="study-mean-also">Also fits: {c.others.join(', ')}</p>}
    </div>
  ),
});

const DirectionBack = ({ c, named }: { c: GapCard; named: boolean }) => (
  <div className="study-mean-back">
    {named && <p className="answer">{phrase(c)}</p>}
    <p className="study-map-frame">A is {phrase(c)} B.</p>
    <Sentence c={c} />
  </div>
);

/** Read the Compass: the needle points somewhere; say the phrase. */
export const readCard = (c: GapCard): Card => ({
  key: `r:${c.word}`,
  front: 'Which phrase?',
  hint: 'A is … B.',
  top: <FixedCompass at={c.compass!} />,
  back: phrase(c),
  wide: true,
  body: <DirectionBack c={c} named />,
});

/** The needle of a Point the Needle card: it starts opposite the answer, moves until the card is turned, then shows whether it was right. */
function PointDial({ answer, shown }: { answer: number; shown: boolean }) {
  const [at, setAt] = useState((answer + 4) % 8),
    [moved, setMoved] = useState(false);
  return (
    <div className="study-point">
      <div className="study-dial">
        <Compass
          at={shown ? answer : at}
          locked={shown}
          onPoint={i => {
            setAt(i);
            setMoved(true);
          }}
        />
      </div>
      {shown && (
        <p className={`t1-says ${moved && at === answer ? 'right' : 'missed'}`} role="status">
          {!moved ? 'Here is the answer.' : at === answer ? 'Right.' : `You pointed ${COMPASS[at]}; it is ${COMPASS[answer]}.`}
        </p>
      )}
    </div>
  );
}
/** Point the Needle: the phrase is given; drag the needle to its direction. */
export const pointCard = (c: GapCard): Card => ({
  key: `p:${c.word}`,
  front: phrase(c),
  hint: 'Drag the needle to this direction.',
  top: shown => <PointDial key={c.word} answer={c.compass!} shown={shown} />,
  back: phrase(c),
  wide: true,
  body: <DirectionBack c={c} named={false} />,
});
