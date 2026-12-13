import type { Span } from '../content/types';
import { trimSpan } from '../engine/highlights';

/** The words of a region: text inside rich content, leaving out formulas and printed line numbers. Offsets in saved highlights count these characters. */
function textNodes(root: Element): Text[] {
  const found: Text[] = [],
    walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = (node as Text).parentElement;
    if (parent?.closest('.rich') && !parent.closest('math, script, style, .line-no')) found.push(node as Text);
  }
  return found;
}
export const regionText = (root: Element) =>
  textNodes(root)
    .map(n => n.data)
    .join('');

/** Removes everything `paint` added, leaving the original text. */
export function unpaint(root: Element) {
  for (const el of root.querySelectorAll('[data-paint]')) {
    const parent = el.parentNode!;
    el.replaceWith(...el.childNodes);
    parent.normalize();
  }
}

/** Wraps each span in `<tag class=...>`. Spans must be sorted and apart. */
export function paint(root: Element, spans: Span[], tag: 'mark' | 'span', className: string) {
  const pieces: { node: Text; from: number; to: number }[] = [];
  let at = 0;
  for (const node of textNodes(root)) {
    for (const [s, e] of spans) {
      const from = Math.max(s, at) - at,
        to = Math.min(e, at + node.length) - at;
      if (to > from) pieces.push({ node, from, to });
    }
    at += node.length;
  }
  for (const { node, from, to } of pieces.reverse()) {
    // last first, so earlier offsets in a node stay true
    const range = document.createRange(),
      wrapper = document.createElement(tag);
    wrapper.className = className;
    wrapper.dataset.paint = '';
    range.setStart(node, from);
    range.setEnd(node, to);
    range.surroundContents(wrapper);
  }
}

/** What the user has selected inside the region, as a trimmed character range. Null when nothing useful is selected. */
export function selectedSpan(root: Element): Span | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  let at = 0,
    lo = Infinity,
    hi = -1;
  for (const node of textNodes(root)) {
    if (range.intersectsNode(node)) {
      const from = node === range.startContainer ? range.startOffset : 0,
        to = node === range.endContainer ? range.endOffset : node.length;
      if (to > from) {
        lo = Math.min(lo, at + from);
        hi = Math.max(hi, at + to);
      }
    }
    at += node.length;
  }
  return hi > lo ? trimSpan(regionText(root), lo, hi) : null;
}
