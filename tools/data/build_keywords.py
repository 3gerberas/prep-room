#!/usr/bin/env python3
"""Seed content/meta/keywords.json: the words a question points at, so practice can underline them.

Two kinds of stem are recognised: "X most nearly means" and "the phrase / term / word / expression X".
Each target is the exact text, the region it appears in, and which occurrence of that text (1 is the first).
A vocabulary question's passage marks its word with a lone <span> or <mark> in the source HTML; that mark fixes the occurrence.

The output is meant to be edited afterwards, so this script never overwrites an existing file.
"""
import argparse
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

CONTEXT = re.compile(r'^In the context(?: in which it appears| of the passage| indicated)?,\s*(.+?)\s+most nearly means', re.I)
NAMED = re.compile(r'\bthe (phrase|term|word|expression)\s+(.+?)(?:\s+(?:in|as|and|to|is|was|suggests|implies|refers)\b|[?.,;:]|$)', re.I)
QUOTES = '"“”\'‘’'


class Texts(HTMLParser):
    """Collects the text outside <math> and outside printed line numbers (<span class="line-no">), in document order."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.depth, self.line_no = [], 0, False

    def handle_starttag(self, tag, attrs):
        self.depth += tag == 'math'
        self.line_no = self.line_no or (tag == 'span' and 'line-no' in (dict(attrs).get('class') or '').split())

    def handle_endtag(self, tag):
        self.depth -= tag == 'math'
        self.line_no = self.line_no and tag != 'span'

    def handle_data(self, data):
        if self.depth == 0 and not self.line_no:
            self.parts.append(data)


def text_of(html: str) -> str:
    parser = Texts()
    parser.feed(html)
    return ''.join(parser.parts)


def strip_quotes(text: str) -> str:
    return text.strip().strip(QUOTES).strip()


def stem_text(question: dict) -> str:
    return ''.join(text_of(b['html']) for b in question['promptBlocks'])


def passage_text(question: dict, passages: dict) -> str:
    return ''.join(text_of(passages[p]['content']['html']) for p in question['passageIds'])


def marked_occurrence(question: dict, passages: dict, needle: str) -> int | None:
    """Which occurrence of needle the source HTML marked with a lone span or mark, if any."""
    before = 0
    for pid in question['passageIds']:
        html = passages[pid]['content']['html']
        m = re.search(r'<span>(?:<mark>)?' + re.escape(needle) + r'(?:</mark>)?</span>', html)
        if m:
            return before + text_of(html[:m.start()]).count(needle) + 1
        before += text_of(html).count(needle)
    return None


def build(root: Path) -> dict:
    questions = json.loads((root / 'content/data/questions.json').read_text(encoding='utf-8'))['items']
    passages = json.loads((root / 'content/data/passages.json').read_text(encoding='utf-8'))['items']
    items = {}
    for qid, q in questions.items():
        if q['subject'] != 'verbal' or not q['passageIds']:
            continue
        stem = stem_text(q).strip()
        context, named = CONTEXT.match(stem), NAMED.search(stem)
        if context:
            kind, text = 'vocabulary', strip_quotes(context.group(1))
        elif named:
            kind, text = named.group(1).lower(), strip_quotes(named.group(2))
        else:
            continue
        passage = passage_text(q, passages)
        if text not in passage:
            print(f'skipped {qid}: "{text}" is not in its passage', file=sys.stderr)
            continue
        occurrence = marked_occurrence(q, passages, text) or 1
        targets = [{'region': 'passage', 'text': text, 'occurrence': occurrence}]
        if stem.count(text) >= 1:
            targets.append({'region': 'question', 'text': text, 'occurrence': 1})
        items[qid] = {'questionId': qid, 'kind': kind, 'targets': targets}
    return {'schemaVersion': '1.0', 'items': items}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--root', default='.')
    parser.add_argument('--output', default='content/meta/keywords.json')
    args = parser.parse_args()
    output = Path(args.output)
    if output.exists():
        print(f'Refusing to overwrite {output}. Edit it directly, or choose another --output.', file=sys.stderr)
        return 1
    keywords = build(Path(args.root))
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(keywords, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'Wrote {len(keywords["items"])} keyword records to {output}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
