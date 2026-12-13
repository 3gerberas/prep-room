/**
 * The title a section shows inside its own source: the title without the source prefix.
 * "ETS Quant · Arithmetic" in the source "ETS Quant Book" becomes "Arithmetic". A prefix is a leading
 * segment (before " · ") that the source label starts with; other titles are kept as they are.
 */
export function sectionLabel(title: string | undefined, sourceLabel: string, fallback: string): string {
  if (!title) return fallback;
  const [head, ...rest] = title.split(' · ');
  return plainArea(rest.length && sourceLabel.startsWith(head) ? rest.join(' · ') : title);
}
/** "Practice Test 1 · Quant 1" shows the area by its full name. A product name such as "Quant Flashcards" is left alone. */
const plainArea = (title: string) => title.replace(/(^| · )Quant(?= \d)/, '$1Quantitative');

/** A quiz number followed by one lowercase letter ("#1a") is shown with a capital ("#1A"). The data files are not changed. */
export const capitalizeQuizLetter = (title: string) =>
  title.replace(/(#\d+)([a-z])(?![A-Za-z0-9])/g, (_, number: string, letter: string) => number + letter.toUpperCase());

/** "(words 1-40)" in a module quiz title is shown in Title Case: "(Words 1-40)". The data files are not changed. */
export const capitalizeWords = (title: string) => title.replace(/\(words (?=\d)/g, '(Words ');

/** Every display fix to a section title, applied when the library is built. */
export const tidyTitle = (title: string) => capitalizeWords(capitalizeQuizLetter(title));
