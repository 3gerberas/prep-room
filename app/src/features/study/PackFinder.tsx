import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WordPacks } from '../../content/study';
import { Icon } from '../../components/Icon';

/** The heads saved as `study-packs`, without any that the data does not hold. */
export const headsOf = (saved: string, packs: WordPacks) => (saved ? saved.split(',').filter(h => packs.packs[h]) : []);
export const titleCase = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Heads of the packs that hold the typed text at the start of their name, one of their words or a form of the family. */
export function findPacks(text: string, heads: string[], packs: WordPacks, limit = 8): string[] {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const starts = (head: string) =>
    [packs.packs[head].name, head, ...packs.packs[head].cards.flatMap(c => [c.w, ...c.also]), ...Object.values(packs.us[head] ?? {})].some(
      w => w.startsWith(q),
    );
  return heads.filter(starts).slice(0, limit);
}

const WindowButton = ({ name, onOpen }: { name: string; onOpen: () => void }) => (
  <button
    type="button"
    className="study-pack-icon"
    aria-label={`See everything in ${name}`}
    title="See everything in this pack"
    onClick={onOpen}
  >
    <Icon name="open" />
  </button>
);

type Counts = { fresh: number; learning: number; due: number };
const num = (cls: string, n: number) => <span className={n ? cls : 'zero'}>{n}</span>;
const Three = ({ c }: { c: Counts }) => (
  <span className="counts3" aria-label={`New ${c.fresh}, Learning ${c.learning}, Due ${c.due}`}>
    <span data-l="new">{num('new', c.fresh)}</span>
    <span data-l="learning">{num('lrn', c.learning)}</span>
    <span data-l="due">{num('due', c.due)}</span>
  </span>
);

/**
 * The Word List's packs as a deck card (the user, 2026-12-07, from the approved preview `ielts-study-packs-deck.html`): the search and the gear on top, a summary row for what
 * Study will use (all packs, or the ticked ones), then every pack as a row of the deck table: a tick, its name, its counts, its window icon and its own Study button.
 * Without `study` (Write) the rows only tick and open their window.
 */
