#!/usr/bin/env python3
"""Read-only structural and checksum checks of the ETS Quant data."""
import hashlib
import json
import re
from collections import Counter
from fractions import Fraction
from paths import CONTENT, skip, source_ids

# Printed answer-key pages 51, 73, 93, 118, 151, 183 and 209.
KEYS = {
 'arithmetic': 'B C D A A D C D D B D E E BC A CH 12 7 2500',
 'algebra': 'A B D A C B A E D B D B E BD AB 7.2 17',
 'geometry': 'C C A D B B D D B E BCEG ACD 112.5',
 'data-analysis': 'A D C A B B D C A E E B BCDEF .76 5 B D A C B C BC E D C E',
 'mixed-1': 'B D B A A C D C D A E B A B A D C CDE ACF 22 .003 A E D CDEFGH',
 'mixed-2': 'B D A A C D A B A E D D D C C B E ADG BC 5/2 15.8 A B E AC',
 'mixed-3': 'B D C C A A B D A C E B E D A A D AD CE 4.1 3/2 C D E 67',
}

def validate(folder=CONTENT / 'ets-quant'):
    names = ['tests', 'sections', 'questions', 'passages', 'answers', 'explanations', 'assets']
    data = {}
    for name in names:
        envelope = json.loads((folder / 'data' / f'{name}.json').read_text())
        assert envelope['schemaVersion'] == '1.0'
        data[name] = envelope['items']
    assert not data['tests'] and len(data['sections']) == 7
    assert len(data['questions']) == len(data['answers']) == len(data['explanations']) == 150
    assert len(data['passages']) == 6
    seen = set()
    for chapter, expected in KEYS.items():
        section = data['sections'][f'ets-quant/{chapter}']
        assert section['kind'] == 'practice_set' and not section.get('testId') and section['durationSeconds'] is None
        keys = expected.split()
        assert len(section['positions']) == len(keys)
        for number, (position, key) in enumerate(zip(section['positions'], keys), 1):
            qid = f'ets-quant/{chapter}/q{number:02}'
            q, a = data['questions'][qid], data['answers'][qid]
            assert position['questionId'] == qid and position['number'] == number and position['id'] not in seen
            seen.add(position['id'])
            assert a['type'] == q['type'] and a['questionId'] == qid
            if key.isalpha():
                assert a['choiceIds'] == list(key), (qid, 'published key mismatch')
                assert set(a['choiceIds']) <= {c['id'] for c in q['choices']}
                assert 1 <= len(a['choiceIds']) and (q['type'] == 'multiple_select' or len(a['choiceIds']) == 1)
            else:
                assert q['type'] == 'numeric_entry'
                assert Fraction(key) == Fraction(int(a['rational']['numerator']), int(a['rational']['denominator']))
                assert Fraction('/'.join(a['capturedValues'])) == Fraction(key)
                assert q['entryFormat'] == ('fraction' if '/' in key else 'number')
            assert all(pid in data['passages'] for pid in q['passageIds'])
            assert position['explanationId'] in data['explanations']
            assert q['provenance']['printedPage'] == q['provenance']['pdfPage'] - 14
            assert q['provenance']['question'] == number
    assert len(seen) == 150
    assert Counter(q['type'] for q in data['questions'].values()) == {'quantitative_comparison': 52, 'single_select': 66, 'multiple_select': 17, 'numeric_entry': 15}
    files = {}
    for aid, asset in data['assets'].items():
        path = folder / asset['path']
        assert path.is_relative_to(folder) and path.is_file()
        raw = path.read_bytes()
        assert raw[:8] == b'\x89PNG\r\n\x1a\n' and hashlib.sha256(raw).hexdigest() == asset['sha256'], aid
        assert 48 <= asset['provenance']['box'][1] < asset['provenance']['box'][3] <= 735
        files[asset['path']] = aid
    for name in ['questions', 'passages', 'explanations']:
        for record in data[name].values():
            encoded = json.dumps(record)
            assert not re.search(r'Customer name|Order Id|Information wants', encoded)
            assert all('assets/' + p in files for p in re.findall(r'assets/([0-9a-f]+\.png)', encoded))
    print(f'ETS Quant: 150 answer keys, 7 ordered sets, 6 shared stimuli, {len(files)} verified assets. No full exams.')

if __name__ == '__main__':
    if 'ets-quant' not in source_ids():
        skip('validate_ets_quant', 'this library has no ETS Quant source (ets-quant)')
    validate()
