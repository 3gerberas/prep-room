"""Check the IELTS books in content/ielts-*/ (every folder with a book.json, in the library folder `PREP_CONTENT`): book.json, each Reading test (numbering, gaps, footnotes, answer key, every kind of question group) and the Listening audio (audio/parts.json and its files).

`--drafts` checks the drafts in reading/draft/ instead of the live tests."""
import json
import re
import sys
from pathlib import Path

from paths import CONTENT, ROOT

BOOKS = sorted((p.parent.name for p in CONTENT.glob('ielts-*/book.json')), reverse=True)
errors = []


def check_audio(folder: Path) -> None:
    """The Listening audio: its boundary table and files (the checks are `split_ielts_audio.py check`)."""
    if not (folder / 'audio' / 'parts.json').exists():
        return
    sys.path.insert(0, str(ROOT / 'tools' / 'data'))
    import split_ielts_audio
    errors.extend(f'{folder.name} audio: {problem}' for problem in split_ielts_audio.problems(folder.name.rsplit('-', 1)[1]))


def check_speaking_audio(folder: Path) -> None:
    """The examiner's recorded voices (`make_speaking_audio.py`): every voice folder is in voices.json and has a clip for every card of every test, and a sample; the default voice is there."""
    root = folder / 'speaking-audio'
    if not root.exists():
        return
    sys.path.insert(0, str(ROOT / 'tools' / 'data'))
    import make_speaking_audio
    catalog = json.loads((CONTENT / 'ielts-speaking-voices' / 'voices.json').read_text())
    known = {v['id'] for v in catalog['voices']}
    present = {p.name for p in root.iterdir() if p.is_dir()}
    if catalog['default'] not in present:
        errors.append(f'{folder.name} speaking-audio: the default voice {catalog["default"]} has no clips')
    for voice in sorted(present):
        if voice not in known:
            errors.append(f'{folder.name} speaking-audio: {voice} is not in voices.json')
        if not (CONTENT / 'ielts-speaking-voices' / f'{voice}.ogg').exists():
            errors.append(f'{folder.name} speaking-audio: {voice} has no sample')
        wanted = set()
        for file in sorted((folder / 'speaking').glob('test-*.json')):
            test = json.loads(file.read_text())
            wanted |= {f'test-{test["test"]}/{card}.ogg' for card, _ in make_speaking_audio.cards(test)}
        have = {str(p.relative_to(root / voice)) for p in (root / voice).rglob('*.ogg')}
        for missing in sorted(wanted - have):
            errors.append(f'{folder.name} speaking-audio/{voice}: no clip {missing}')
        for extra in sorted(have - wanted):
            errors.append(f'{folder.name} speaking-audio/{voice}: {extra} is not a card')
        for clip in (root / voice).rglob('*.ogg'):
            if clip.stat().st_size < 2000:
                errors.append(f'{folder.name} speaking-audio/{voice}: {clip.name} is too small to be speech')


def check_book(folder: Path) -> None:
    book = json.loads((folder / 'book.json').read_text())
    numbers = [t['number'] for t in book['tests']]
    if numbers != list(range(1, len(numbers) + 1)) or (folder.name.startswith('ielts-cambridge-') and len(numbers) != 4):   # a Cambridge book has four tests
        errors.append(f'{folder.name}: tests are not 1 to {4 if folder.name.startswith("ielts-cambridge-") else len(numbers)}')
    for t in book['tests']:
        if len(t['writing']) != 2 or not t['speaking']:
            errors.append(f'{folder.name} test {t["number"]}: needs two Writing tasks and a Speaking topic')
    check_audio(folder)
    check_speaking_audio(folder)
    reading = folder / 'reading' / ('draft' if '--drafts' in sys.argv else '')
    for file in sorted(reading.glob('test-*.json')) if reading.exists() else []:
        check_reading(f'{folder.name}/{file.name}', json.loads(file.read_text()))
    listening = folder / 'listening' / ('draft' if '--drafts' in sys.argv else '')
    for file in sorted(listening.glob('test-*.json')) if listening.exists() else []:
        check_listening(f'{folder.name}/listening/{file.name}', json.loads(file.read_text()), folder)
    speaking = folder / 'speaking' / ('draft' if '--drafts' in sys.argv else '')
    for file in sorted(speaking.glob('test-*.json')) if speaking.exists() else []:
        check_speaking(f'{folder.name}/speaking/{file.name}', json.loads(file.read_text()))
    writing = folder / 'writing' / ('draft' if '--drafts' in sys.argv else '')
    for file in sorted(writing.glob('test-*.json')) if writing.exists() else []:
        check_writing(f'{folder.name}/writing/{file.name}', writing.parent if writing.name == 'draft' else writing, json.loads(file.read_text()))


