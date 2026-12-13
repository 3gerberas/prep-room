import React from 'react';
import type { Question } from '../content/types';

type Blank = Question['blanks'][number];
const CLEAR = '';
/** Room the fixed top bar and bottom navigation take, so the list opens upward instead of under them. */
const TOP_BAR = 70,
  BOTTOM_BAR = 120;

/** The words, then a way to empty the place when it holds one. */
const itemsFor = (blank: Blank, value: string) => [...blank.choices.map(c => c.id), ...(value ? [CLEAR] : [])];

/** The index of the next item after `from` whose text starts with `letter`, wrapping round; -1 when none does. */
export function nextByLetter(texts: string[], from: number, letter: string): number {
  const at = (i: number) => texts[i % texts.length].toLowerCase().startsWith(letter.toLowerCase());
  for (let step = 1; step <= texts.length; step++) if (at(from + step)) return (from + step) % texts.length;
  return -1;
}

/** Whether a list of `height` fits below a button spanning `top` to `bottom` on a screen `screen` tall; if not, whether above is roomier. */
export function opensUpward(top: number, bottom: number, height: number, screen: number): boolean {
  const below = screen - BOTTOM_BAR - bottom,
    above = top - TOP_BAR;
  return height > below && above > below;
}

/**
 * One place in a match-each-item question. A button shows the chosen word; opening it drops a short list right under
 * the button (or above it when there is no room), floating over the text so nothing moves. `used` holds the words already placed, so they show dimmed.
 */
export function MatchPick({
  blank,
  value,
  used,
  onPick,
  placeholder = 'Choose…',
}: {
  blank: Blank;
  value: string;
  used: Set<string>;
  onPick: (choice: string) => void;
  /** What the button shows while nothing is chosen. */ placeholder?: string;
}) {
  const [open, setOpen] = React.useState(false),
    [active, setActive] = React.useState(0),
    [up, setUp] = React.useState(false);
  const root = React.useRef<HTMLSpanElement>(null),
    button = React.useRef<HTMLButtonElement>(null),
    menu = React.useRef<HTMLSpanElement>(null);
  const uid = React.useId(),
    items = itemsFor(blank, value);
  const text = (id: string) => (id === CLEAR ? 'Clear Choice' : (blank.choices.find(c => c.id === id)?.content.text ?? ''));

  React.useLayoutEffect(() => {
    if (!open || !menu.current || !button.current) return;
    const pill = button.current.getBoundingClientRect();
    setUp(opensUpward(pill.top, pill.bottom, menu.current.offsetHeight, window.innerHeight));
    menu.current.focus({ preventScroll: true });
  }, [open]);
  React.useEffect(() => {
    const option = open ? document.getElementById(`${uid}-${active}`) : null,
      list = menu.current;
    if (!option || !list) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }, [open, active, uid]);

  const show = () => {
    setActive(Math.max(0, items.indexOf(value)));
    setUp(false);
    setOpen(true);
  };
  const pick = (id: string) => {
    onPick(id);
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };

  function onKey(e: React.KeyboardEvent) {
    const last = items.length - 1,
      moves: Record<string, number> = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(items[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') setOpen(false);
    else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
      const hit = nextByLetter(items.map(text), active, e.key);
      if (hit >= 0) setActive(hit);
    }
  }

  return (
    <span
      className={`match-pick ${open ? 'open' : ''} ${open && up ? 'up' : ''}`}
      ref={root}
      onBlur={e => {
        if (open && !root.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        type="button"
        ref={button}
        className={`match-blank ${value ? 'filled' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${blank.label} (${value ? text(value) : 'no word chosen'})`}
        onMouseDown={e => e.preventDefault()}
        onClick={() => (open ? close() : show())}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            show();
          }
        }}
      >
        {value ? text(value) : placeholder}
      </button>
      {open && (
        <span
          ref={menu}
          className={`match-menu ${up ? 'up' : ''}`}
          role="listbox"
          tabIndex={-1}
          aria-label={blank.label}
          aria-activedescendant={`${uid}-${active}`}
          onKeyDown={onKey}
          onMouseDown={e => e.preventDefault()}
        >
          {items.map((id, i) => {
            const taken = id !== CLEAR && id !== value && used.has(id);
            return (
              <span
                key={id || 'clear'}
                id={`${uid}-${i}`}
                role="option"
                aria-selected={id !== CLEAR && id === value}
                className={`match-option ${i === active ? 'active' : ''} ${id !== CLEAR && id === value ? 'selected' : ''} ${taken ? 'taken' : ''} ${id === CLEAR ? 'clear' : ''}`}
                onMouseMove={() => active !== i && setActive(i)}
                onClick={() => pick(id)}
              >
                {text(id)}
              </span>
            );
          })}
        </span>
      )}
    </span>
  );
}
