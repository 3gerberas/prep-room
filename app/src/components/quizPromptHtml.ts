/** Remove copied white text-paper decoration without changing content or meaningful color. */
export function quizPromptHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const span of doc.querySelectorAll<HTMLSpanElement>('span[style]')) {
    if (span.closest('svg, math, mark')) continue;
    const style = span.style;
    if (style.backgroundColor !== 'rgb(255, 255, 255)' || (style.backgroundImage && style.backgroundImage !== 'none')) continue;
    style.removeProperty('background-color');
    if (['rgb(13, 13, 13)', 'rgb(0, 0, 0)'].includes(style.color)) style.removeProperty('color');
  }
  return doc.body.innerHTML;
}
