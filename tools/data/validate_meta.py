#!/usr/bin/env python3
"""Check content/meta: the source list, the question tags, the keyword targets and the extra writing prompts.

Run it from anywhere; it finds the workspace itself. It reads every source named in sources.json, so it keeps working
as sources are added. Counts are reported, not fixed, because each source has its own size.
"""
import json
import sys
from pathlib import Path

from build_keywords import text_of
from build_question_meta import build as build_layers, load_reviews, optional_items
from paths import CONTENT_DIR

COLLECTIONS = ['tests', 'sections', 'questions', 'passages', 'answers', 'explanations', 'assets']
TIERS = {'easy', 'medium', 'hard'}
TOPICS = {'quant': {'arithmetic', 'algebra', 'geometry', 'data-analysis'},
          'verbal': {'reading-comprehension', 'text-completion', 'sentence-equivalence', 'vocabulary'}}
ALL_BASES = {'shape', 'classified', 'quiz-group', 'estimated', 'decided', 'unclassified'}
BASES = {'quant': {'classified', 'unclassified'}, 'verbal': {'shape', 'unclassified'}}


def items(path: Path) -> dict:
    data = json.loads(path.read_text(encoding='utf-8'))
    assert data.get('schemaVersion') == '1.0' and isinstance(data.get('items'), dict), f'{path}: bad envelope'
    return data['items']


def region_text(question: dict, passages: dict, region: str) -> str:
    """The text a region shows, in the order the app draws it: passages, or stem and quantities."""
    if region == 'passage':
        return ''.join(text_of(passages[p]['content']['html']) for p in question['passageIds'])
    blocks = [b['html'] for b in question['promptBlocks']] + [v['content']['html'] for v in question.get('quantities') or []]
    return ''.join(text_of(h) for h in blocks)


def check_keywords(root: Path, sources: dict, keywords: dict) -> None:
    questions, passages = {}, {}
    for source in sources.values():
        data_root = root / source['dataRoot']
        questions.update(items(data_root / 'questions.json'))
        passages.update(items(data_root / 'passages.json'))
    for qid, record in keywords.items():
        assert record['questionId'] == qid and qid in questions, f'keywords {qid}: id does not match a question'
        assert record['targets'], f'keywords {qid}: no targets'
        for target in record['targets']:
            assert target['region'] in {'passage', 'question'} and target['text'] and isinstance(target['occurrence'], int) and target['occurrence'] >= 1, f'keywords {qid}: bad target {target}'
            text = region_text(questions[qid], passages, target['region'])
            assert text.count(target['text']) >= target['occurrence'], f'keywords {qid}: "{target["text"]}" occurrence {target["occurrence"]} is not in the {target["region"]}'


def check_questions(root: Path, meta: Path, subjects: dict) -> dict:
    """content/meta/questions.json: one final record per question, equal to the layers except where a review set the topic."""
    records = items(meta / 'questions.json')
    assert set(records) == set(subjects), f'questions.json: {len(set(subjects) - set(records))} questions missing, {len(set(records) - set(subjects))} extra'
    layered = build_layers(root, False)[0]['items']
    reviews = load_reviews(meta / 'topic-review')
    decisions = optional_items(meta / 'topic-decisions.json')
    reviewed = 0
    for qid, record in records.items():
        assert record['questionId'] == qid and record['subject'] == subjects[qid], f'questions.json {qid}: id or subject mismatch'
        assert record['tier'] in TIERS | {None} and set(record['routes']) <= TIERS, f'questions.json {qid}: bad tier or route'
        assert record['topic'] is None or record['topic'] in TOPICS[record['subject']], f'questions.json {qid}: unknown topic {record["topic"]}'
        assert record['topicBasis'] in ALL_BASES and (record['topic'] is None) == (record['topicBasis'] == 'unclassified'), f'questions.json {qid}: topic and basis disagree'
        if record == layered[qid]:
            continue
        if record['topicBasis'] == 'decided':
            decision = decisions.get(qid)
            assert decision and decision['topic'] == record['topic'] and decision['reason'] == record.get('topicReason'), f'questions.json {qid}: no matching topic decision'
            assert {k: v for k, v in record.items() if not k.startswith('topic')} == {k: v for k, v in layered[qid].items() if not k.startswith('topic')}, f'questions.json {qid}: non-topic fields differ from the layers'
            continue
        assert record['topicBasis'] == 'estimated', f'questions.json {qid}: differs from the layers without a review'
        assert record.get('topicConfidence') in {'clear', 'borderline'} and record.get('topicReason'), f'questions.json {qid}: estimated topic needs confidence and reason'
        assert layered[qid]['topic'] is None or layered[qid]['topicBasis'] == 'quiz-group', f'questions.json {qid}: a review overrode a shape or classified topic'
        review = reviews.get(qid)
        assert review and review['topic'] == record['topic'] and review['confidence'] == record['topicConfidence'] and review['reason'] == record['topicReason'], f'questions.json {qid}: no matching topic review'
        assert {k: v for k, v in record.items() if not k.startswith('topic')} == {k: v for k, v in layered[qid].items() if not k.startswith('topic')}, f'questions.json {qid}: non-topic fields differ from the layers'
        reviewed += 1
    fresh = build_layers(root, True)[0]['items']
    assert fresh == records, f'questions.json is out of date with its inputs ({sum(1 for q in fresh if fresh[q] != records.get(q))} records differ): run python3 tools/data/build_question_meta.py --replace'
    unapplied = sum(1 for q, r in reviews.items() if r['topic'] is not None and records[q]['topicBasis'] not in {'estimated', 'decided'} and layered[q]['topicBasis'] not in {'shape', 'classified'})
    return {'records': len(records), 'topicsFromReviews': reviewed, 'reviewsNotYetInFile': unapplied,
            'byTopicBasis': {b: sum(1 for r in records.values() if r['topicBasis'] == b) for b in sorted(ALL_BASES)}}


