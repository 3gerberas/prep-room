"""Reads the Academic Word List from its PDF's text layer into `content/ielts-study/writing/task-2/words.json`.

Each page has three columns; a headword starts at a column's left edge and its family members are indented under it.
A sublist heading may fall mid-page: words above it belong to the sublist before. Run with the bundled Python (pdfplumber):
    python3 tools/data/import_study_words.py temp/academic-word-list.properly.arranged.pdf
"""
import json, re, sys
from pathlib import Path
import pdfplumber

HEAD, FAMILY = (72, 234, 397), (108, 270, 433)
OUT = Path(__file__).resolve().parents[2] / 'content/ielts-study/writing/task-2/words.json'


def page_items(page):
    """Sublist headings as (top, number), and words as (top, column, is_headword, text)."""
    headings, words = [], []
    for w in page.extract_words():
        x = round(w['x0'])
        if w['text'] == 'Sublist':
            line = ' '.join(v['text'] for v in page.extract_words() if abs(v['top'] - w['top']) < 2)
            if m := re.match(r'Sublist (\d+) of (the )?Academic Word List$', line): headings.append((w['top'], int(m[1])))
            continue
        col = min(range(3), key=lambda c: min(abs(x - HEAD[c]), abs(x - FAMILY[c])))
        if min(abs(x - HEAD[col]), abs(x - FAMILY[col])) > 12 or not re.fullmatch(r"[a-z][a-z'-]*", w['text']): continue
        words.append((w['top'], col, abs(x - HEAD[col]) < abs(x - FAMILY[col]), w['text']))
    return headings, words


def read(path):
    sublists, current, family = {}, None, None
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            headings, words = page_items(page)
            cuts = [0] + [t for t, _ in headings] + [1e9]
            for i in range(len(cuts) - 1):
                if i: current = headings[i - 1][1]; sublists[current] = []
                for top, col, head, text in sorted((w for w in words if cuts[i] < w[0] < cuts[i + 1]), key=lambda w: (w[1], w[0])):
                    if head: family = {'word': text, 'family': []}; sublists[current].append(family)
                    else: family['family'].append(text)
    return [{'sublist': n, 'words': sublists[n]} for n in sorted(sublists)]


if __name__ == '__main__':
    data = read(sys.argv[1])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({'source': 'academic-word-list.properly.arranged.pdf', 'sublists': data}, indent=1, ensure_ascii=False) + '\n')
    print({s['sublist']: len(s['words']) for s in data}, sum(len(s['words']) for s in data))
