#!/usr/bin/env python3
"""Validate the canonical GregMat test data: references, counts, flows, explanations and assets."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

from paths import CONTENT, skip, source_ids


def load(folder, name):
    collection = json.loads((folder / 'data' / (name + '.json')).read_text())
    assert collection['schemaVersion'] == '1.0'
    return collection['items']


def validate(folder):
    collections = {name: load(folder, name) for name in
                   ['tests', 'sections', 'questions', 'passages', 'answers', 'explanations', 'assets']}
    tests, sections, questions = (collections[n] for n in ['tests', 'sections', 'questions'])
    answers, explanations = (collections[n] for n in ['answers', 'explanations'])
    assert len(tests) == 3 and len(sections) == 24 and len(questions) == len(answers) == 341
    for n in [1, 2, 3]:
        assert not tests[f'test-{n}']['routing']['automaticSelectionEnabled']
        for flow in tests[f'test-{n}']['flow']:
            if flow['kind'] == 'section':
                assert flow['sectionId'] in sections
            if flow['kind'] == 'adaptive_section':
                assert set(flow['routes']) == {'easy', 'medium', 'hard'}
                assert all(sid in sections for sid in flow['routes'].values())
    referenced, source_ids, position_ids = [], set(), set()
    for sid, section in sections.items():
        expected_count = 12 if section['stage'] == 1 else 15
        assert len(section['positions']) == expected_count
        assert [p['number'] for p in section['positions']] == list(range(1, expected_count + 1))
        assert sid in tests[section['testId']]['sectionIds']
        for position in section['positions']:
            assert position['id'] not in position_ids
            position_ids.add(position['id'])
            original_id = position['id'].split('/', 1)[1]
            qid = position['questionId']
            question = questions[qid]
            referenced.append(qid)
            source_ids.add((section['testId'], original_id))
            assert position['explanationId'] in explanations
            explanation = explanations[position['explanationId']]
            if not explanation['videos']:
                assert explanation['content']['text']
            assert all(pid in collections['passages'] for pid in question['passageIds'])
    assert len(referenced) == 342 and len(source_ids) == 342 and set(referenced) == set(questions)
    duplicate = [qid for qid, count in Counter(referenced).items() if count > 1]
    assert len(duplicate) == 1 and Counter(referenced)[duplicate[0]] == 2
    duplicate_positions = [p for s in sections.values() for p in s['positions'] if p['questionId'] == duplicate[0]]
    assert len({p['explanationId'] for p in duplicate_positions}) == 2
    paths = set()
    for asset in collections['assets'].values():
        path = folder / asset['path']
        assert path.resolve().is_relative_to(folder.resolve()) and path.is_file()
        assert hashlib.sha256(path.read_bytes()).hexdigest() == asset['sha256']
        assert asset['path'] not in paths
        paths.add(asset['path'])
        if path.suffix == '.svg':
            ET.fromstring(path.read_bytes())
    for name, items in collections.items():
        serialized = json.dumps(items)
        assert '[Truncated]' not in serialized, name
        assert not any(k in serialized.lower() for k in ['<script', 'javascript:'])
        for path in re.findall(r'src=\\?"(assets/[^"\\]+)', serialized):
            assert path in paths, (name, path)
    return {'tests': 3, 'sections': 24, 'uniqueQuestions': 341, 'positions': 342,
            'passages': len(collections['passages']), 'assets': len(paths),
            'explanations': len(explanations),
            'recoveredCaptures': sum(len(t['captureRepairs']) for t in tests.values()),
            'duplicateQuestionPreservesBothExplanations': True,
            'questionTypes': dict(Counter(q['type'] for q in questions.values())),
            'routingCutoffsVerified': False, 'scaledScoringVerified': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-root', type=Path, default=CONTENT)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    if args.data_root == CONTENT and 'gregmat' not in source_ids():
        skip('validate_dataset', 'this library has no GregMat source (gregmat)')
    report = validate(args.data_root)
    if args.report:
        with args.report.open('x') as stream:
            json.dump(report, stream, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
