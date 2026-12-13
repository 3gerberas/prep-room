import React, { useEffect, useRef } from 'react';
import { gapFirst, type GapCard, type GapVerdict } from '../../engine/studyTask1';
import { corrected } from '../../engine/studyWrite';
import { FixedCompass } from './Compass';
import { TrendFigure, TrendWords } from './TrendFigure';

/** One job of Linking Words with the table's three levels as rows of words; the word `only` is marked. */
export function JobWords({ job, only }: { job: NonNullable<GapCard['link']>[number]; only?: string }) {
  return (
    <div className="t1-words">
      {job.levels.map(l => (
        <div key={l.name} className="t1-part">
          <h4>{l.name}</h4>
          <ul className="t1-chips">
            {l.words.map(w => (
              <li key={w} className={w === only ? 'on' : undefined}>
                {w}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
/** Linking Words' answer: for each job the word does, its name and the three levels with this word marked. */
function LinkRows({ jobs, only }: { jobs: NonNullable<GapCard['link']>; only: string }) {
  return (
    <>
      {jobs.map(j => (
        <React.Fragment key={j.name}>
          <p className="t1-gnote">{j.name}</p>
          <JobWords job={j} only={only} />
        </React.Fragment>
      ))}
    </>
  );
}

/** Every meaning of a word in the deck, this card's marked (the Word List's Meanings cards). */
function MeaningList({ list }: { list: NonNullable<GapCard['meanings']> }) {
  return (
    <ul className="study-mean-list" aria-label="Its meanings in this deck">
      {list.map(m => (
        <li key={m.def} className={m.here ? 'here' : undefined}>
          <b>{m.here ? 'This card' : m.pos}</b>
          <span>{m.def}</span>
        </li>
      ))}
    </ul>
  );
}
/** The back of a Meanings flip card: the word, any other word that shares the meaning, and the word's other meanings. */
export function MeaningBack({ c }: { c: GapCard }) {
  return (
    <div className="study-mean-back">
      <p className="answer">{c.word}</p>
      {c.others.length > 0 && <p className="study-mean-also">Also fits: {c.others.join(', ')}</p>}
      {c.meanings && c.meanings.length > 1 && (
        <>
          <hr className="study-mean-line" />
          <MeaningList list={c.meanings} />
        </>
      )}
    </div>
  );
}

/** A pack word's synonyms and antonyms, each as a line of its own. */
export function PackLines({ pack }: { pack: NonNullable<GapCard['pack']> }) {
  return (
    <>
      {pack.syn.length > 0 && (
        <p className="study-pack-line">
          <i>Synonym</i> {pack.syn.join(' · ')}
        </p>
      )}
      {pack.ant.length > 0 && (
        <p className="study-pack-line">
          <i>Antonym</i> {pack.ant.join(' · ')}
        </p>
      )}
    </>
  );
}
/** The back of a Packs card (the word is in front, or the meaning when swapped): its meaning, any word that shares it, then its synonyms and antonyms. */
export function PackBack({ c, meaningFirst }: { c: GapCard; meaningFirst?: boolean }) {
  return (
    <div className="study-mean-back">
      <p className="answer">{meaningFirst ? c.word : c.def}</p>
      {c.accepted.length > 1 && (
        <p className="study-pack-line">
          <i>also</i> {c.accepted.slice(1).join(', ')}
        </p>
      )}
      <PackLines pack={c.pack!} />
    </div>
  );
}

const SAYS: Record<GapVerdict['verdict'], [string, string]> = {
  right: ['right', 'Right.'],
  fits: ['fits', 'That word also fits here.'],
  almost: ['missed', 'Almost: check the spelling.'],
  wrong: ['missed', 'Not quite.'],
};

/**
 * A gap card (the user, 2026-12-06), in Cards and in a Write round: the picture without figures, the sentence with a box for the missing word (only its first letter showing),
 * and, once it is checked, what you wrote against the answer, then every word of the movement. `wrote` is what was typed; with no `verdict` the card was given up.
 */
export function GapFace({
  c,
  typed,
  onType,
  shown,
  verdict,
  wrote,
  field,
  onEnter,
}: {
  c: GapCard;
  typed: string;
  onType: (v: string) => void;
  shown: boolean;
  verdict: GapVerdict | null;
  wrote: string;
  field?: React.RefObject<HTMLInputElement | null>;
  onEnter?: () => void;
}) {
  const own = useRef<HTMLInputElement>(null),
    ref = field ?? own;
  useEffect(() => {
    if (!shown) {
      onType(gapFirst(c.gap));
      ref.current?.focus({ preventScroll: true });
    }
  }, [c.key, shown]); // the first letter is already written: carry on from it
  const [tone, text] = verdict ? SAYS[verdict.verdict] : ['missed', 'Here is the answer.'],
    missed = !verdict || verdict.verdict === 'almost' || verdict.verdict === 'wrong';
  return (
    <div className="flash-face t1-gap-face" aria-live="polite">
      {c.compass !== undefined && <FixedCompass at={c.compass} />}
      {c.shape && <TrendFigure shape={c.shape} labelled={false} switcher />}
      {c.def && <p className="study-mean-def">{c.def}</p>}
      {c.also && <p className="study-map-group">{c.group}</p>}
      <p className="t1-gap-sentence">
        {c.def && <span className="study-mean-pos">{c.group}</span>}
        {c.before}
        {shown ? (
          <b className="t1-gap-filled">{c.gap}</b>
        ) : (
          <input
            ref={ref}
            className="t1-gap-input"
            value={typed}
            onChange={e => onType(e.target.value)}
            aria-label={`Missing word, it starts with ${gapFirst(c.gap)}`}
            size={Math.max(4, c.gap.length)}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            onKeyDown={e => {
              if (onEnter && e.key === 'Enter') {
                e.preventDefault();
                onEnter();
              }
            }}
          />
        )}
        {c.after}
      </p>
      {shown && (
        <div className="t1-gap-back">
          <p className={`t1-says ${tone}`} role="status">
            {text}
            {verdict?.verdict === 'fits' && <> This card is “{c.gap}”.</>}
          </p>
          {missed && wrote && (
            <p className="t1-wrote">
              You wrote{' '}
              {verdict?.close ? (
                corrected(wrote, verdict.near).map((m, i) =>
                  m.kind === 'del' ? (
                    <del key={i}>{m.text}</del>
                  ) : m.kind === 'ins' ? (
                    <ins key={i}>{m.text}</ins>
                  ) : (
                    <React.Fragment key={i}>{m.text}</React.Fragment>
                  ),
                )
              ) : (
                <del>{wrote}</del>
              )}
            </p>
          )}
          {!c.def && !c.also && c.compass === undefined && !c.pack && (
            <p className="t1-which">
              <strong>{c.word}</strong> · {c.group}
            </p>
          )}
          {c.pack && <PackLines pack={c.pack} />}
          {c.also && c.others.length > 0 && <p className="study-mean-also">Also fits: {c.others.join(', ')}</p>}
          {c.meanings ? (
            c.meanings.length > 1 && (
              <>
                <hr className="study-mean-line" />
                <MeaningList list={c.meanings} />
              </>
            )
          ) : (
            <hr className="t1-rule" />
          )}
          {c.view && <TrendWords group={c.view} only={c.word} />}
          {c.link && <LinkRows jobs={c.link} only={c.word} />}
        </div>
      )}
    </div>
  );
}
