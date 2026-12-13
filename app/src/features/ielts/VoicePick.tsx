import React from 'react';
import { nextByLetter } from '../../components/MatchPick';

export interface VoiceGroup {
  label: string;
  options: { value: string; label: string }[];
}
const MENU_MAX = 320,
  EDGE = 12;

const Check = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * The examiner's voice: a pill showing the chosen name that opens a themed list under it (not the browser's own menu), the voices in titled groups, the chosen one ticked.
 * The list is a true drop-down: the pill's own width, hanging from its bottom edge in one outline with it, fixed to the window so a dialog's edge never cuts it, and standing on the pill's top edge instead when there is more room above. Keys: Up, Down, Home, End, Page Up and Page Down move,
 * Enter or Space chooses, Escape closes, a letter jumps to the next name that starts with it.
 */
export function VoicePick({
  id,
  value,
  groups,
  onChange,
}: {
  id: string;
  value: string;
  groups: VoiceGroup[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = React.useState(false),
    [active, setActive] = React.useState(0),
    [place, setPlace] = React.useState<React.CSSProperties & { up?: boolean }>({});
  const root = React.useRef<HTMLSpanElement>(null),
    button = React.useRef<HTMLButtonElement>(null),
    menu = React.useRef<HTMLDivElement>(null);
  const uid = React.useId(),
    items = groups.flatMap(g => g.options),
    chosen = items.find(o => o.value === value);

  const show = () => {
    // the list is the pill's width and hangs from its bottom edge (or stands on its top edge when there is more room above), joined to it
    const anchor = button.current!.getBoundingClientRect();
    const below = window.innerHeight - anchor.bottom - EDGE,
      above = anchor.top - EDGE,
      up = below < MENU_MAX && above > below;
    setPlace({
      left: anchor.left,
      width: anchor.width,
      maxHeight: Math.min(MENU_MAX, up ? above : below),
      up,
      ...(up ? { bottom: window.innerHeight - anchor.top } : { top: anchor.bottom }),
    });
    setActive(
      Math.max(
        0,
        items.findIndex(o => o.value === value),
      ),
    );
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  const pick = (to: string) => {
    if (to !== value) onChange(to);
    close();
  };

  React.useLayoutEffect(() => {
    if (open) menu.current?.focus({ preventScroll: true });
  }, [open]);
  React.useEffect(() => {
    if (open) document.getElementById(`${uid}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, uid]);
  React.useEffect(() => {
    // a list hung from a button it has left behind would float, so it closes when the button moves (a scroll that leaves it where it is changes nothing)
    if (!open) return;
    const at = button.current!.getBoundingClientRect();
    const away = (e: Event) => {
      const now = button.current?.getBoundingClientRect();
      if (
        e.type === 'resize' ||
        (!menu.current?.contains(e.target as Node) && (!now || Math.abs(now.top - at.top) > 1 || Math.abs(now.left - at.left) > 1))
      )
        setOpen(false);
    };
    window.addEventListener('resize', away);
    window.addEventListener('scroll', away, true);
    return () => {
      window.removeEventListener('resize', away);
      window.removeEventListener('scroll', away, true);
    };
  }, [open]);

  function onKey(e: React.KeyboardEvent) {
    const last = items.length - 1,
      moves: Record<string, number> = {
        ArrowDown: Math.min(active + 1, last),
        ArrowUp: Math.max(active - 1, 0),
        Home: 0,
        End: last,
        PageDown: Math.min(active + 6, last),
        PageUp: Math.max(active - 6, 0),
      };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(items[active].value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } // closes the list, not the window it is in
    else if (e.key === 'Tab') setOpen(false);
    else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const hit = nextByLetter(
        items.map(o => o.label),
        active,
        e.key,
      );
      if (hit >= 0) setActive(hit);
    }
  }

  let index = -1;
  return (
    <span
      className={`speak-selectwrap${open ? ' open' : ''}${open && place.up ? ' up' : ''}`}
      ref={root}
      onBlur={e => {
        if (open && !root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        type="button"
        ref={button}
        id={id}
        className="speak-select"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${uid}-list` : undefined}
        onMouseDown={e => e.preventDefault()}
        onClick={() => (open ? close() : show())}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            show();
          }
        }}
      >
        {chosen?.label ?? ''}
      </button>
      {open && (
        <div
          ref={menu}
          id={`${uid}-list`}
          className={`voice-menu${place.up ? ' up' : ''}`}
          role="listbox"
          tabIndex={-1}
          aria-label="Voice"
          aria-activedescendant={`${uid}-${active}`}
          style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight }}
          onKeyDown={onKey}
          onMouseDown={e => e.preventDefault()}
        >
          {groups.map(g => (
            <div key={g.label} className="voice-group" role="group" aria-label={g.label}>
              <div className="voice-group-title" aria-hidden="true">
                {g.label}
              </div>
              {g.options.map(o => {
                const i = ++index,
                  on = o.value === value;
                return (
                  <div
                    key={o.value}
                    id={`${uid}-${i}`}
                    role="option"
                    aria-selected={on}
                    className={`voice-option${i === active ? ' active' : ''}${on ? ' selected' : ''}`}
                    onMouseMove={() => active !== i && setActive(i)}
                    onClick={() => pick(o.value)}
                    title={o.label}
                  >
                    <span>{o.label}</span>
                    {on && <Check />}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </span>
  );
}