def flat(line) -> str:
    """A line of notes as one text: a string, or a string with sub-lines."""
    return line if isinstance(line, str) else ' '.join([line['text'], *line['sub']])


ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x']


def check_svg(name: str, file: Path) -> None:
    """A redrawn picture: well-formed SVG with a viewBox and real text (no embedded raster), and no external references."""
    import xml.etree.ElementTree as ET
    try:
        root = ET.parse(file).getroot()
    except ET.ParseError as e:
        errors.append(f'{name}: the SVG does not parse ({e})')
        return
    tags = {el.tag.split('}')[-1] for el in root.iter()}
    if not root.get('viewBox'):
        errors.append(f'{name}: the SVG has no viewBox')
    if 'text' not in tags:
        errors.append(f'{name}: the SVG has no text')
    if 'image' in tags or re.search(r'href=.(?!#)', file.read_text()):
        errors.append(f'{name}: the SVG must not embed or link a picture or file')


def check_speaking(name: str, test: dict) -> None:
    """A Speaking test: Part 1 questions, the Part 2 cue card (prompt, at least two points, a closing line) and Part 3 topics with questions.
    A copy that prints no topic names (copy: true) may leave a topic empty."""
    def lines(label: str, items: list) -> None:
        if not items or not all(isinstance(q, str) and q.strip() and q == q.strip() and '  ' not in q for q in items):
            errors.append(f'{name}: {label} needs non-empty, trimmed lines')
    topic_ok = lambda s: bool(s.strip()) or test.get('copy') is True
    p1, p2, p3 = test.get('part1', {}), test.get('part2', {}), test.get('part3', [])
    if not topic_ok(p1.get('topic', '')):
        errors.append(f'{name}: Part 1 has no topic')
    lines('Part 1 questions', p1.get('questions', []))
    lines('Part 2 prompt', [p2.get('prompt', '')])
    lines('Part 2 closing line', [p2.get('closing', '')])
    if len(p2.get('say', [])) < 2:
        errors.append(f'{name}: the cue card needs at least two points')
    lines('Part 2 points', p2.get('say', []))
    if not p3:
        errors.append(f'{name}: Part 3 has no topics')
    for k, topic in enumerate(p3, 1):
        if not topic_ok(topic.get('topic', '')):
            errors.append(f'{name}: Part 3 topic {k} has no name')
        lines(f'Part 3 topic {k} questions', topic.get('questions', []))


def check_writing(name: str, folder: Path, test: dict) -> None:
    """A Writing test: two tasks (20 and 40 minutes, 150 and 250 words), Task 1's picture on disk, and each sample answer with a band and a comment."""
    tasks = test['tasks']
    if [t['number'] for t in tasks] != [1, 2]:
        errors.append(f'{name}: needs Task 1 and Task 2')
        return
    for t, (minutes, words) in zip(tasks, ((20, 150), (40, 250))):
        if t['minutes'] != minutes or t['minWords'] != words:
            errors.append(f'{name} task {t["number"]}: expected {minutes} minutes and {words} words, found {t["minutes"]} and {t["minWords"]}')
        if not t['prompt'] or not all(isinstance(p, str) and p.strip() for p in t['prompt']):
            errors.append(f'{name} task {t["number"]}: empty prompt line')
        if ('figure' in t) != (t['number'] == 1) or ('figure' in t and not (folder / t['figure']).exists()):
            errors.append(f'{name} task {t["number"]}: only Task 1 has a picture, and its file must exist')
        if t.get('figure', '').endswith('.svg') and (folder / t['figure']).exists():
            check_svg(f'{name} task {t["number"]}', folder / t['figure'])
        s = t.get('sample')
        if not s or not re.fullmatch(r'\d(\.5)?', s.get('band', '')) or not s.get('answer') or not s.get('comment'):
            errors.append(f'{name} task {t["number"]}: the sample answer needs a band, its text and the examiner\'s comment')