export function PackList({
  heads,
  packs,
  ticked,
  onTick,
  onOpen,
  study,
  gear,
  bare,
}: {
  heads: string[];
  packs: WordPacks;
  ticked: string[];
  onTick: (v: string[]) => void;
  onOpen: (head: string) => void;
  study?: { countsOf: (heads: string[]) => Counts; onStudy: (heads: string[]) => void };
  gear?: React.ReactNode;
  bare?: boolean;
}) {
  const [text, setText] = useState('');
  const sorted = useMemo(() => [...heads].sort((a, b) => packs.packs[a].name.localeCompare(packs.packs[b].name)), [heads, packs]);
  const searching = text.trim() !== '',
    pool = useMemo(() => (searching ? findPacks(text, sorted, packs, Infinity) : sorted), [searching, text, sorted, packs]);
  const shown = searching ? pool : sorted.filter(h => ticked.includes(h)); // the rows: what the search found, or else only the packs you ticked
  const all = pool.length > 0 && pool.every(h => ticked.includes(h)),
    some = pool.some(h => ticked.includes(h)),
    toggle = (h: string, on: boolean) => onTick(on ? [...ticked, h] : ticked.filter(x => x !== h));
  const name = ticked.length ? `${ticked.length} Pack${ticked.length > 1 ? 's' : ''}` : 'All Packs';
  const note = `${ticked.length ? `of ${heads.length}` : `${heads.length} packs`}${searching ? ` · ${pool.length} found` : ''}`;
  return (
    <div className={`study-card study-pack-card${bare ? ' bare' : ''}`}>
      <div className="study-pack-top">
        <span className="search-box">
          <Icon name="search" />
          <input
            className="search"
            type="search"
            aria-label="Find Packs"
            placeholder="Find a pack"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={text}
            onChange={e => setText(e.target.value)}
          />
        </span>
        {gear}
      </div>
      <div className={`study-pack-list${study ? '' : ' pick'}`}>
        {study && (
          <div className="study-pack-row head">
            <span />
            <span>Deck</span>
            <span>New</span>
            <span>Learning</span>
            <span>Due</span>
            <span />
            <span />
          </div>
        )}
        <div className="study-pack-row sum">
          <input
            type="checkbox"
            aria-label={`Select all ${pool.length}`}
            checked={all}
            ref={el => {
              if (el) el.indeterminate = some && !all;
            }}
            onChange={e => onTick(e.target.checked ? [...new Set([...ticked, ...pool])] : ticked.filter(h => !pool.includes(h)))}
          />
          <span className="name sum-name">
            <span className="sum-title">{name}</span>
            <small>{note}</small>
            {ticked.length > 0 && (
              <button type="button" className="study-pack-clear" onClick={() => onTick([])}>
                Clear
              </button>
            )}
          </span>
          {study && (
            <>
              <Three c={study.countsOf(ticked)} />
              <span className="kw" />
              <button type="button" className="study ks" aria-label={`Study ${name}`} onClick={() => study.onStudy(ticked)}>
                Study
              </button>
            </>
          )}
        </div>
        {shown.length > 0 || searching ? (
          <ul className="study-pack-scroll" aria-label="Packs">
            {shown.length === 0 ? (
              <li className="none">No pack has a word that starts with “{text.trim()}”.</li>
            ) : (
              shown.map(h => (
                <li className="study-pack-row" key={h}>
                  <input
                    type="checkbox"
                    aria-label={`Select ${packs.packs[h].name}`}
                    checked={ticked.includes(h)}
                    onChange={e => toggle(h, e.target.checked)}
                  />
                  <span className="name">
                    {titleCase(packs.packs[h].name)}
                    <small>{packs.packs[h].cards.length} words</small>
                  </span>
                  {study ? (
                    <>
                      <Three c={study.countsOf([h])} />
                      <span className="kw">
                        <WindowButton name={packs.packs[h].name} onOpen={() => onOpen(h)} />
                      </span>
                      <button
                        type="button"
                        className="study ks"
                        aria-label={`Study ${packs.packs[h].name}`}
                        onClick={() => study.onStudy([h])}
                      >
                        Study
                      </button>
                    </>
                  ) : (
                    <WindowButton name={packs.packs[h].name} onOpen={() => onOpen(h)} />
                  )}
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

const dotted = (def: string, sibs: Set<string>) =>
  def.split(/([A-Za-z]+)/).map((t, i) =>
    sibs.has(t.toLowerCase()) ? (
      <span key={i} className="sib">
        {t}
      </span>
    ) : (
      t
    ),
  );

/** What a pack holds: a card for each word, its part of speech at the left, its meaning, synonyms and antonyms at the right; a sibling word in a meaning is dotted. */
export function PackWords({ head, packs }: { head: string; packs: WordPacks }) {
  const cards = packs.packs[head].cards,
    sibs = new Set([...cards.flatMap(c => [c.w, ...c.also]), ...Object.values(packs.us[head] ?? {})]);
  return (
    <div className="study-pack-inside">
      {cards.map(c => (
        <article className="study-pack-member" key={`${c.pos}:${c.w}`}>
          <div className="who">
            <b>{c.w}</b>
            <i>
              {c.pos}
              {c.also.length > 0 && ` · also ${c.also.join(', ')}`}
            </i>
          </div>
          <div className="what">
            <p className="def">{dotted(c.def, sibs)}</p>
            {c.syn.length > 0 && (
              <p className="rel">
                <i>Synonym</i> {c.syn.join(' · ')}
              </p>
            )}
            {c.ant.length > 0 && (
              <p className="rel">
                <i>Antonym</i> {c.ant.join(' · ')}
              </p>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

/** The Cards setup's gear (the user, 2026-12-07): an icon alone that opens the Card Type and Card Front choices in a small window in the middle of the screen, closed by its X. */
export function CardSettings({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="study-pack-menu">
      <button
        type="button"
        className="study-pack-menu-btn"
        aria-haspopup="dialog"
        aria-label="Card Settings"
        title="Card Settings"
        onClick={() => setOpen(true)}
      >
        <Icon name="settings" />
      </button>
      {open && createPortal(<SettingsWindow onClose={() => setOpen(false)}>{children}</SettingsWindow>, document.body)}
    </div>
  );
}

function SettingsWindow({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    box.current?.showModal();
  }, []);
  return (
    <dialog
      ref={box}
      className="study-pack-window study-settings"
      aria-labelledby="study-settings-title"
      onClose={onClose}
      onClick={e => {
        if (e.target === box.current) onClose();
      }}
    >
      <header>
        <h2 id="study-settings-title">Card Settings</h2>
        <button type="button" className="study-pack-icon" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="body">{children}</div>
    </dialog>
  );
}
