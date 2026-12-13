"""Sorts each Word List family into parts of speech and marks its irregular forms, for the Study cards and Read list.

The Academic Word List gives no parts of speech, so they come from WordNet (Princeton's free dictionary, through NLTK), then from
spelling rules for the forms WordNet lacks, then from the hand corrections in `word-parts-fixes.json` (each with why). A form goes
under every part WordNet gives it ("analyses": noun and verb). A form is irregular when WordNet's exception lists derive it from a
word of its family and the regular endings do not (sought, underwent, phenomena, hypotheses).

Run from the workspace root (it needs NLTK, so it runs through uv):
    uv run --with nltk python tools/data/build_study_parts.py [--report]
It writes `content/ielts-study/writing/task-2/word-parts.json`; `--report` prints every form with its parts and where they came from.
Each family is then sorted into forms by `study_forms.py` (its base forms with their -s form, past tense, -ing form or plural, opposites
and other spellings), for the cards and Write; a `role` fix ([[role, base form]]) corrects one form's sorting. `--forms` prints them.
"""
import json, re, sys
from pathlib import Path

from nltk.corpus import wordnet as wn

from study_forms import classify

DIR = Path(__file__).resolve().parents[2] / 'content/ielts-study/writing/task-2'
PARTS = {'v': 'verb', 'n': 'noun', 'a': 'adjective', 'r': 'adverb'}
ORDER = list(PARTS.values())
NEGATIVE = ('un', 'non', 'in', 'im', 'il', 'ir', 'dis', 'mis')
PREFIXES = NEGATIVE + ('re', 'over', 'under', 'pre', 'post', 'inter', 'counter', 'sub', 'super', 'co', 'de', 'semi', 'self-')
SUFFIXES = [('ly', 'adverb'), ('wise', 'adverb'), ('acy', 'noun'), ('cy', 'noun'), ('ure', 'noun'), ('ures', 'noun'), ('age', 'noun'),
            ('tion', 'noun'), ('tions', 'noun'), ('sion', 'noun'), ('sions', 'noun'), ('ment', 'noun'), ('ments', 'noun'), ('ness', 'noun'),
            ('ity', 'noun'), ('ities', 'noun'), ('ance', 'noun'), ('ances', 'noun'), ('ence', 'noun'), ('ences', 'noun'), ('ism', 'noun'),
            ('ist', 'noun'), ('ists', 'noun'), ('ship', 'noun'), ('er', 'noun'), ('ers', 'noun'), ('or', 'noun'), ('ors', 'noun'),
            ('able', 'adjective'), ('ible', 'adjective'), ('al', 'adjective'), ('ive', 'adjective'), ('ous', 'adjective'), ('ic', 'adjective'),
            ('ical', 'adjective'), ('ful', 'adjective'), ('less', 'adjective'), ('ary', 'adjective'),
            ('ise', 'verb'), ('ize', 'verb'), ('ises', 'verb'), ('izes', 'verb'), ('ised', 'verb'), ('ized', 'verb'), ('ising', 'verb'), ('izing', 'verb')]


def wordnet(form):
    return [PARTS[p] for p in 'vnar' if wn.morphy(form, p)]


def by_rule(form):
    """Parts for a form WordNet lacks: a negative prefix on a participle makes an adjective (unassessed); another prefix keeps the
    stem's parts (reassessing); else the ending decides."""
    for pre in PREFIXES:
        stem = form[len(pre):].lstrip('-')
        if form.startswith(pre) and len(stem) > 3 and wordnet(stem):
            if pre in NEGATIVE and re.search(r'(ed|ing)$', form): return ['adjective']
            return wordnet(stem)
    for end, part in sorted(SUFFIXES, key=lambda s: -len(s[0])):
        if form.endswith(end): return [part]
    return []


def regular(form, base):
    """True when `form` is `base` (or a hyphenated spelling of it) with a regular ending (s, es, ies, ed, d, ied, ing, a doubled last consonant, ie to ying)."""
    form = form.replace('-', '')
    stems = {base, base[:-1], base + base[-1:], base + 'k', base[:-2] + 'y'}
    ends = ('', 's', 'es', 'ies', 'ed', 'd', 'ied', 'ing')
    return any(form == s + e for s in stems for e in ends)