def check_word_times(name: str, script: list, file: Path) -> None:
    """A part's word timing (`part-N.words.json`, made by `ielts_align_words.py`), where there is one, must still fit the audioscript: the same turns, the same number of words
    in each (the text with the {n} marks taken out, split on spaces), times that never run backwards, narrator lines placed before a real turn (or after the last), or inside one
    (`at`), and, taken together as the page shows them, times that never run backwards."""
    if not file.exists():
        return
    try:
        data = json.loads(file.read_text())
        turns, narrator = data['turns'], data['narrator']
    except (ValueError, KeyError, TypeError):
        errors.append(f'{name}: {file.name} cannot be read')
        return
    if len(turns) != len(script):
        errors.append(f'{name}: {file.name} has {len(turns)} turns, the audioscript {len(script)}')
        return
    for i, (starts, turn) in enumerate(zip(turns, script)):
        words = [w for piece in re.split(r'\{\d+\}', turn['text']) for w in piece.split()]
        if len(starts) != len(words):
            errors.append(f'{name}: {file.name} turn {i} has {len(starts)} times for {len(words)} words')
        if any(b < a for a, b in zip(starts, starts[1:])):
            errors.append(f'{name}: {file.name} turn {i} has times that run backwards')
    for n in narrator:
        at = n.get('at', 0)
        inside = isinstance(at, int) and (at == 0 or (n['before'] < len(script) and at < len(turns[n['before']])))
        if not 0 <= n['before'] <= len(script) or len(n['words']) != len(n['text'].split()) or not inside:
            errors.append(f'{name}: {file.name} has a narrator line that does not fit ("{n["text"][:40]}")')
    for gap in data.get('silent', []):
        if not (isinstance(gap.get('from'), (int, float)) and isinstance(gap.get('to'), (int, float)) and gap['from'] < gap['to']):
            errors.append(f'{name}: {file.name} has a silent stretch that does not fit')
    shown = displayed_starts(turns, narrator)
    backwards = [b for a, b in zip(shown, shown[1:]) if b < a]
    if backwards:
        errors.append(f'{name}: {file.name} shows words out of time order in {len(backwards)} places, the first at {backwards[0]:.1f} s (the page finds the word being said by searching in order)')


def displayed_starts(turns: list, narrator: list) -> list:
    """The start of every word in the order the page shows them: each turn, with each narrator line before it or, where it has `at`, after that many of the turn's words."""
    shown: list = []
    for i, starts in enumerate(turns):
        done = 0
        for n in sorted((n for n in narrator if n['before'] == i), key=lambda n: (n.get('at', 0), n['start'])):
            if n.get('at', 0) > done:
                shown += starts[done:n['at']]
                done = n['at']
            shown += n['words']
        shown += starts[done:]
    for n in narrator:
        if n['before'] >= len(turns):
            shown += n['words']
    return shown


def bold_problem(text: str) -> str | None:
    """A bold stretch of an audioscript (the book's underlined proof) is `**` stuck to its first word and to its last, inside one turn; a `**` on its own or in the middle of a word
    would add a word or split one, and the timing files count words."""
    bold = False
    for token in re.findall(r'\{\d+\}|[^\s{]+', text):
        if token.startswith('{'):
            continue
        if token.startswith('**'):
            if bold:
                return 'a bold stretch opens inside another'
            bold, token = True, token[2:]
        if token.endswith('**'):
            if not bold:
                return 'a bold stretch closes that was not open'
            bold, token = False, token[:-2]
        if not token or '**' in token:
            return 'a ** that is alone or in the middle of a word'
    return 'a bold stretch is not closed by the end of its turn' if bold else None


