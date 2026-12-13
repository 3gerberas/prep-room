/**
 * Every route the app pushes is numbered, in the order of this session's browser history. When a route change has to be undone
 * (Back while an essay is not saved), the app steps exactly as far forward as the browser stepped back, so no history entry is added.
 * An entry the browser made on its own (a link pasted into the address bar, a changed fragment) arrives without a number; it is
 * recognised by the history growing or shrinking, and numbered on the spot as the entry after the one the app was on.
 */
const entry = () => (history.state?.n as number | undefined) ?? 0;
let here = entry(),
  length = history.length;

export function pushRoute(url: string) {
  here += 1;
  history.pushState({ n: here }, '', url);
  length = history.length;
}
/** The number of the entry the browser is on, giving a brand-new unnumbered one its place first. */
function current() {
  if (history.state?.n === undefined && history.length !== length) {
    history.replaceState({ n: here + 1 }, '');
    length = history.length;
  }
  return entry();
}
/** The browser moved to another entry and the app follows it. */
export const arrived = () => {
  here = current();
};
/** How far forward the browser must step to be back where the app is (negative: back); 0 when it is already there. */
export const stepsBack = () => here - current();
