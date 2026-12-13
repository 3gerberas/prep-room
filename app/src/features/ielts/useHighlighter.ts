import React, { useEffect, useLayoutEffect, useRef } from 'react';
import type { Span } from '../../content/types';
import { toggleAcross, trimSpan } from '../../engine/highlights';

// The GRE highlighter for the IELTS screens. A region is an element with `data-hl="<key>"` (a passage paragraph, a question group); offsets count its text.
// The GRE draws by wrapping the words in <mark>, which would break text React keeps changing (gaps, choices, drop-downs), so these are drawn over the
// page with the browser's highlight registry (`::highlight(user-hl)` in styles/ielts.css) and nothing in the page is changed.

/** Words that come and go while the page is open (a drop-down's choice, the book's answer after submitting): never counted or highlighted. */
const CHANGING = '.match-pick, .ielts-key, .sr-only';

function textNodes(region: Element): Text[] {
  const found: Text[] = [],
    walker = document.createTreeWalker(region, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (!(node as Text).parentElement!.closest(CHANGING)) found.push(node as Text);
  return found;
}

/** The ranges of the page that a region's saved spans cover. */
function rangesOf(region: Element, spans: Span[]): Range[] {
  const found: Range[] = [];
  let at = 0;
  for (const node of textNodes(region)) {
    for (const [s, e] of spans) {
      const from = Math.max(s, at) - at,
        to = Math.min(e, at + node.length) - at;
      if (to > from) {
        const range = document.createRange();
        range.setStart(node, from);
        range.setEnd(node, to);
        found.push(range);
      }
    }
    at += node.length;
  }
  return found;
}

const textOf = (region: Element) =>
  textNodes(region)
    .map(n => n.data)
    .join('');
/** Spans without the spaces at their ends: removing a word must not leave a yellow space behind. */
const tidy = (region: Element, spans: Span[]) =>
  spans.flatMap(([s, e]) => {
    const kept = trimSpan(textOf(region), s, e);
    return kept ? [kept] : [];
  });

/** The part of a selection that falls inside a region, without the spaces at its ends. */
function selectedIn(region: Element, selected: Range): Span | null {
  let at = 0,
    lo = Infinity,
    hi = -1;
  for (const node of textNodes(region)) {
    if (selected.intersectsNode(node)) {
      const from = node === selected.startContainer ? selected.startOffset : 0,
        to = node === selected.endContainer ? selected.endOffset : node.length;
      if (to > from) {
        lo = Math.min(lo, at + from);
        hi = Math.max(hi, at + to);
      }
    }
    at += node.length;
  }
  return hi > lo ? trimSpan(textOf(region), lo, hi) : null;
}

const regions = (root: Element) => [...root.querySelectorAll<HTMLElement>('[data-hl]')];

/**
 * Draws the saved highlights and turns a mouse selection into one; selecting highlighted words again removes them. Put the returned handlers on the element
 * that holds the regions. Selecting is not answering: a choice the selection would have ticked stays as it was (`keepAnswers` returns the way to put the
 * answers back after a double click), and an answer box you were typing in gets the focus back.
 */
export function useHighlighter(
  marks: Record<string, Span[]>,
  editable: boolean,
  onChange: (marks: Record<string, Span[]>) => void,
  keepAnswers: () => () => void,
) {
  const root = useRef<HTMLDivElement>(null),
    latest = useRef(marks);
  latest.current = marks;
  const before = useRef<{ box: HTMLElement | null; restore: () => void; clicks: number }>({
      box: null,
      restore: () => undefined,
      clicks: 1,
    }),
    made = useRef(false);
  useLayoutEffect(() => {
    CSS.highlights.set('user-hl', new Highlight(...regions(root.current!).flatMap(el => rangesOf(el, marks[el.dataset.hl!] ?? []))));
  });
  useEffect(
    () => () => {
      CSS.highlights.delete('user-hl');
    },
    [],
  );

  const onMouseDown = (e: React.MouseEvent) => {
    before.current.clicks = e.detail;
    if (e.detail === 1)
      before.current = {
        box:
          (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('input:not([type="radio"]):not([type="checkbox"])') ?? null,
        restore: keepAnswers(),
        clicks: 1,
      };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (!editable || e.button !== 0) return;
    const target = e.target as HTMLElement;
    document.addEventListener(
      'pointerup',
      () => {
        const selection = getSelection();
        if (!selection || selection.isCollapsed || !selection.rangeCount) return;
        const range = selection.getRangeAt(0);
        const picked = regions(root.current!).flatMap(el => {
          const span = selectedIn(el, range);
          return span ? [[el.dataset.hl!, span] as [string, Span]] : [];
        });
        if (!picked.length) return;
        selection.removeAllRanges();
        made.current = true;
        setTimeout(() => {
          made.current = false;
        }); // only the click that ends this selection is swallowed
        if (before.current.clicks > 1 && target.closest('label')) before.current.restore(); // the first click of a double click has already ticked the choice
        const next = toggleAcross(latest.current, picked);
        for (const el of regions(root.current!)) {
          const spans = next[el.dataset.hl!];
          if (!spans) continue;
          const kept = tidy(el, spans);
          if (kept.length) next[el.dataset.hl!] = kept;
          else delete next[el.dataset.hl!];
        }
        onChange(next);
        before.current.box?.focus({ preventScroll: true });
      },
      { once: true },
    );
  };
  const onClickCapture = (e: React.MouseEvent) => {
    if (made.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  return { ref: root, onMouseDown, onPointerDown, onClickCapture };
}