def check_listening(name: str, test: dict, folder: Path | None = None) -> None:
    """A Listening test is a Reading-shaped test (its parts are passages without text) with an audioscript for every part: each question must be marked
    where it is heard, except in a copy's own audioscripts (`copy`), which mark nothing."""
    check_reading(name, test)
    if [p['number'] for p in test['passages']] != [1, 2, 3, 4]:
        errors.append(f'{name}: needs parts 1 to 4')
    for p in test['passages']:
        for g in p['groups']:
            if g.get('figure') and folder is not None:
                file = folder / 'listening' / g['figure']['src']
                if not file.exists():
                    errors.append(f'{name} questions {g["from"]}-{g["to"]}: the picture {g["figure"]["src"]} is missing')
                else:
                    check_svg(f'{name} questions {g["from"]}-{g["to"]}', file)
        script = p.get('transcript')
        if not script or not all(isinstance(x.get('text'), str) and x['text'] for x in script):
            errors.append(f'{name} part {p["number"]}: needs an audioscript')
            continue
        for i, x in enumerate(script):
            if (problem := bold_problem(x['text'])):
                errors.append(f'{name} part {p["number"]} turn {i}: {problem}')
        if folder is not None:
            check_word_times(f'{name} part {p["number"]}', script, folder / 'audio' / f'test-{test["test"]}' / f'part-{p["number"]}.words.json')
        heard = {int(n) for x in script for n in re.findall(r'\{(\d+)\}', x['text'])}
        if test.get('copy'):
            if heard:
                errors.append(f'{name} part {p["number"]}: a copy\'s audioscript marks no answers, but this one marks {sorted(heard)}')
            continue
        for n in (n for g in p['groups'] for n in range(g['from'], g['to'] + 1)):
            if n not in heard:
                errors.append(f'{name} part {p["number"]}: the audioscript does not mark where question {n} is heard')
        sys.path.insert(0, str(ROOT / 'tools' / 'data'))
        import place_listening_marks   # a word or number answer's mark stands directly before the answer (the user, 2026-11-24; the book's margin number is not the place)
        wrong = place_listening_marks.misplaced(place_listening_marks.Part([dict(x) for x in script]), test['answers'])
        if wrong:
            errors.append(f'{name} part {p["number"]}: the marks of questions {wrong} are not directly before their answer (`python3 tools/data/place_listening_marks.py <book> <test> --write` moves them)')


def check_group(name: str, g: dict, test: dict, passage: dict) -> None:
    """One question group: every question in it present, every gap once, every letter answer one of the letters on offer."""
    span = list(range(g['from'], g['to'] + 1))
    answer = lambda n: test['answers'].get(str(n), [''])[0]
    kind = g['kind']
    where = f'{name} questions {g["from"]}-{g["to"]}'

    def in_order(options: list) -> bool:
        """Lettered A, B, C... or, for a list of headings, numbered i, ii, iii..."""
        labels = [o['letter'] for o in options]
        return labels == list('ABCDEFGHIJK'[:len(options)]) or labels == ROMAN[:len(options)]

    if kind in ('notes', 'table'):
        text = ' '.join(flat(line) for s in g['sections'] for line in [*s.get('intro', []), *s['lines']]) if kind == 'notes' else ' '.join(line for row in g['rows'] for cell in row for line in cell)
        for n in span:
            if text.count('{%d}' % n) != 1:
                errors.append(f'{where}: gap {n} should appear once')
        options = g.get('options')
        if options is not None:
            if not in_order(options):
                errors.append(f'{where}: the word list letters are not A, B, C in order')
            errors.extend([f'{where}: answer {n} is not a letter of the list' for n in span if answer(n) not in [o['letter'] for o in options]])
    elif kind in ('tfng', 'ynng'):
        labels = ('T', 'F', 'NG') if kind == 'tfng' else ('Y', 'N', 'NG')
        if sorted(map(int, g['statements'])) != span:
            errors.append(f'{where}: statements do not cover the questions')
        errors.extend([f'{where}: answer {n} is not one of {labels}' for n in span if answer(n) not in labels])
    elif kind == 'pick':
        if sorted(map(int, g['items'])) != span:
            errors.append(f'{where}: items do not cover the questions')
        if g.get('options') and not in_order(g['options']):
            errors.append(f'{where}: the list letters are not A, B, C in order')
        if 'labels' in passage and not g.get('options') and not set(g['letters']) <= set(passage['labels']):
            errors.append(f'{where}: letters {g["letters"]} are not all sections of the passage')
        errors.extend([f'{where}: answer {n} is not one of {g["letters"]}' for n in span if answer(n) not in g['letters']])
    elif kind == 'choice':
        if sorted(map(int, g['items'])) != span:
            errors.append(f'{where}: items do not cover the questions')
        for n, item in g['items'].items():
            if not 3 <= len(item['options']) <= 5 or not in_order(item['options']) or answer(int(n)) not in [o['letter'] for o in item['options']]:
                errors.append(f'{where}: question {n} needs 3 to 5 lettered options that include its answer')
    elif kind == 'choose':
        if len(span) != 2 or not in_order(g['options']) or not {answer(n) for n in span} <= {o['letter'] for o in g['options']}:
            errors.append(f'{where}: a choose-two needs two questions, lettered options and answers among them')
    else:
        errors.append(f'{where}: unknown group kind {kind}')


