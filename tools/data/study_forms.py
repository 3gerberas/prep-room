"""Sorts one Word List family into forms, for the Study cards and Write: under each part of speech, each base form followed by its
-s form, past tense, past participle and -ing form (a verb) or its plural (a noun); opposites (un-, in-, il-, im-, ir-, dis-, non-)
named with the word they are the opposite of; and other spellings (US, hyphenated) apart.

Used by `build_study_parts.py`. The rules read the family's own words: regular endings, WordNet's lists of irregular forms, the
prefixes, and the US spellings -ize, -yze and -or. Hand corrections are the `role` fixes in `word-parts-fixes.json`.
"""
from nltk.corpus import wordnet as wn

ORDER = ['verb', 'noun', 'adjective', 'adverb']
NEGATIVE = ('non-', 'non', 'un', 'in', 'im', 'il', 'ir', 'dis')
INFLECT = {'verb': ['-s form', 'past tense', 'past participle', '-ing form'], 'noun': ['plural']}
NAMES = {'v': 'verb', 'n': 'noun', 'a': 'adjective', 'r': 'adverb'}


def head_parts(head):
    """The headword's own parts of speech, commonest first (WordNet senses that are exactly the headword); a part with under a fifth
    of the commonest one's senses is left out (seek as a noun, major as a verb)."""
    senses = {NAMES[p]: sum(l.name() == head for s in wn.synsets(head, p) for l in s.lemmas()) for p in 'vnar'}
    top = max(senses.values())
    return sorted((p for p, n in senses.items() if n and n >= top / 5), key=lambda p: -senses[p])


def verb_forms(b):
    """The regular -s, past and -ing forms of a verb, and its irregular ones from WordNet (a second irregular past ending in n is the participle)."""
    e = b[:-1] if b.endswith('e') else b
    y = b[:-1] + 'i' if b.endswith('y') and b[-2:-1] not in ('a', 'e', 'o', 'u') else None
    dbl = b + b[-1]
    out = {'-s form': {b + 's', b + 'es'} | ({y + 'es'} if y else set()),
           'past tense': {b + 'd' if b.endswith('e') else b + 'ed', dbl + 'ed'} | ({y + 'ed'} if y else set()),
           'past participle': set(), '-ing form': {e + 'ing', b + 'ing', dbl + 'ing'}}
    odd = [f for f, bases in wn._exception_map['v'].items() if b in bases and not f.endswith('s')]
    for f in odd:
        if f.endswith('ing'): out['-ing form'].add(f)
        elif f.endswith(('n', 'ne')) and len([g for g in odd if not g.endswith('ing')]) > 1: out['past participle'].add(f)   # undertaken, undergone
        else: out['past tense'].add(f)
    return out


def plurals(n):
    out = {n + 's', n + 'es'}
    if n.endswith('y'): out.add(n[:-1] + 'ies')
    if n.endswith('is'): out.add(n[:-2] + 'es')
    if n.endswith(('on', 'um')): out.add(n[:-2] + 'a')
    if n.endswith('us'): out.add(n[:-2] + 'i')
    return out | {f for f, bases in wn._exception_map['n'].items() if n in bases}


def standard(f, family):
    """The spelling this form is a variant of (analyze: analyse; labor: labour; over-estimate: overestimate), if the family has it."""
    for odd, usual in (('yz', 'ys'), ('iz', 'is'), ('or', 'our'), ('-', '')):
        if odd not in f: continue
        gb = f.replace(odd, usual)
        if gb in family or (odd in ('yz', 'iz') and any(g.startswith(f[:f.index(odd)] + usual) for g in family)): return gb   # emphasizes: the list has emphasis, not emphasises


def roles(head, part_of, fixes):
    """Each form that is not a base form: its roles, as (role, the base form). A form can have two: approaches is an -s form and a plural."""
    family, out = set(part_of), {}
    for f in family:
        if f in fixes: out[f] = fixes[f]; continue   # a fix may sort the headword itself (criteria: the plural of criterion)
        if f == head: continue
        if standard(f, family): out[f] = [('US spelling' if '-' not in f else 'other spelling', standard(f, family))]; continue
        found = []
        for b in sorted(family - {f}, key=len):
            if 'verb' in part_of[b]:
                found += [(r, b) for r, fs in verb_forms(b).items() if f in fs and (r != '-s form' or 'verb' in part_of[f])]
            if 'noun' in part_of[b] and f in plurals(b) and 'noun' in part_of[f]: found.append(('plural', b))
        if not found:
            found = [('opposite', f[len(p):]) for p in NEGATIVE if f.startswith(p) and f[len(p):] in family][:1]
        if found: out[f] = found
    for f, rs in list(out.items()):   # proceedings: the plural of proceeding, itself only an -ing form, is a word of its own
        if rs[0][0] in INFLECT['verb'] + INFLECT['noun'] and all(base in out and out[base][0][0] != 'opposite' for _, base in rs): del out[f]
    return out


def classify(head, parts, fixes=None, own=None):
    """The family as rows, one per part: [{part, items: [{form, role?, of?}]}], and its other spellings, [{form, role, of}].

    `parts` is the family's forms by part (from build_study_parts.py), `fixes` hand roles by form: {form: [(role, base)]}, and `own`
    the headword's parts when a hand fix gives them (WordNet lacks the word or has it wrong)."""
    part_of = {f: [p for p in ORDER if f in parts.get(p, [])] for fs in parts.values() for f in fs}
    part_of[head] = own or head_parts(head)
    role = roles(head, part_of, fixes or {})
    def kids(b, part):
        got = [(k, r) for k, rs in role.items() for r, base in rs if base == b and r in INFLECT.get(part, [])]
        return [{'form': k, 'role': r} for k, r in sorted(got, key=lambda x: (INFLECT[part].index(x[1]), x[0]))]
    rows = []
    for part in ORDER:
        items = []
        bases = sorted((f for f in part_of if f not in role and part in part_of[f]), key=lambda f: (f != head, f))
        for b in bases: items += [{'form': b}] + kids(b, part)
        for o in sorted(f for f, rs in role.items() if rs[0][0] == 'opposite' and part in part_of[f]):
            items += [{'form': o, 'role': 'opposite', 'of': role[o][0][1]}] + kids(o, part)
        if items: rows.append({'part': part, 'items': items})
    other = [{'form': f, 'role': rs[0][0], 'of': rs[0][1]} for f, rs in sorted(role.items()) if rs[0][0] in ('US spelling', 'other spelling')]
    return part_of[head], rows, other
