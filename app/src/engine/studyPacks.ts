/**
 * The Word List's Packs cards (the user, 2026-12-07): every headword's family is a pack, and each word of it a card with its own WordNet meaning in front and the word
 * (with synonyms and antonyms) behind. Spellings are American only: `usForms` respells a family's forms for Read and drops its "US" rows. Keys are `k:<headword>:<part>:<word>`.
 */
import type { FamilyForms, WordPacks } from '../content/study';
import type { GapCard } from './studyTask1';
import type { WriteQuestion } from './studyWrite';
import { partName } from './studyMeanings';

export function packGapCards(heads: string[], p: WordPacks): GapCard[] {
  return heads.flatMap(head =>
    (p.packs[head]?.cards ?? []).map<GapCard>(c => ({
      key: `k:${head}:${c.pos}:${c.w}`,
      word: c.w,
      group: partName(c.pos),
      before: '',
      after: '',
      gap: c.w,
      accepted: [c.w, ...c.also],
      others: [],
      ours: false,
      def: c.def,
      pack: { name: p.packs[head].name, syn: c.syn, ant: c.ant },
    })),
  );
}
export const packQuestions = (heads: string[], p: WordPacks): WriteQuestion[] =>
  packGapCards(heads, p).map(c => ({
    key: c.key,
    prompt: c.def!,
    ask: ['', '', ''],
    accepted: c.accepted,
    answer: c.gap,
    label: 'Answer',
    gap: c,
  }));

/** Items as units (a base form, its own forms, and the antonyms under it), the first unit (the headword) kept first and the rest in alphabetical order again after respelling. */
function sorted(items: FamilyForms['rows'][number]['items'], head: string) {
  const units: (typeof items)[] = [];
  for (const i of items)
    if (!i.role || !units.length) units.push([i]);
    else units.at(-1)!.push(i);
  const first = units[0]?.[0].form === head ? units.shift() : undefined,
    rest = units;
  return [...(first ?? []), ...rest.sort((a, b) => a[0].form.localeCompare(b[0].form)).flat()];
}

/** A family's forms in American spelling: British forms respelled, "US" and other-spelling rows dropped, a form the respelling makes twice kept once. */
export function usForms(forms: FamilyForms | undefined, us: Record<string, string> | undefined, head: string): FamilyForms | undefined {
  if (!forms || !us) return forms && { ...forms, other: undefined };
  const rows = forms.rows.map(r => {
    const seen = new Set<string>();
    return {
      ...r,
      items: sorted(
        r.items
          .map(i => ({ ...i, form: us[`${r.part}:${i.form}`] ?? i.form, ...(i.of ? { of: us[`${r.part}:${i.of}`] ?? i.of } : {}) }))
          .filter(i => !seen.has(`${i.form}|${i.role}`) && !!seen.add(`${i.form}|${i.role}`)),
        head,
      ),
    };
  });
  return { ...forms, rows, other: undefined };
}
export const usName = (head: string, p: WordPacks) => p.packs[head]?.name ?? head;