def check_reading(name: str, test: dict) -> None:
    numbers = []
    for p in test['passages']:
        marks = re.findall(r'\[(\d+)\]', ' '.join(p['paragraphs']))
        if marks != [str(i + 1) for i in range(len(p['footnotes']))]:
            errors.append(f'{name} passage {p["number"]}: footnote marks {marks} do not match {len(p["footnotes"])} footnotes')
        if 'labels' in p:
            letters = [x for x in p['labels'] if x]
            if len(p['labels']) != len(p['paragraphs']) or letters != list('ABCDEFGHIJ'[:len(letters)]):
                errors.append(f'{name} passage {p["number"]}: paragraph labels {p["labels"]} do not fit {len(p["paragraphs"])} paragraphs')
        for g in p['groups']:
            numbers += list(range(g['from'], g['to'] + 1))
            check_group(name, g, test, p)
    ranges = test.get('guidance')
    if ranges is not None and (len(ranges) != 3 or ranges[0][0] != 0 or ranges[-1][1] != 40 or any(b[0] != a[1] + 1 for a, b in zip(ranges, ranges[1:]))):
        errors.append(f'{name}: the score ranges {ranges} do not run from 0 to 40 in order')
    texts = test.get('guidanceText')
    if ranges is not None and (not isinstance(texts, list) or len(texts) != 3 or not all(isinstance(x, str) and len(x) > 20 for x in texts)):
        errors.append(f'{name}: each of the three score ranges needs the book\'s guidance text')
    for a, b in test.get('eitherOrder', []):
        if b != a + 1:
            errors.append(f'{name}: pair {a} and {b} are not neighbours')
    if numbers != list(range(1, len(numbers) + 1)):
        errors.append(f'{name}: questions are not numbered 1 to {len(numbers)} in order')
    for n in numbers:
        if not test['answers'].get(str(n)):
            errors.append(f'{name}: no answer for question {n}')


def check_key(folder: Path) -> None:
    """A converted answer key (answer-key.json): every test's Listening and Reading answer 1 to 40, pairs of neighbours only."""
    key = json.loads((folder / 'answer-key.json').read_text())
    for test, skills in key['tests'].items():
        for skill, k in skills.items():
            name = f'{folder.name} answer key, test {test} {skill}'
            if sorted(map(int, k['answers'])) != list(range(1, 41)) or not all(k['answers'].values()):
                errors.append(f'{name}: needs an answer for each of questions 1 to 40')
            for a, b in k['eitherOrder']:
                if b != a + 1:
                    errors.append(f'{name}: pair {a} and {b} are not neighbours')


for book in BOOKS:
    check_book(CONTENT / book)
    if (CONTENT / book / 'answer-key.json').exists():
        check_key(CONTENT / book)
if errors:
    print('\n'.join(errors))
    sys.exit(1)
print(f'IELTS data: OK ({", ".join(BOOKS)})')
