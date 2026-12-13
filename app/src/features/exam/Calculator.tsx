import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { displayOf, EMPTY, hasOpenBracket, pressKey, transferText, type CalcState } from '../../engine/calculatorKeys';

const WIDTH = 280;
/** The keys in the real calculator's order, each with its colour family: white digits, grey memory, blue operators, a navy equals, red clears. */
const KEYS: [string, 'num' | 'mem' | 'op' | 'clear' | 'equals'][] = [
  ['MR', 'mem'],
  ['MC', 'mem'],
  ['M+', 'mem'],
  ['(', 'op'],
  [')', 'op'],
  ['7', 'num'],
  ['8', 'num'],
  ['9', 'num'],
  ['÷', 'op'],
  ['C', 'clear'],
  ['4', 'num'],
  ['5', 'num'],
  ['6', 'num'],
  ['×', 'op'],
  ['CE', 'clear'],
  ['1', 'num'],
  ['2', 'num'],
  ['3', 'num'],
  ['−', 'op'],
  ['√', 'op'],
  ['±', 'op'],
  ['0', 'num'],
  ['.', 'num'],
  ['+', 'op'],
  ['=', 'equals'],
];
type Position = { x: number; y: number };
/** Where the panel was last left, kept for the whole visit so it does not jump between questions. */
let remembered: Position | null = null;

/** Keeps the whole panel inside the window; `height` is the panel's measured height. */
const clamp = ({ x, y }: Position, height = 0): Position => ({
  x: Math.max(8, Math.min(x, innerWidth - Math.min(WIDTH, innerWidth - 16) - 8)),
  y: Math.max(8, Math.min(y, innerHeight - Math.min(height, innerHeight - 16) - 8)),
});
const firstPosition = (): Position => clamp({ x: innerWidth - WIDTH - 16, y: 72 });

/** `onTransfer` puts the number on the screen into the answer box; it is given only on a number-entry question. */
export function Calculator({ onTransfer }: { onTransfer?: (text: string) => void }) {
  const [open, setOpen] = useState(false),
    [calc, setCalc] = useState<CalcState>(EMPTY),
    [keyboardActive, setKeyboardActive] = useState(false);
  const [position, setPosition] = useState<Position>(() => remembered ?? firstPosition());
  const tabbed = useRef(false),
    drag = useRef<Position | null>(null),
    panel = useRef<HTMLElement>(null),
    wrap = useRef<HTMLDivElement>(null),
    toggle = useRef<HTMLButtonElement>(null),
    dismiss = useRef<HTMLButtonElement>(null),
    transfer = useRef<HTMLButtonElement>(null);
  const fit = (p: Position) => clamp(p, panel.current?.offsetHeight);
  useEffect(() => {
    remembered = position;
  }, [position]);
  useEffect(() => {
    const onResize = () => setPosition(fit);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useEffect(() => {
    if (open) {
      setPosition(fit);
      panel.current?.focus({ preventScroll: true });
    }
  }, [open]);
  useEffect(() => {
    if (!open || !panel.current) return;
    const observer = new ResizeObserver(() =>
      setPosition(previous => {
        const next = fit(previous);
        return next.x === previous.x && next.y === previous.y ? previous : next;
      }),
    );
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, [open]);
  function close() {
    setOpen(false);
    const question = wrap.current?.closest('.focus')?.querySelector<HTMLElement>('.desk');
    (question ?? toggle.current)?.focus({ preventScroll: true });
  }
  const display = displayOf(calc);
  const press = (key: string) => setCalc(state => pressKey(state, key));
  const keyboard = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab') tabbed.current = true; // Option+Tab in Safari too: Enter then presses the key that was reached
    if (!open || e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    const button = (e.target as HTMLElement).closest('button');
    if (e.key === 'Tab') return;
    // Enter presses a key that was reached with Tab; after a click or typing it is "=", so keys can be clicked, digits typed and Enter pressed.
    if (
      e.key === 'Enter' &&
      (button === toggle.current || button === dismiss.current || button === transfer.current || (button && tabbed.current))
    )
      return;
    if (e.key === 'Enter' || e.key === '=') {
      e.preventDefault();
      e.stopPropagation();
      press('=');
      return;
    }
    if (/^[0-9.+\-*/()×÷−]$/.test(e.key)) {
      tabbed.current = false;
      e.preventDefault();
      e.stopPropagation();
      press(e.key);
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      e.stopPropagation();
      press(e.key === 'Backspace' ? '⌫' : 'C');
    }
  };
  const grab = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX - position.x, y: e.clientY - position.y };
  };
  const move = (e: React.PointerEvent) => {
    if (drag.current) setPosition(fit({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y }));
  };
  const nudge = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 48 : 12,
      by: Record<string, Position> = {
        ArrowLeft: { x: -step, y: 0 },
        ArrowRight: { x: step, y: 0 },
        ArrowUp: { x: 0, y: -step },
        ArrowDown: { x: 0, y: step },
      };
    if (!by[e.key] || e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    setPosition(p => fit({ x: p.x + by[e.key].x, y: p.y + by[e.key].y }));
  };
  return (
    <div
      className="calculator-wrap"
      ref={wrap}
      onKeyDown={keyboard}
      onPointerDownCapture={() => {
        tabbed.current = false;
      }}
      onFocusCapture={() => setKeyboardActive(true)}
      onBlurCapture={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeyboardActive(false);
      }}
    >
      <button
        ref={toggle}
        className="calc-toggle"
        aria-expanded={open}
        aria-label="Calculator"
        title="Calculator"
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="calculator" />
      </button>
      {open && (
        <section
          className={`calculator ${keyboardActive ? 'active' : ''}`}
          aria-label="Quantitative calculator"
          ref={panel}
          tabIndex={-1}
          style={{ left: position.x, top: position.y }}
          onPointerDownCapture={e => {
            if (!(e.target as HTMLElement).closest('input,button,[data-drag]')) panel.current?.focus({ preventScroll: true });
          }}
        >
          <div
            className="calc-bar"
            data-drag=""
            role="group"
            tabIndex={0}
            aria-label="Move calculator: drag here, or use the arrow keys"
            onPointerDown={e => {
              if (!(e.target as HTMLElement).closest('button')) e.currentTarget.focus({ preventScroll: true });
              grab(e);
            }}
            onPointerMove={move}
            onPointerUp={() => {
              drag.current = null;
            }}
            onKeyDown={nudge}
          >
            <span aria-hidden="true">⠿</span>Calculator
            <button ref={dismiss} aria-label="Close Calculator" onClick={close}>
              <svg viewBox="0 0 14 14" aria-hidden="true">
                <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" fill="none" />
              </svg>
            </button>
          </div>
          <div className="calc-body">
            <output className={`calc-screen ${display.length > 13 ? 'long' : ''}`} aria-label="Calculator display">
              {calc.memory !== 0 && (
                <span className="calc-memory" role="img" aria-label="Memory in use">
                  M
                </span>
              )}
              <span className="calc-value">{display}</span>
            </output>
            {calc.error && <p role="alert">{calc.error} Press C to clear.</p>}
            <div className="calculator-keys">
              {KEYS.map(([key, kind]) => (
                <button
                  key={key}
                  type="button"
                  className={`key-${kind}`}
                  disabled={key === ')' && !hasOpenBracket(calc.expression)}
                  onClick={() => press(key)}
                >
                  {key}
                </button>
              ))}
            </div>
            <button
              ref={transfer}
              type="button"
              className="calc-transfer"
              disabled={!onTransfer || !transferText(calc)}
              onClick={() => onTransfer?.(transferText(calc))}
            >
              Transfer Display
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
