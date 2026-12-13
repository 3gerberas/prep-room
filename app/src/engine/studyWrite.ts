/**
 * Write mode of IELTS Study (like Quizlet's Write): read a prompt, type the answer, Check. Nothing is saved.
 * Word List asks for one named form of a word (a noun, a plural, a past tense, an opposite...), Formal Words for the other side
 * of a pair, Linking Words for a word that does a job at a given level of formality.
 */
import type { GapCard } from './studyTask1';
import type { FamilyForms, Pair, WordParts } from '../content/study';
import { shuffled } from './study';

export type WriteKind =
  'noun' | 'verb' | 'adjective' | 'adverb' | 'plural' | 'past tense' | 'past participle' | '-ing form' | '-s form' | 'opposite';
export const WRITE_KINDS: readonly [WriteKind, string][] = [
  ['noun', 'Noun'],
  ['verb', 'Verb'],
  ['adjective', 'Adjective'],
  ['adverb', 'Adverb'],
  ['plural', 'Plural'],
  ['past tense', 'Past Tense'],
  ['past participle', 'Past Participle'],
  ['-ing form', '-ing Form'],
  ['-s form', '-s Form'],
  ['opposite', 'Antonym'],
];
export const DEFAULT_KINDS: readonly WriteKind[] = WRITE_KINDS.map(([k]) => k).filter(k => k !== '-s form'); // the -s form is too easy to ask by default

/** One question: the prompt, its part of speech (Word List), what to write (`ask`, its middle bold), the answers taken, and how the answer is shown. */
export type WriteQuestion = {
  key: string;
  prompt: string;
  part?: string;
  ask: [string, string, string];
  accepted: string[];
  answer: string;
  label: string;
  family?: string;
  kind?: WriteKind;
  gap?: GapCard; // Trend Words: a gap card, with its picture and sentence; the other fields stand for the summary
};

const PARTS: readonly WriteKind[] = ['noun', 'verb', 'adjective', 'adverb'];
const FORMS: readonly WriteKind[] = ['plural', 'past tense', 'past participle', '-ing form', '-s form'];
const an = (w: string) => (/^[aeiou]/.test(w) ? 'an' : 'a');
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Every question a family gives: each part of speech it has that the headword is not (any base form of it is right), then each base
 * form's plural, past tense, participle, -ing and -s forms, and each opposite. */
export function familyQuestions(head: string, f: FamilyForms): WriteQuestion[] {
  const out: WriteQuestion[] = [];
  const own = (form: string) =>
    f.rows
      .filter(r => r.items.some(i => i.form === form && !i.role))
      .map(r => r.part)
      .join(', ');
  for (const r of f.rows) {
    const bases = r.items.filter(i => !i.role).map(i => i.form);
    if (f.head.includes(r.part) || !bases.length) continue;
    out.push({
      key: `${head}:${r.part}`,
      family: head,
      kind: r.part,
      prompt: head,
      part: f.head.join(', '),
      ask: [`Write ${an(r.part)} `, r.part, ' in its family'],
      accepted: bases,
      answer: bases.join(', '),
      label: capital(r.part) + (bases.length > 1 ? 's' : ''),
    });
  }
  for (const r of f.rows)
    r.items.forEach((item, i) => {
      if (item.role === 'opposite') {
        out.push({
          key: `${head}:opposite:${item.form}`,
          family: head,
          kind: 'opposite',
          prompt: item.of!,
          part: own(item.of!) || r.part,
          ask: ['Write its ', 'antonym', ''],
          accepted: [item.form],
          answer: item.form,
          label: 'Antonym',
        });
        return;
      }
      if (item.role) return;
      const own_ = [];
      for (let k = i + 1; k < r.items.length && r.items[k].role && r.items[k].role !== 'opposite'; k++) own_.push(r.items[k]);
      for (const kind of FORMS) {
        const got = own_.filter(k => k.role === kind).map(k => k.form);
        if (got.length)
          out.push({
            key: `${head}:${kind}:${item.form}`,
            family: head,
            kind,
            prompt: item.form,
            part: r.part,
            ask: ['Write its ', kind, ''],
            accepted: got,
            answer: got.join(', '),
            label: capital(kind),
          });
      }
    });
  return out;
}

/** Each question once: a form listed under two parts (unaccompanied, an adjective and an adverb) asks the same thing twice, under one key. */
const once = (qs: WriteQuestion[]) => [...new Map(qs.map(q => [q.key, q])).values()];
export const wordQuestions = (parts: WordParts, heads: readonly string[]) =>
  heads.flatMap(h => (parts.words[h] ? once(familyQuestions(h, parts.words[h])) : []));

/** A round of Word List questions of the ticked kinds: one word at a time in a random order, its kind random, a question whose answer
 * is irregular (analysis: analyses) asked first; then round again for more. */
export function wordRound(
  all: readonly WriteQuestion[],
  kinds: readonly WriteKind[],
  parts: WordParts,
  size: number,
  random = Math.random,
): WriteQuestion[] {
  const on = all.filter(q => kinds.includes(q.kind!)),
    odd = (q: WriteQuestion) => q.accepted.some(a => parts.words[q.family!]?.irregular?.includes(a));
  const byWord = shuffled([...new Set(on.map(q => q.family!))], random).map(h => {
    const qs = shuffled(
      on.filter(q => q.family === h),
      random,
    );
    return [...qs.filter(odd), ...qs.filter(q => !odd(q))];
  });
  const out: WriteQuestion[] = [];
  for (let pass = 0; out.length < Math.min(size, on.length); pass++)
    for (const qs of byWord) if (qs[pass] && out.length < size) out.push(qs[pass]);
  return out;
}

