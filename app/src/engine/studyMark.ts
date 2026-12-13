/**
 * The word an example sentence shows, found in it and marked in bold italic (the user, 2026-12-07: "for all examples across the Study panel, highlight in bold and
 * italic the word of that example"). The sheets name the word ("a rise (of)", "Gives / provides data on", "as far as … is concerned") and the sentence uses it in
 * some form ("rises", "rose"), so the word is looked for by its stem and its irregular forms. The result is a line for `Inline` (`StudyText.tsx`): the word between *** ***.
 */
const IRREGULAR: Record<string, string[]> = {
  rise: ['rose', 'risen'],
  fall: ['fell', 'fallen'],
  grow: ['grew', 'grown'],
  go: ['went', 'gone'],
  shoot: ['shot'],
  dive: ['dove'],
  shrink: ['shrank', 'shrunk'],
  sink: ['sank', 'sunk'],
  leap: ['leapt'],
  undergo: ['underwent', 'undergone'],
  hold: ['held'],
  stand: ['stood'],
};
const ARTICLE = /^(?:a|an|the|to)\s+/i;
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The alternatives a sheet writes a word as: "a rise (of)" is "a rise"; "Gives / provides data on" is "gives data on" or "provides data on". */
export function spellings(word: string): string[] {
  const bare = word
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const joined = /^([\w-]+) \/ ([\w-]+)( .+)$/.exec(bare);
  return joined ? [`${joined[1]}${joined[3]}`, `${joined[2]}${joined[3]}`] : bare.split(/\s+\/\s+/);
}

/** One word of a phrase as a pattern: its stem and any ending ("rise" is rise, rises, rising), and its irregular forms ("rose"). */
function token(t: string): string {
  const lower = t.toLowerCase(),
    forms = IRREGULAR[lower] ?? [];
  if (lower.length < 4) return `(?:${[`${lower}${lower.at(-1)}?(?:s|es|ed|ing)?`, ...forms].join('|')})`; // the last letter doubles: dip, dipped
  const stem = lower.replace(/(?:ies|es|s|e|y)$/, '');
  return `(?:${[`${escaped(stem.length >= 3 ? stem : lower)}[a-z]*`, ...forms].join('|')})`;
}
const phrase = (p: string) => new RegExp(`(?<![A-Za-z])${p.trim().split(/\s+/).map(token).join('[\\s-]+')}(?![A-Za-z])`, 'i');

type Hit = { at: number; text: string };
/** The first stretch of the sentence that shows the whole phrase, or the phrase without its article or "to". */
function strict(sentence: string, p: string): Hit | null {
  for (const t of [p, p.replace(ARTICLE, '')]) {
    const m = t.length > 1 ? phrase(t).exec(sentence) : null;
    if (m) return { at: m.index, text: m[0] };
  }
  return null;
}
const content = (p: string) =>
  p
    .replace(ARTICLE, '')
    .split(/\s+/)
    .filter(t => t.length > 3);

/**
 * The sentence with the stretch that shows one of `words` between *** ***; unchanged when it shows none. The whole phrase of the first word that appears whole is
 * marked (a word with a gap, "as far as … is concerned", marks each of its parts); failing that, the parts that appear and the content words of those that do not.
 */
export function emphasisOf(sentence: string, words: string[]): string {
  const options = words.flatMap(w =>
    spellings(w).map(s =>
      s
        .split('…')
        .map(x => x.trim())
        .filter(Boolean),
    ),
  );
  let hits: (Hit | null)[] = [];
  for (const parts of options) {
    const found = parts.map(p => strict(sentence, p));
    if (found.length && found.every(Boolean)) {
      hits = found;
      break;
    }
  }
  if (!hits.length) hits = options.flatMap(parts => parts.flatMap(p => strict(sentence, p) ?? content(p).map(t => strict(sentence, t))));
  const spans: Hit[] = [];
  for (const h of hits.filter((x): x is Hit => !!x).sort((x, y) => x.at - y.at)) {
    const last = spans.at(-1);
    if (!last) spans.push({ ...h });
    else if (h.at < last.at + last.text.length)
      continue; // inside the one before
    else if (/^\s*$/.test(sentence.slice(last.at + last.text.length, h.at)))
      last.text = sentence.slice(last.at, h.at + h.text.length); // side by side: one stretch
    else spans.push({ ...h });
  }
  let out = sentence;
  for (const h of spans.reverse()) out = `${out.slice(0, h.at)}***${h.text}***${out.slice(h.at + h.text.length)}`;
  return out;
}
export const emphasis = (sentence: string, word: string) => emphasisOf(sentence, [word]);
export const showsWord = (sentence: string, word: string) => emphasis(sentence, word) !== sentence;

/** Prepositions, for the lines that teach them: the stretches of a sentence that are one of these words. */
const PREPOSITIONS = ['between', 'from', 'next to', 'beside', 'by', 'at', 'in', 'on', 'of', 'to'];
export const emphasisPrepositions = (sentence: string) =>
  sentence.replace(new RegExp(`(?<![A-Za-z])(${PREPOSITIONS.join('|')})(?![A-Za-z])`, 'gi'), '***$1***');
