/**
 * Keeps formulas inside their column.
 * A formula inside a line of text stays plain inline math, so every browser puts it on the text baseline (see the math rules in desk.css).
 * One that is too wide for its column cannot wrap: it is shown on its own line as a scroll box (`display="block"`), so the page never scrolls sideways.
 * WebKit sizes a block formula to its content whatever max-width says, so every block formula sits inside a `.math-scroll` box that does the scrolling.
 */
const isInline = (math: Element) => math.getAttribute('display') !== 'block' && !math.parentElement?.closest('math');
const isBoxed = (math: Element) => !!math.parentElement?.classList.contains('math-scroll');
const SIDEWAYS_STEP = 40;
/** Left and right arrows scroll a formula that is too wide, until it reaches its end; there they go on to move between questions. WebKit does not scroll a focused box by itself. */
function scrollSideways(e: KeyboardEvent) {
  if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const holder = e.currentTarget as HTMLElement,
    direction = e.key === 'ArrowRight' ? 1 : -1;
  const scroller = [(e.target as Element).closest('math') as HTMLElement | null, holder].find(
    el => el && el.scrollWidth > el.clientWidth + 1,
  );
  if (!scroller) return;
  const atEnd = direction > 0 ? scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 1 : scroller.scrollLeft <= 0;
  if (atEnd) return;
  e.preventDefault();
  scroller.scrollBy({ left: direction * SIDEWAYS_STEP });
}
function box(math: Element) {
  if (isBoxed(math)) return;
  const holder = document.createElement('span');
  holder.className = 'math-scroll';
  holder.addEventListener('keydown', scrollSideways);
  math.replaceWith(holder);
  holder.append(math);
}
/** A box that really scrolls is a stop for the Tab key, so the rest of the formula can be reached from the keyboard. */
function reachable(holder: HTMLElement) {
  if (holder.scrollWidth > holder.clientWidth + 1) {
    holder.tabIndex = 0;
    holder.setAttribute('role', 'group');
    holder.setAttribute('aria-label', 'Formula, scrolls sideways');
  } else {
    holder.removeAttribute('tabindex');
    holder.removeAttribute('role');
    holder.removeAttribute('aria-label');
  }
}
const unbox = (math: Element) => {
  if (isBoxed(math)) math.parentElement!.replaceWith(math);
};

/** Fits every formula under `root` to its width now, and again whenever the width changes. Returns a function that stops watching. */
export function fitMath(root: HTMLElement): () => void {
  const all = [...root.querySelectorAll<HTMLElement>('math')].filter(m => !m.parentElement?.closest('math'));
  const formulas = all.filter(isInline);
  all.filter(m => !isInline(m)).forEach(box); // a formula the data already puts on its own line
  if (!all.length) return () => undefined;
  let width = -1;
  const fit = () => {
    if (root.clientWidth === width) return;
    width = root.clientWidth;
    for (const math of formulas) {
      math.removeAttribute('display');
      unbox(math);
      if (math.getBoundingClientRect().width > width) {
        math.setAttribute('display', 'block');
        box(math);
      }
    }
    root.querySelectorAll<HTMLElement>('.math-scroll').forEach(reachable);
  };
  fit();
  const watcher = new ResizeObserver(fit);
  watcher.observe(root);
  return () => watcher.disconnect();
}
