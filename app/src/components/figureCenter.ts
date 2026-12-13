/**
 * Centers each figure's drawing inside its frame.
 * The source drawings were laid out on larger canvases, so the marks often sit off to one side. The white space around
 * the marks is measured once per drawing, then the drawing is nudged so the gaps left and right (and above and below) are equal.
 */

/** White space on each side of a drawing, as a fraction of its width (left, right) or height (top, bottom). */
export interface Gaps {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
interface Size {
  width: number;
  height: number;
}

const SAMPLE_WIDTH = 480,
  PALE = 235;
const measured = new Map<string, Gaps | null>();
const known = new WeakMap<Element, { gaps: Gaps; aspect: number }>();

/** The gaps around the marks in an RGBA bitmap drawn on white; null when there are no marks. */
export function gapsOf(rgba: Uint8ClampedArray, width: number, height: number): Gaps | null {
  let left = width,
    right = -1,
    top = height,
    bottom = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      if (0.299 * rgba[at] + 0.587 * rgba[at + 1] + 0.114 * rgba[at + 2] >= PALE) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  if (right < 0) return null;
  return { left: left / width, right: (width - 1 - right) / width, top: top / height, bottom: (height - 1 - bottom) / height };
}

/** The size a drawing of this width-to-height ratio takes when fitted inside a box without stretching. */
export function shownSize(box: Size, aspect: number): Size {
  const width = Math.min(box.width, box.height * aspect);
  return { width, height: width / aspect };
}

/** How far to move the drawing, in pixels, to put equal white space on both sides and above and below. */
export function centeringShift(gaps: Gaps, shown: Size): { x: number; y: number } {
  return { x: ((gaps.right - gaps.left) / 2) * shown.width, y: ((gaps.bottom - gaps.top) / 2) * shown.height };
}

type Figure = HTMLImageElement | SVGSVGElement;
const isImage = (figure: Element): figure is HTMLImageElement => figure.tagName.toLowerCase() === 'img';

/** Width over height of the drawing itself, whatever box it is shown in. */
export function aspectOf(figure: Figure): number {
  if (isImage(figure)) return figure.naturalWidth / figure.naturalHeight;
  const [, , width, height] = (figure.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  return width > 0 && height > 0 ? width / height : figure.getBoundingClientRect().width / figure.getBoundingClientRect().height;
}

const whenLoaded = (image: HTMLImageElement) =>
  image.complete
    ? Promise.resolve()
    : new Promise<void>(done => {
        image.addEventListener('load', () => done(), { once: true });
        image.addEventListener('error', () => done(), { once: true });
      });

/** The drawing as an image the browser can paint to a canvas: the picture itself, or a copy of the inline SVG. */
async function paintable(figure: Figure): Promise<{ source: CanvasImageSource; key: string } | null> {
  if (isImage(figure)) {
    await whenLoaded(figure);
    return figure.naturalWidth ? { source: figure, key: figure.currentSrc || figure.src } : null;
  }
  const copy = figure.cloneNode(true) as SVGSVGElement,
    aspect = aspectOf(figure);
  copy.removeAttribute('style');
  copy.setAttribute('width', String(SAMPLE_WIDTH));
  copy.setAttribute('height', String(Math.round(SAMPLE_WIDTH / aspect)));
  const markup = new XMLSerializer().serializeToString(copy),
    image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  await whenLoaded(image);
  return image.naturalWidth ? { source: image, key: markup } : null;
}

async function gapsFor(figure: Figure): Promise<Gaps | null> {
  const art = await paintable(figure);
  if (!art) return null;
  if (measured.has(art.key)) return measured.get(art.key)!;
  const aspect = aspectOf(figure),
    width = Math.min(SAMPLE_WIDTH, isImage(figure) ? figure.naturalWidth : SAMPLE_WIDTH),
    height = Math.max(1, Math.round(width / aspect));
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d', { willReadFrequently: true });
  canvas.width = width;
  canvas.height = height;
  if (!context) return null;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(art.source, 0, 0, width, height);
  const gaps = gapsOf(context.getImageData(0, 0, width, height).data, width, height);
  measured.set(art.key, gaps);
  return gaps;
}

/** Moves the drawing to the middle of its frame, using what was measured; safe to call again when the frame is resized. */
function place(figure: Figure) {
  const found = known.get(figure);
  if (!found) return;
  const shown = shownSize(figure.getBoundingClientRect(), found.aspect),
    { x, y } = centeringShift(found.gaps, shown);
  figure.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
}

/** Centers the figure in every `frames` box (a figure frame by default) under `root`. Returns a function that stops watching for resizes. */
export function centerFigures(root: HTMLElement, frames = '.figure-frame'): () => void {
  const watcher = new ResizeObserver(entries => entries.forEach(entry => place(entry.target as Figure)));
  const done = [...root.querySelectorAll<HTMLElement>(frames)].map(async frame => {
    const figure = frame.querySelector<Figure>('img, svg');
    try {
      const gaps = figure && (await gapsFor(figure));
      if (figure && gaps) {
        known.set(figure, { gaps, aspect: aspectOf(figure) });
        place(figure);
        watcher.observe(figure);
      }
    } finally {
      frame.dataset.placed = 'true';
    }
  });
  void Promise.all(done);
  return () => watcher.disconnect();
}
