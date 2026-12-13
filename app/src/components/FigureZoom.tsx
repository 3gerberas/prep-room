import React from 'react';
import { createPortal } from 'react-dom';
import { centerFigures } from './figureCenter';

/** Each step multiplies the size that fits the screen. */
export const ZOOM_LEVELS = [1, 1.5, 2, 3, 4, 6];

export const nextStep = (step: number, direction: 1 | -1) => Math.min(ZOOM_LEVELS.length - 1, Math.max(0, step + direction));

/**
 * A figure shown large in a window of its own. It opens fitted to the screen (on a phone, a drawing opens at `startStep`, large enough to read its labels); zoom in to read small labels, then scroll
 * or (with a mouse) drag to look around. Escape, the Close button or a click outside closes it.
 */
export function FigureZoom({
  html,
  aspect,
  startStep = 0,
  onClose,
}: {
  html: string;
  aspect: number;
  startStep?: number;
  onClose: () => void;
}) {
  const dialog = React.useRef<HTMLDialogElement>(null),
    stage = React.useRef<HTMLDivElement>(null),
    drag = React.useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [step, setStep] = React.useState(startStep),
    middle = React.useRef({ x: 0.5, y: 0.5 });

  React.useEffect(() => (stage.current ? centerFigures(stage.current, '.zoom-art') : undefined), [html]);
  /** Zoom around the middle of what is on screen, so the picture does not jump to its left edge. */
  const lookAtMiddle = () => {
    const s = stage.current;
    if (!s) return;
    s.scrollLeft = middle.current.x * s.scrollWidth - s.clientWidth / 2;
    s.scrollTop = middle.current.y * s.scrollHeight - s.clientHeight / 2;
  };
  React.useLayoutEffect(lookAtMiddle, [step]);
  React.useEffect(() => {
    if (dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      lookAtMiddle();
    }
  }, []); // the window has a size only once it is shown
  const goTo = (next: (s: number) => number) => {
    const s = stage.current;
    if (s)
      middle.current = { x: (s.scrollLeft + s.clientWidth / 2) / s.scrollWidth, y: (s.scrollTop + s.clientHeight / 2) / s.scrollHeight };
    setStep(next);
  };
  const zoom = (direction: 1 | -1) => goTo(s => nextStep(s, direction));

  function onKeyDown(e: React.KeyboardEvent) {
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey || e.altKey) return; // Command-plus and the like are the browser's page zoom, not the diagram's
    if (e.key === '+' || e.key === '=') zoom(1);
    else if (e.key === '-') zoom(-1);
    else if (e.key === '0') goTo(() => 0);
  }
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    if (e.pointerType !== 'mouse' || !stage.current) return;
    drag.current = { x: e.clientX, y: e.clientY, left: stage.current.scrollLeft, top: stage.current.scrollTop };
    stage.current.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current || !stage.current) return;
    stage.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
    stage.current.scrollTop = drag.current.top - (e.clientY - drag.current.y);
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="figure-zoom"
      aria-label="Enlarged Figure"
      onClose={onClose}
      onKeyDown={onKeyDown}
      onPointerDown={e => e.stopPropagation()}
      onClick={e => {
        e.stopPropagation();
        if (e.target === dialog.current) onClose();
      }}
    >
      <div className="zoom-bar">
        <button type="button" aria-label="Zoom Out" disabled={step === 0} onClick={() => zoom(-1)}>
          −
        </button>
        <button type="button" className="zoom-level" aria-label="Fit to Screen" disabled={step === 0} onClick={() => goTo(() => 0)}>
          {Math.round(ZOOM_LEVELS[step] * 100)}%
        </button>
        <button type="button" aria-label="Zoom In" disabled={step === ZOOM_LEVELS.length - 1} onClick={() => zoom(1)}>
          +
        </button>
        <button type="button" className="primary zoom-close" onClick={onClose}>
          Close
        </button>
      </div>
      <div
        ref={stage}
        className={`zoom-stage ${step > 0 ? 'can-pan' : ''}`}
        tabIndex={0}
        aria-label="Figure, scroll to look around"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <div
          className="zoom-art"
          style={{ '--aspect': aspect, '--level': ZOOM_LEVELS[step] } as React.CSSProperties}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </dialog>,
    document.body,
  );
}
