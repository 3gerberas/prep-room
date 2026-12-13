#!/usr/bin/env python3
"""Build content/meta/questions.json: one final metadata record per question, merged from the older layers.

Merge order (the same rules app/src/content/assemble.ts applies to the layers):
  1. content/meta/tags.json                 the base record
  2. content/meta/difficulty.json           tier, tierBasis, tierConfidence, tierReason for unrated questions
  3. content/meta/topics.json               topic and topicBasis 'quiz-group' for unclassified questions
  4. content/meta/topic-review/*.json       reviewed topics (skipped with --no-reviews)
  5. content/meta/topic-decisions.json      the owner's decisions; they win over reviews (skipped with --no-reviews)

A review topic applies when it is not null and the question has no topic yet, or its topic only names the quiz group.
Topics from the question's shape or from an earlier classification are never overridden. An applied review sets
topicBasis 'estimated' plus topicConfidence and topicReason. No question or source data is read for content, so source
version hashes do not change. The script never overwrites an existing file.
"""
import argparse
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

from paths import CONTENT_DIR

TOPICS = {'quant': {'arithmetic', 'algebra', 'geometry', 'data-analysis'},
          'verbal': {'reading-comprehension', 'text-completion', 'sentence-equivalence', 'vocabulary'}}
KEEP_BASES = {'shape', 'classified'}


def items(path: Path) -> dict:
    data = json.loads(path.read_text(encoding='utf-8'))
    assert data.get('schemaVersion') == '1.0' and isinstance(data.get('items'), dict), f'{path}: bad envelope'
    return data['items']


def optional_items(path: Path) -> dict:
    return items(path) if path.exists() else {}


def apply_difficulty(tags: dict, ratings: dict) -> None:
    for qid, rating in ratings.items():
        tag = tags.get(qid)
        assert tag and tag['tier'] is None and rating['questionId'] == qid, f'difficulty {qid}: not an unrated question'
        extra = {k: rating[source] for k, source in [('tierConfidence', 'confidence'), ('tierReason', 'reason')] if rating.get(source)}
        tags[qid] = {**tag, 'tier': rating['tier'], 'tierBasis': rating['basis'], **extra}


def apply_topics(tags: dict, assigned: dict) -> None:
    for qid, record in assigned.items():
        tag = tags.get(qid)
        assert tag and tag['topic'] is None and record['questionId'] == qid and record['topic'], f'topics {qid}: not an unclassified question'
        tags[qid] = {**tag, 'topic': record['topic'], 'topicBasis': record['topicBasis']}


def load_reviews(folder: Path) -> dict:
    """All review records by question id; two files disagreeing about a question is an error."""
    reviews: dict[str, dict] = {}
    for path in sorted(folder.glob('*.json')) if folder.is_dir() else []:
        for qid, record in items(path).items():
            assert record['questionId'] == qid, f'{path.name}: record {qid} has another questionId'
            assert record['confidence'] in {'clear', 'borderline'} or record['topic'] is None, f'{path.name}: {qid} has bad confidence'
            assert qid not in reviews or reviews[qid]['topic'] == record['topic'], f'{path.name}: {qid} disagrees with {reviews[qid]["file"]}'
            reviews.setdefault(qid, {**record, 'file': path.name})
    return reviews


def apply_reviews(tags: dict, reviews: dict) -> int:
    applied = 0
    for qid, review in reviews.items():
        tag = tags.get(qid)
        assert tag, f'review {qid}: not a question'
        if review['topic'] is None or tag['topicBasis'] in KEEP_BASES or not (tag['topic'] is None or tag['topicBasis'] == 'quiz-group'):
            continue
        assert review['topic'] in TOPICS[tag['subject']], f'review {qid}: topic {review["topic"]} not allowed for {tag["subject"]}'
        tags[qid] = {**tag, 'topic': review['topic'], 'topicBasis': 'estimated', 'topicConfidence': review['confidence'], 'topicReason': review['reason']}
        applied += 1
    return applied


def apply_decisions(tags: dict, decisions: dict) -> int:
    """A decision sets the topic outright, with topicBasis 'decided' and its reason."""
    for qid, decision in decisions.items():
        tag = tags.get(qid)
        assert tag, f'decision {qid}: not a question'
        assert decision['topic'] in TOPICS[tag['subject']] and decision.get('reason'), f'decision {qid}: needs an allowed topic and a reason'
        kept = {k: v for k, v in tag.items() if k not in ('topicConfidence', 'topicReason')}
        tags[qid] = {**kept, 'topic': decision['topic'], 'topicBasis': 'decided', 'topicReason': decision['reason']}
    return len(decisions)


def build(root: Path, with_reviews: bool) -> tuple[dict, int]:
    meta = root / CONTENT_DIR / 'meta'
    tags = {qid: dict(tag) for qid, tag in items(meta / 'tags.json').items()}
    apply_difficulty(tags, optional_items(meta / 'difficulty.json'))
    apply_topics(tags, optional_items(meta / 'topics.json'))
    applied = apply_reviews(tags, load_reviews(meta / 'topic-review')) if with_reviews else 0
    if with_reviews:
        applied += apply_decisions(tags, optional_items(meta / 'topic-decisions.json'))
    return {'schemaVersion': '1.0', 'items': dict(sorted(tags.items()))}, applied


def report(data: dict, applied: int) -> None:
    records = list(data['items'].values())
    print(f'{len(records)} questions, {applied} topics set from reviews')
    for label, key in [('topic', 'topic'), ('topicBasis', 'topicBasis'), ('tierBasis', 'tierBasis')]:
        print(f'{label}: {dict(sorted(Counter(str(r[key]) for r in records).items()))}')


def archive_existing(out: Path) -> None:
    history = out.parent / 'history'
    history.mkdir(exist_ok=True)
    copy = history / f'{out.stem}-{hashlib.sha256(out.read_bytes()).hexdigest()[:8]}{out.suffix}'
    copy.write_bytes(out.read_bytes())
    print(f'Kept a copy of the previous file at {copy}')


def main() -> int:
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--out', default=str(root / CONTENT_DIR / 'meta/questions.json'))
    parser.add_argument('--replace', action='store_true', help='keep a copy of the existing file in content/meta/history/ and replace it')
    parser.add_argument('--no-reviews', action='store_true', help='skip content/meta/topic-review/*.json')
    args = parser.parse_args()
    out = Path(args.out)
    if out.exists() and not args.replace:
        print(f'Refusing to overwrite {out}. Choose another --out, or use --replace to keep a copy and replace it.', file=sys.stderr)
        return 1
    if out.exists():
        archive_existing(out)
    data, applied = build(root, not args.no_reviews)
    out.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'Wrote {out}')
    report(data, applied)
    return 0


if __name__ == '__main__':
    sys.exit(main())
