import React from 'react';
import type { SpeakingCard } from '../../engine/speaking';

/** The deck by part. Cards are named by number only: their questions stay hidden here as on the card, and a topic would give them away. */
function groups(cards: SpeakingCard[]) {
  return ([1, 2, 3] as const).map(part => ({ part, cards: cards.filter(c => c.part === part) })).filter(g => g.cards.length);
}

/**
 * The deck as a compact panel inside the Speaking window: a row per part of small round numbered buttons (the Part 2 cue card is one pill).
 * Pick one to go to that card; the open card is filled navy, and a card with a recording has a green dot.
 */
export function SpeakingLibrary({
  cards,
  taken,
  current,
  onPick,
}: {
  cards: SpeakingCard[];
  taken: ReadonlySet<string>;
  current: string;
  onPick: (cardId: string) => void;
}) {
  return (
    <div className="speak-library">
      {groups(cards).map(g => (
        <div key={g.part} className="speak-group" role="group" aria-label={`Part ${g.part}`}>
          <span className="speak-part">Part {g.part}</span>
          <div className="speak-chips">
            {g.cards.map((c, i) => {
              const name = g.part === 2 ? 'Cue Card' : `Question ${i + 1}`,
                done = taken.has(c.id);
              return (
                <button
                  key={c.id}
                  className={`speak-chip ${g.part === 2 ? 'wide' : ''}`}
                  aria-current={c.id === current ? 'true' : undefined}
                  aria-label={`${name}${done ? ', recorded' : ''}`}
                  onClick={() => onPick(c.id)}
                >
                  {g.part === 2 ? 'Cue Card' : i + 1}
                  {done && <span className="speak-tick" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="hint">
        <span className="speak-tick key" aria-hidden="true" /> Recorded. Recordings stay on this Mac and are not in backups.
      </p>
    </div>
  );
}
