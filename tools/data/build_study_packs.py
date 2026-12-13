"""Builds the Word List's packs: for each headword, the members of its family (its base forms, American spellings only), each with WordNet's own meaning and its antonyms.

A member is a base form of the family (not an inflection, not an antonym of another word): analyze, analysis, analyst, analyzer, analytical, analytically.
Its meaning is the first WordNet sense of its part of speech that has the word among its lemmas, is at most 110 letters once the usage asides are cut, is not
damaged, and does not hold the word itself or one of its inflections (it may hold another member: "analyst: someone who is skilled at analyzing data").
Members that share a sense are one card ("analytical", also "analytic"). Antonyms are WordNet's own for that sense, the prefix opposites the family already has
(available / unavailable), and `ours` from `word-pack-antonyms.json` (each with why). None of the definitions is written by us.

Run from the workspace root (it needs NLTK, so it runs through uv):
    uv run --with nltk python tools/data/build_study_packs.py [--preview]
`--preview` writes `app/mockups/ielts-study-packs-data.js` for the preview page; without it nothing is written (the real data file comes after approval).
"""
import json, re, sys
from pathlib import Path

from nltk.corpus import wordnet as wn

ROOT = Path(__file__).resolve().parents[2]
DIR = ROOT / 'content/ielts-study/writing/task-2'
POS = {'verb': ['v'], 'noun': ['n'], 'adjective': ['a', 's'], 'adverb': ['r']}
LONGEST = 110
ASIDE = re.compile(r"\s*\((?:usually|often|especially|sometimes|typically|generally|used)[^)]*\)")


def plain(d):
    return ASIDE.sub('', d).strip()


def broken(d):
    return '  ' in d or ';;' in d or '; ;' in d or ' - ' in d or d.endswith(',') or d.startswith('(')


def respeller(entry, head):
    """A function that gives a form its American spelling: -ise and -yse words that WordNet knows spelled with z, and -our for the families that have it (labour)."""
    our = any(o['role'] == 'US spelling' and re.sub('our', 'or', o['of']) == o['form'] or 'our' in o['of'] and 'or' in o['form'] for o in entry.get('other', []))
    irregular = set(entry.get('irregular', []))

    def fix(form, part):
        if part == 'noun' and form in irregular:
            return form
        new = re.sub(r'(is|ys)(e|ed|es|ing|ation|ations|er|ers)$', lambda m: ('iz' if m.group(1) == 'is' else 'yz') + m.group(2), form)
        if new != form and any(wn.morphy(new, p) for p in 'nvar'):
            return new
        if our:
            return re.sub(r'our(s|ed|ing|er|ers)?$', lambda m: 'or' + (m.group(1) or ''), form)
        return form
    return fix


def members(entry, fix, family):
    """The base forms of the family, by part: [(form, part, inflections, prefix antonyms)], American spellings."""
    out, seen = [], set()
    for row in entry['rows']:
        items, part = row['items'], row['part']
        for i, it in enumerate(items):
            if it.get('role') or (it['form'], part) in seen:
                continue
            form = fix(it['form'], part)
            if inflection_of_another(form, part, family):
                continue
            forms = []
            for x in items[i + 1:]:
                if not x.get('role') or x['role'] == 'opposite':
                    break
                forms.append(fix(x['form'], part))
            opp = [fix(x['form'], part) for x in items if x.get('role') == 'opposite' and x.get('of') == it['form']]
            out.append((form, part, forms, opp))
            seen.add((it['form'], part))
    return out


def candidates(form, part, banned, relaxed=False):
    """The first three usable WordNet senses of this word in this part: [(index, synset, definition)]. Relaxed (the word is in front of its card, so
    its own name in the definition does no harm): any sense of the word, or of its base form, up to 220 letters."""
    out = []
    names = {form} | ({wn.morphy(form, POS[part][0])} if relaxed else set())
    for i, s in enumerate(sy for n in names if n for sy in wn.synsets(n)):
        if s.pos() not in POS[part] or not any(l.name().lower() in names for l in s.lemmas()):
            continue
        d = plain(s.definition())
        if len(d) > (220 if relaxed else 150) or broken(d) or 'street name' in d or (not relaxed and set(re.findall(r"[a-z]+", d.lower())) & banned):
            continue
        out.append((len(out), s, d))
        if len(out) == 3:
            break
    return out


def used(s, form):
    return sum(l.count() for l in s.lemmas() if l.name().lower() == form)


def british(word):
    """True for an -ise or -yse spelling that WordNet also knows with z, or an -our spelling with its -or twin."""
    new = re.sub(r'(is|ys)(e|ed|es|ing|ation|ations|er|ers)$', lambda m: ('iz' if m.group(1) == 'is' else 'yz') + m.group(2), word)
    if new != word and any(wn.morphy(new, p) for p in 'nvar'):
        return True
    return word.endswith('our') and bool(wn.morphy(word[:-3] + 'or', 'n'))


def inflection_of_another(form, part, family):
    """True for a form that is only another form's inflection or a British -ise spelling of a form the family also has."""
    base = wn.morphy(form, POS[part][0])
    if base and base != form and base in family:
        return True
    american_form = re.sub(r'is(e|ed|es|ing|ation|ations|er|ers)$', r'iz\1', form)
    return american_form != form and american_form in family


