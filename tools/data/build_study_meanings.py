"""Picks each Word List headword's everyday meanings from WordNet, for the Word List's Meanings cards.

WordNet (Princeton's free dictionary, through NLTK) lists a word's meanings with the commonest first. For each headword this keeps the
first three that (1) have the headword among their lemmas, (2) are not tagged with a field in brackets (law, computing, medicine...),
(3) are not damaged (`broken`) and are at most 110 letters once the usage asides are cut (`plain`), (4) occur in WordNet's sample of real text (`used`; the first meaning always stays),
and (5) do not use the word, or a word of its family, in the definition (that would give the answer away). `fits` lists the other
single words that share the meaning, which count as right on a Write card. Then `word-meanings-fixes.json` is applied: `drop`
([[headword, start of the definition, why]]) removes a meaning, and `add` ([[headword, part, definition, why]]) restores one WordNet
lists but this pass skipped. The definitions are WordNet's own; none are written by us.

Run from the workspace root (it needs NLTK, so it runs through uv):
    uv run --with nltk python tools/data/build_study_meanings.py [--report]
It writes `content/ielts-study/writing/task-2/word-meanings.json`; `--report` prints the words with fewer than two meanings.
"""
import json, re, sys
from pathlib import Path

from nltk.corpus import wordnet as wn

DIR = Path(__file__).resolve().parents[2] / 'content/ielts-study/writing/task-2'
PARTS = {'n': 'noun', 'v': 'verb', 'a': 'adjective', 's': 'adjective', 'r': 'adverb'}
MOST = 3
LONGEST = 110   # a longer definition does not fit a card comfortably


def leaks(definition, head, family):
    """True when the definition holds the headword, a word of its family or a word that starts like it."""
    stem = head[:max(4, len(head) - 2)]
    words = re.findall(r"[a-z]+", definition.lower())
    return any(w in family or w.startswith(stem) for w in words)


def broken(definition):
    """True for a definition WordNet's data has damaged: a quotation cut out leaves a double space, empty clauses or a credit."""
    return '  ' in definition or ';;' in definition or '; ;' in definition or ' - ' in definition or definition.endswith(',')


def used(synset, head):
    """How often WordNet's own sample of real text uses the headword in this meaning."""
    return sum(l.count() for l in synset.lemmas() if l.name().lower() == head)


def fits(synset, head):
    return sorted({n.lower() for n in (l.name() for l in synset.lemmas()) if n.isalpha()} - {head})


ASIDE = re.compile(r"\s*\((?:usually|often|especially|sometimes|typically|generally|used)[^)]*\)")


def plain(definition):
    """The definition without WordNet's long usage asides, "(usually serving some special purpose...)"."""
    return ASIDE.sub('', definition).strip()


def pick(head, family, drops):
    out, seen = [], set()
    for s in wn.synsets(head):
        d = plain(s.definition())
        if len(d) > LONGEST:
            continue
        if d.startswith('(') or broken(d) or (out and not used(s, head)) or d in seen or not any(l.name().lower() == head for l in s.lemmas()) or leaks(d, head, family):
            continue
        if any(d.startswith(start) for h, start, _ in drops if h == head):
            continue
        seen.add(d)
        out.append({'pos': PARTS[s.pos()], 'def': d, 'fits': fits(s, head)})
        if len(out) == MOST:
            break
    return out


def main():
    words = json.loads((DIR / 'words.json').read_text())
    fixes = json.loads((DIR / 'word-meanings-fixes.json').read_text()) if (DIR / 'word-meanings-fixes.json').exists() else {'drop': [], 'add': []}
    result = {}
    for sub in words['sublists']:
        for w in sub['words']:
            head = w['word']
            meanings = pick(head, set(w['family']) | {head}, fixes['drop'])
            for h, part, definition, _ in fixes['add']:
                if h == head:
                    meanings.append({'pos': part, 'def': definition, 'fits': []})
            result[head] = meanings
    out = {'note': "Meanings from WordNet 3.1 (Princeton University), picked by build_study_meanings.py; none are written by us.", 'words': result,
           'fixes': [{'what': f'{h}: dropped "{s}"', 'why': y} for h, s, y in fixes['drop']] + [{'what': f'{h}: added "{d}"', 'why': y} for h, _, d, y in fixes['add']]}
    (DIR / 'word-meanings.json').write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n')
    cards = sum(len(v) for v in result.values())
    print(f'{len(result)} headwords, {cards} meanings; none: {sum(1 for v in result.values() if not v)}, one: {sum(1 for v in result.values() if len(v) == 1)}')
    if '--report' in sys.argv:
        for h, v in result.items():
            if len(v) < 2:
                print(h, [m['def'] for m in v])


if __name__ == '__main__':
    main()