/** Random Form: the other questions about the same word among the ticked kinds; another kind if there is one, else the same kind of another form. */
export function otherForms(all: readonly WriteQuestion[], q: WriteQuestion, kinds: readonly WriteKind[]): WriteQuestion[] {
  const same = all.filter(x => x.family === q.family && kinds.includes(x.kind!) && x.key !== q.key);
  const otherKind = same.filter(x => x.kind !== q.kind);
  return otherKind.length ? otherKind : same.filter(x => x.prompt !== q.prompt);
}

/** The choices of an answer: "a / b / c", and the file's other way, "affluent, wealthy, prosperous" (each part right, and the whole). A comma in a
 * phrase with "…" is the phrase's own ("Personally, I favour …"), and a slash or comma inside brackets belongs to a note. "etc." is no answer. */
export function choices(s: string): string[] {
  const out = s
    .split(/ \/ (?![^(]*\))/)
    .flatMap(c => [c, ...(c.includes('…') ? [] : c.split(/, (?![^(]*\))/))])
    .map(x => x.trim());
  return [...new Set(out)].filter(x => x && x !== 'etc.');
}

export const formalQuestions = (pairs: readonly Pair[], keys: readonly string[], side: 'formal' | 'informal'): WriteQuestion[] =>
  pairs.map((p, i) =>
    side === 'formal'
      ? {
          key: keys[i],
          prompt: p.informal,
          ask: ['Write a ', 'formal', ' word or phrase for it'],
          accepted: choices(p.formal),
          answer: p.formal,
          label: 'Formal',
        }
      : {
          key: keys[i],
          prompt: p.formal,
          ask: ['Write an ', 'everyday', ' word or phrase for it'],
          accepted: choices(p.informal),
          answer: p.informal,
          label: 'Everyday',
        },
  );

export const linkingQuestions = (
  table: readonly { meaning: string; levels: readonly (readonly string[])[] }[],
  levels: readonly string[],
): WriteQuestion[] =>
  table.flatMap(row =>
    row.levels
      .map((words, l) => ({
        key: `${row.meaning}:${l}`,
        prompt: row.meaning,
        ask: ['Write a ', levels[l].toLowerCase(), ' linking word for this job'] as [string, string, string],
        accepted: words.flatMap(choices),
        answer: words.join(' / '),
        label: 'Words in the Table',
      }))
      .filter(q => q.accepted.length),
  );

/** Checking: case, curly quotes, punctuation, hyphens, a leading "to" and notes in brackets do not count; spelling does. */
export const normal = (s: string) =>
  s
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^to /, '');

export function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** right; almost (a slip of a letter or two, still wrong, its letters corrected); or wrong. `near` is the accepted answer closest to it,
 * `close` whether it is near enough to correct letter by letter. */
export type Verdict = { verdict: 'right' | 'almost' | 'wrong'; near: string; close: boolean };
export function check(given: string, accepted: readonly string[]): Verdict {
  const g = normal(given),
    [best] = accepted.map(a => ({ a, d: distance(g, normal(a)) })).sort((x, y) => x.d - y.d);
  const n = normal(best.a);
  if (g && best.d === 0) return { verdict: 'right', near: best.a, close: true };
  return {
    verdict: g && best.d <= Math.max(1, Math.floor(n.length / 6)) ? 'almost' : 'wrong',
    near: best.a,
    close: !!g && best.d <= n.length / 2,
  };
}
/** The other answers that are also right, for "Also right: …": a whole list ("affluent, wealthy, prosperous") is left out when its parts are there. */
export const alsoRight = (accepted: readonly string[], near: string) =>
  accepted.filter(
    a => normal(a) !== normal(near) && !accepted.some(b => b !== a && a.includes(', ') && a.includes(b)) && !near.includes(a),
  );
export const isRight = (given: string, accepted: readonly string[]) => !!normal(given) && accepted.some(a => normal(a) === normal(given));

/** Your answer corrected letter by letter against the answer: kept letters, struck letters (`del`) and missing letters (`ins`), the wrong letter first. */
export type Mark = { text: string; kind?: 'del' | 'ins' };
export function corrected(given: string, answer: string): Mark[] {
  const a = normal(given),
    b = normal(answer);
  const L = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: Mark[] = [];
  const add = (text: string, kind?: Mark['kind']) => {
    const last = out.at(-1);
    if (last && last.kind === kind) last.text += text;
    else out.push(kind ? { text, kind } : { text });
  };
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      add(a[i]);
      i++;
      j++;
    } else if (i < a.length && (j === b.length || L[i + 1][j] >= L[i][j + 1])) {
      add(a[i], 'del');
      i++;
    } else {
      add(b[j], 'ins');
      j++;
    }
  }
  return out;
}

/** Any round but Word List's: a random `size` of the questions. */
export const round = (all: readonly WriteQuestion[], size: number, random = Math.random) => shuffled(all, random).slice(0, size);