def build():
    words = json.loads((DIR / 'words.json').read_text())
    parts = json.loads((DIR / 'word-parts.json').read_text())['words']
    extra = json.loads((DIR / 'word-pack-antonyms.json').read_text()) if (DIR / 'word-pack-antonyms.json').exists() else {}
    packs, missing = {}, []
    hand = {k: v['def'] for k, v in json.loads((DIR / 'word-pack-defs.json').read_text())['defs'].items()} if (DIR / 'word-pack-defs.json').exists() else {}
    for sub in words['sublists']:
        for fam in sub['words']:
            head = fam['word']
            entry, fix = parts[head], respeller(parts[head], head)
            mem = []
            for form, part, infl, opp in members(entry, fix, set(fam['family']) | {head}):
                cand = candidates(form, part, {form, *infl}) or candidates(form, part, set(), True)
                if not cand and form in hand:
                    cand = [(0, None, hand[form])]
                if cand:
                    mem.append((form, part, opp, cand))
                else:
                    missing.append(f'{form} ({part})')
            shared = {}
            for form, part, opp, cand in mem:
                for _, s, _ in cand if cand[0][1] is not None else []:
                    shared.setdefault((part, s.name()), set()).add(form)
            by_sense, cards = {}, []
            for form, part, opp, cand in mem:
                if cand[0][1] is None:
                    i, s, d = cand[0]
                    key = (part, 'hand:' + form)
                else:
                    i, s, d = max(cand, key=lambda c: (len(shared[(part, c[1].name())]) > 1, used(c[1], form), -c[0]))
                    key = (part, s.name())
                if any(c['w'] == form and c['pos'] == part for c in cards):
                    continue
                if key in by_sense:
                    by_sense[key]['also'].append(form)
                    continue
                ants = [] if s is None else sorted({a.name().lower() for _, t, _ in cand for l in t.lemmas() if l.name().lower() == form for a in l.antonyms() if a.name().isalpha()})
                syn = [] if s is None else sorted(n for n in {n.lower() for n in (l.name() for l in s.lemmas()) if n.isalpha()} - {form} if not british(n))
                card = {'w': form, 'pos': part, 'def': d, 'also': [], 'syn': syn, 'ant': ants, 'opp': [o for o in opp if o not in ants], 'ours': extra.get(form, {}).get('antonyms', [])}
                by_sense[key] = card
                cards.append(card)
            for c in cards:
                if c['also']:
                    main = max([c['w'], *c['also']], key=len)
                    c['also'] = sorted({c['w'], *c['also']} - {main})
                    c['syn'] = [x for x in c['syn'] if x != main and x not in c['also']]
                    c['w'] = main
            packs[head] = {'sub': sub['sublist'], 'name': fix(head, 'verb' if head.endswith(('ise', 'yse')) else 'noun'), 'cards': cards}
    return words, parts, packs, missing


def forms_for_preview(parts):
    """The family's forms with American spellings only: {head: {rows: [{part, items: [[form, role, of]]}], irregular}}."""
    out = {}
    for head, e in parts.items():
        fix, rows = respeller(e, head), []
        for r in e['rows']:
            items, seen = [], set()
            for it in r['items']:
                f = fix(it['form'], r['part'])
                if (f, it.get('role')) in seen:
                    continue
                seen.add((f, it.get('role')))
                items.append([f, it.get('role') or '', fix(it['of'], r['part']) if it.get('of') else ''])
            rows.append({'part': r['part'], 'items': items})
        out[head] = {'rows': rows, 'irregular': e.get('irregular', [])}
    return out


def main():
    words, parts, packs, missing = build()
    cards = [c for p in packs.values() for c in p['cards']]
    print(f"{len(packs)} packs, {len(cards)} cards, {len(missing)} members with no usable meaning; "
          f"with an antonym: {sum(1 for c in cards if c['ant'] or c['opp'] or c['ours'])} (WordNet {sum(1 for c in cards if c['ant'])}, prefix {sum(1 for c in cards if c['opp'])}, ours {sum(1 for c in cards if c['ours'])})")
    print('no meaning:', '; '.join(missing))
    if '--write' in sys.argv:
        out = {'note': 'Meanings and synonyms from WordNet 3.1 (Princeton University), picked by build_study_packs.py; none are written by us. Antonyms are WordNet\'s, the family\'s prefix opposites and ours (word-pack-antonyms.json).', 'packs': {}, 'us': {}}
        for head, p in packs.items():
            out['packs'][head] = {'name': p['name'], 'cards': [{'w': c['w'], 'pos': c['pos'], 'def': c['def'], 'also': c['also'], 'syn': c['syn'], 'ant': list(dict.fromkeys(c['ant'] + c['opp'] + c['ours']))} for c in p['cards']]}
            fix = respeller(parts[head], head)
            us = {f"{r['part']}:{it['form']}": fix(it['form'], r['part']) for r in parts[head]['rows'] for it in r['items'] if fix(it['form'], r['part']) != it['form']}
            if us:
                out['us'][head] = us
        (DIR / 'word-packs.json').write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n')
        print('wrote', DIR / 'word-packs.json')
    if '--preview' in sys.argv:
        sublists = [{'n': s['sublist'], 'words': [f['word'] for f in s['words']]} for s in words['sublists']]
        data = {'sublists': sublists, 'packs': packs, 'forms': forms_for_preview(parts), 'missing': missing}
        path = ROOT / 'app/mockups/ielts-study-packs-data.js'
        path.write_text('/* Generated by tools/data/build_study_packs.py --preview. Definitions are WordNet 3.1 (Princeton University); none are written by us. */\nconst DATA = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
        print('wrote', path, path.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