def main(root: Path) -> dict:
    meta = root / CONTENT_DIR / 'meta'
    sources = items(meta / 'sources.json')
    assert sources, 'sources.json lists no sources'
    questions: dict[str, str] = {}
    for sid, source in sources.items():
        assert source['id'] == sid and source['format'] in {'adaptive', 'fixed', 'practice'}, f'source {sid}: bad record'
        data_root = root / source['dataRoot']
        for name in COLLECTIONS:
            assert (data_root / f'{name}.json').is_file(), f'source {sid}: missing {name}.json'
        for qid in items(data_root / 'questions.json'):
            assert qid not in questions, f'question {qid} appears in sources {questions[qid]} and {sid}'
            questions[qid] = sid
    tags = items(meta / 'tags.json')
    subjects = {}
    for sid in sources:
        for qid, q in items(root / sources[sid]['dataRoot'] / 'questions.json').items():
            subjects[qid] = q['subject']
    assert set(tags) == set(questions), f'{len(set(questions) - set(tags))} questions untagged, {len(set(tags) - set(questions))} tags with no question'
    for qid, tag in tags.items():
        assert tag['questionId'] == qid and tag['subject'] == subjects[qid], f'tag {qid}: id or subject mismatch'
        assert (tag['tier'] in TIERS) == (tag['tierBasis'] == 'route'), f'tag {qid}: tier and basis disagree (ratings of unrated questions live in difficulty.json)'
        assert tag['tier'] is None or tag['routes'][0] == tag['tier'], f'tag {qid}: tier is not its lowest route'
        assert set(tag['routes']) <= TIERS, f'tag {qid}: bad route'
        assert tag['statedLevel'] is None or tag['statedLevel'] in range(1, 6), f'tag {qid}: bad level'
        assert (tag['topic'] is None) == (tag['topicBasis'] == 'unclassified'), f'tag {qid}: topic and basis disagree'
        assert tag['topic'] is None or tag['topic'] in TOPICS[tag['subject']], f'tag {qid}: unknown topic {tag["topic"]}'
        assert tag['topicBasis'] in BASES[tag['subject']], f'tag {qid}: basis {tag["topicBasis"]} not allowed for {tag["subject"]}'
        assert (tag['topicBasis'] == 'classified') == ('topicConfidence' in tag), f'tag {qid}: confidence belongs to classified topics only'
        assert tag.get('topicConfidence', 'clear') in {'clear', 'borderline'}, f'tag {qid}: bad confidence'
    review_path = meta / 'quant-topic-review.json'
    if review_path.exists():
        for qid, r in items(review_path).items():
            tag = tags[qid]
            assert tag['topic'] == r['topic'] and tag.get('topicConfidence') == r['confidence'], f'tag {qid} differs from the topic review file'
    keywords = items(meta / 'keywords.json')
    check_keywords(root, sources, keywords)
    ratings = items(meta / 'difficulty.json') if (meta / 'difficulty.json').exists() else {}
    for qid, r in ratings.items():
        assert qid in tags and tags[qid]['tier'] is None and r['questionId'] == qid, f'difficulty {qid}: not an unrated question'
        assert r['tier'] in TIERS and r['basis'] in {'published', 'stated', 'estimated'}, f'difficulty {qid}: bad tier or basis'
        assert (r['basis'] == 'estimated') == ('confidence' in r), f'difficulty {qid}: confidence belongs to estimates only'
        assert r.get('confidence', 'clear') in {'clear', 'borderline'}, f'difficulty {qid}: bad confidence'
    assigned = items(meta / 'topics.json') if (meta / 'topics.json').exists() else {}
    for qid, r in assigned.items():
        assert qid in tags and tags[qid]['topic'] is None and r['questionId'] == qid, f'topics {qid}: not an unclassified question'
        assert r['topic'] in TOPICS[tags[qid]['subject']] and r['topicBasis'] == 'quiz-group', f'topics {qid}: bad topic or basis'
    prompts = items(meta / 'writing-prompts.json')
    for pid, p in prompts.items():
        assert p['id'] == pid and p['sourceId'] in sources and p['task'] in {'issue', 'argument'} and p['content']['html'], f'prompt {pid}: incomplete'
    one_file = check_questions(root, meta, subjects) if (meta / 'questions.json').exists() else 'not built'
    return {'sources': len(sources), 'questionsFile': one_file, 'questions': len(questions), 'tags': len(tags),
            'tiers': {t or 'unrated': sum(1 for x in tags.values() if x['tier'] == t) for t in [None, 'easy', 'medium', 'hard']},
            'topics': {s: {t or 'unclassified': sum(1 for x in tags.values() if x['subject'] == s and x['topic'] == t) for t in sorted(TOPICS[s]) + [None]} for s in TOPICS},
            'keywordQuestions': len(keywords),
            'ratedByBasis': {b: sum(1 for r in ratings.values() if r['basis'] == b) for b in ['published', 'stated', 'estimated']},
            'topicsFromQuizGroup': {t: sum(1 for r in assigned.values() if r['topic'] == t) for t in sorted({r['topic'] for r in assigned.values()})},
            'extraWritingPrompts': len(prompts)}


if __name__ == '__main__':
    try:
        print(json.dumps(main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]), indent=2))
    except AssertionError as error:
        print(f'validate_meta: {error}', file=sys.stderr)
        sys.exit(1)
