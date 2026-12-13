#!/usr/bin/env python3
"""Fill empty Quant topics in content/meta/tags.json from a reviewed classification file.

The review file (content/meta/quant-topic-review.json) lists, for each question, a topic, a confidence
(clear or borderline), a one-line reason and where the question sits. Only tags whose topic is still
empty are changed, so running this twice, or after hand edits, never overwrites a decision.
"""
import argparse
import json
import sys
from pathlib import Path

TOPICS = {'arithmetic', 'algebra', 'geometry', 'data-analysis'}


def main() -> int:
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--review', default=str(root / 'content/meta/quant-topic-review.json'))
    parser.add_argument('--tags', default=str(root / 'content/meta/tags.json'))
    args = parser.parse_args()
    review = json.loads(Path(args.review).read_text(encoding='utf-8'))['items']
    tags_path = Path(args.tags)
    tags = json.loads(tags_path.read_text(encoding='utf-8'))
    changed = kept = 0
    for qid, entry in review.items():
        tag = tags['items'].get(qid)
        if tag is None or tag['subject'] != 'quant':
            print(f'{qid}: not a Quant question in tags.json', file=sys.stderr)
            return 1
        if entry['topic'] not in TOPICS or entry['confidence'] not in {'clear', 'borderline'}:
            print(f'{qid}: bad topic or confidence', file=sys.stderr)
            return 1
        if tag['topic'] is not None:
            kept += 1
            continue
        tag.update(topic=entry['topic'], topicBasis='classified', topicConfidence=entry['confidence'])
        changed += 1
    tags_path.write_text(json.dumps(tags, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'Set {changed} Quant topics; left {kept} existing ones alone.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
