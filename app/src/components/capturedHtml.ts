/**
 * Tidies question markup so it fits the app.
 * - Some quiz diagrams are fixed-size SVGs (no viewBox, sized in points), which spill past a phone screen
 *   or stay small on a computer: each is given a viewBox and scales to its frame.
 * - Every figure (an image or an SVG) goes inside one frame as wide as the question, so figures look alike in every source.
 *   The frame is a button: clicking it opens the figure enlarged. Inside, an `art` box clips the drawing when it is nudged to the middle.
 *   Vector figures zoom to fill the frame; pictures grow to it only up to their own pixel size, because enlarging them further would blur them.
 * - A few questions carry a stray popup element (`#gtx-trans`) positioned off to the side.
 * Content with none of these is returned untouched. Unframed book images (`book-capture`) and figures inside tables are left alone.
 */
export function fitCapturedHtml(html: string): string {
  if (!/<svg\b|<img\b|gtx-trans/.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const stray of doc.querySelectorAll('#gtx-trans')) stray.remove();
  for (const figure of doc.querySelectorAll('svg, img:not(.book-capture)')) {
    if (figure.parentElement?.closest('svg, .figure-frame, td, th')) continue;
    const vector = figure.tagName.toLowerCase() === 'svg' || /\.svg(\?|$)/i.test(figure.getAttribute('src') ?? '');
    if (figure.tagName.toLowerCase() === 'svg') fitSvg(figure as SVGElement);
    const frame = doc.createElement('span');
    const art = doc.createElement('span');
    art.className = 'figure-art';
    frame.className = `figure-frame ${vector ? 'is-vector' : 'is-picture'}`;
    for (const [name, value] of [
      ['role', 'button'],
      ['tabindex', '0'],
      ['aria-label', 'Enlarge Figure'],
      ['title', 'Enlarge Figure'],
    ])
      frame.setAttribute(name, value);
    figure.replaceWith(frame);
    art.append(figure);
    frame.append(art);
  }
  return doc.body.innerHTML;
}

/** Gives an SVG without a viewBox one from its width and height, then lets it fill its frame at its own proportions. */
function fitSvg(svg: SVGElement) {
  const width = parseFloat(svg.getAttribute('width') ?? ''),
    height = parseFloat(svg.getAttribute('height') ?? '');
  if (!svg.hasAttribute('viewBox') && width > 0 && height > 0) svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  if (!svg.hasAttribute('viewBox')) return;
  svg.style.width = '100%';
  svg.style.height = 'auto';
}
