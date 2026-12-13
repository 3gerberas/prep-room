import React, { useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { useNarrow } from '../../components/useNarrow';
import { SUBJECT_LABEL } from '../../content/labels';
import type { Subject } from '../../engine/sets';

import type { SourceKind as Kind } from '../../content/sources';

/**
 * Where to practice from. Across the top: the kinds (Tests, Quizzes, All Sources) and, for a kind with several sources,
 * a row of them; while picking a set (`picking`), Tests has no source row: the board's own test buttons take that row's place. On a phone,
 * one button that opens the whole list, where Tests is then one entry for the same reason. `mode` (the Pick a Set / Random Mix switch) sits at the end of
 * the kinds' row, or under the phone's button, so it stays in one place whatever the source shows below.
 */
export function SourceNav({
  value,
  kinds,
  onChange,
  picking = false,
  mode,
}: {
  value: string;
  kinds: Kind[];
  onChange: (id: string) => void;
  picking?: boolean;
  mode?: React.ReactNode;
}) {
  const narrow = useNarrow(),
    [open, setOpen] = useState(false),
    summary = useRef<HTMLElement>(null);
  const current = kinds.find(k => k.choices.some(([id]) => id === value)) ?? kinds[0];
  const onTheBoard = (k: Kind) => k.tests && picking; // in Pick a Set its tests are buttons on the board, so the lists name the kind once
  const entries = (k: Kind): (readonly [id: string, label: string, pressed: boolean])[] =>
    onTheBoard(k)
      ? [[k === current ? value : k.choices[0][0], k.kind, k === current]]
      : k.choices.map(([id, label]) => [id, label, id === value]);
  const list = (shown: Kind[], after?: () => void) => (
    <div className="source-list" role="group" aria-label="Question Source">
      {shown.flatMap(entries).map(([id, label, pressed]) => (
        <button
          key={id + label}
          aria-pressed={pressed}
          onClick={() => {
            onChange(id);
            after?.();
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
  if (!narrow)
    return (
      <nav className="source-nav" aria-label="Sources">
        <div className="kind-row">
          <div className="kind-tabs" role="group" aria-label="Kind of source">
            {kinds.map(k => (
              <button key={k.kind} aria-pressed={k === current} onClick={() => k !== current && onChange(k.choices[0][0])}>
                {k.kind}
              </button>
            ))}
          </div>
          {mode}
        </div>
        {current.choices.length > 1 && !onTheBoard(current) && list([current])}{' '}
        {/* the tests of a Tests kind are chosen on the board below */}
        {current.choices.length === 1 && <p className="source-note">Every question from every source, together.</p>}{' '}
        {/* All Sources: the row keeps its height, so the page does not move */}
      </nav>
    );
  const label = onTheBoard(current) ? current.kind : (current.choices.find(([id]) => id === value)?.[1] ?? 'All Sources');
  const close = () => {
    setOpen(false);
    summary.current?.focus();
  };
  return (
    <>
      <details
        className="source-pick"
        open={open}
        onToggle={e => setOpen(e.currentTarget.open)}
        onKeyDown={e => {
          if (e.key === 'Escape' && open) close();
        }}
      >
        <summary ref={summary}>
          <span className="pick-text">
            <span className="field-label">Source</span>
            <strong>{label}</strong>
          </span>
          <Icon name="chevron" />
        </summary>
        {list(kinds, close)}
      </details>
      {mode}
    </>
  );
}

export type Area = Subject | 'writing';
export type AreaInfo = { subject: Subject; total: number; answered: number } | { subject: 'writing'; total: number };

/** Quantitative, Verbal and Writing as tabs. A source with one area still shows it. Each tab is one line of one height: its name, then (as the row has room) the question or prompt count, then the answered count (`library.css`). */
export function AreaTabs({ areas, value, onChange }: { areas: AreaInfo[]; value: Area; onChange: (s: Area) => void }) {
  return (
    <div className="area-tabs" role="group" aria-label="Practice area">
      {areas.map(a => (
        <button key={a.subject} aria-pressed={a.subject === value} onClick={() => onChange(a.subject)}>
          <strong>{a.subject === 'writing' ? 'Writing' : SUBJECT_LABEL[a.subject]}</strong>
          <span>
            {a.subject === 'writing' ? (
              `${a.total} ${a.total === 1 ? 'prompt' : 'prompts'}`
            ) : (
              <>
                {a.total.toLocaleString('en-US')} questions
                {a.answered > 0 && <em>{` · ${a.answered.toLocaleString('en-US')} answered`}</em>}
              </>
            )}
          </span>
        </button>
      ))}
    </div>
  );
}

export type Mode = 'pick' | 'random';
/**
 * Choose a ready-made set, or build a random one. Where the choice does not apply (All Sources, which is always a random mix, and the Writing area, which has
 * its own prompts) the switch stays in its place, dimmed and unclickable, with the reason as its tooltip, so nothing around it moves. `none` chooses neither half.
 */
export function ModeSwitch({ value, onChange, off = '' }: { value: Mode | 'none'; onChange: (m: Mode) => void; off?: string }) {
  return (
    <div className={`mode-switch ${off ? 'off' : ''}`} role="group" aria-label="Mode" title={off || undefined}>
      <button aria-pressed={value === 'pick'} disabled={!!off} onClick={() => onChange('pick')}>
        Pick a Set
      </button>
      <button aria-pressed={value === 'random'} disabled={!!off} onClick={() => onChange('random')}>
        Random Mix
      </button>
    </div>
  );
}