def irregular(form, family):
    for p in 'nv':
        base = wn._exception_map[p].get(form)
        if base and any(b in family for b in base) and not any(regular(form, b) for b in base if b in family): return True
    return False


def forms_text(word, head, rows, other):
    tag = lambda i: i['form'] + (f" [{i['role']}{' of ' + i['of'] if 'of' in i else ''}]" if 'role' in i else '')
    return '\n'.join([f"{word} ({', '.join(head)})"] + [f"    {r['part']:10} {', '.join(map(tag, r['items']))}" for r in rows] + ([f"    {'other':10} {', '.join(map(tag, other))}"] if other else []))


def build(report, forms_report=False):
    words = json.loads((DIR / 'words.json').read_text())
    fixes = json.loads((DIR / 'word-parts-fixes.json').read_text())['fixes']
    fixed = {(f['word'], f['form']): f for f in fixes}
    out, lines, used, missing, lines_forms = {}, [], set(), [], []
    for s in words['sublists']:
        for w in s['words']:
            family, parts, bold, roles = {w['word'], *w['family']}, {p: [] for p in ORDER}, [], {}
            for form in w['family']:
                got, how = wordnet(form), 'wordnet'
                if not got: got, how = by_rule(form), 'rule'
                fix = fixed.get((w['word'], form))
                if fix and 'parts' in fix: got, how = fix['parts'], 'fixed'; used.add((w['word'], form))
                odd = irregular(form, family)
                if fix and 'irregular' in fix: odd = fix['irregular']; used.add((w['word'], form))
                if fix and 'role' in fix: roles[form] = [tuple(r) for r in fix['role']]; used.add((w['word'], form))
                if not got: missing.append(f'{form} ({w["word"]})'); continue
                for p in got: parts[p].append(form)
                if odd: bold.append(form)
                lines.append(f"{w['word']:16} {form:22} {'/'.join(got):24} {how}{'  IRREGULAR' if odd else ''}")
            kept = {p: sorted(f) for p, f in parts.items() if f}   # alphabetical in each part (the file's own order is not)
            head_fix = fixed.get((w['word'], w['word']), {})
            own = head_fix.get('head')
            if 'role' in head_fix: roles[w['word']] = [tuple(r) for r in head_fix['role']]
            if head_fix: used.add((w['word'], w['word']))
            head, rows, other = classify(w['word'], kept, roles, own)
            shown = {i['form'] for r in rows for i in r['items']} | {o['form'] for o in other}
            if set(w['family']) - shown: missing.append(f"{w['word']}: not sorted into forms: {sorted(set(w['family']) - shown)}")
            out[w['word']] = {'parts': kept, **({'irregular': sorted(bold)} if bold else {}), 'head': head, 'rows': rows, **({'other': other} if other else {})}
            if forms_report: lines_forms.append(forms_text(w['word'], head, rows, other))
    if missing: sys.exit(f'no part for: {", ".join(missing)}')
    stale = set(fixed) - used
    if stale: sys.exit(f'fixes that match no form: {sorted(stale)}')
    (DIR / 'word-parts.json').write_text(json.dumps({
        'source': 'Parts of speech from WordNet 3.0 (Princeton), spelling rules for the forms it lacks, and the hand fixes in word-parts-fixes.json; made by tools/data/build_study_parts.py; each family sorted into forms (base forms, -s form, past tense, -ing form, plural, opposites, other spellings) by tools/data/study_forms.py. Not in the Academic Word List.',
        'words': out}, indent=1, ensure_ascii=False) + '\n')
    if report: print('\n'.join(lines))
    if forms_report: print('\n'.join(lines_forms))
    print(f"{len(out)} headwords, {len(lines)} forms, {sum(l.endswith('rule') for l in lines)} by rule, {len(used)} fixed, {sum('IRREGULAR' in l for l in lines)} irregular", file=sys.stderr)


build('--report' in sys.argv, '--forms' in sys.argv)
