"""Checks the IELTS study sheets in `content/ielts-study/` (run by `npm run validate:data`): every sheet is there, nothing is empty or
repeated, and the inline marks (*italic*, **bold**, ~~struck~~) and the essay markup ([b56] [b7] [cN] [-] [+] ... [/]) are balanced.
The counts of the user's own sheets (ten sublists, 247 pairs, seven jobs ...) and their `fixes` are checked on the real library only (`fact`)."""
import json, re, sys

from paths import CONTENT, real_library

ROOT = CONTENT / 'ielts-study/writing/task-2'
ROOT1 = CONTENT / 'ielts-study/writing/task-1'
REAL = real_library()
problems = []


def need(ok, message):
    if not ok: problems.append(message)


def fact(ok, message):
    """A fact of the real sheets, not of every library: checked only on the real library."""
    if REAL: need(ok, message)


def text(value, where):
    need(isinstance(value, str) and value.strip() == value and value, f'{where}: empty or padded text {value!r}')
    if isinstance(value, str):
        bare = value.replace('**', '')
        need(value.count('**') % 2 == 0 and bare.count('*') % 2 == 0 and value.count('~~') % 2 == 0, f'{where}: unbalanced * or ~~ in {value!r}')


def words(d):
    need([s['sublist'] for s in d['sublists']] == list(range(1, len(d['sublists']) + 1)), 'words: sublists are not numbered 1, 2, 3 … in order')
    fact(len(d['sublists']) == 10, 'words: sublists are not 1 to 10')
    fact([len(s['words']) for s in d['sublists']] == [60] * 9 + [30], 'words: sublists are not 60 words each, and 30 in the last')
    heads = [w['word'] for s in d['sublists'] for w in s['words']]
    need(len(set(heads)) == len(heads), 'words: a headword is repeated')
    for s in d['sublists']:
        for w in s['words']:
            need(re.fullmatch(r"[a-z][a-z'-]*", w['word']) and all(re.fullmatch(r"[a-z][a-z'-]*", f) for f in w['family']), f"words: odd word in {w}")


def formal(d):
    ns = [p['n'] for p in d['pairs']]
    need(ns == sorted(ns), 'formal: numbers out of order')
    fact(len(d['pairs']) >= 240, 'formal: pairs missing')
    for p in d['pairs']: text(p['informal'], f"formal {p['n']}"); text(p['formal'], f"formal {p['n']}")


def linking(d):
    for p in d['intro']: text(p, 'linking intro')
    for g in d['examples']:
        text(g['markers'], 'linking examples'); text(g['note'], 'linking examples')
        need(g['examples'], f"linking: {g['markers']} has no examples")
        for e in g['examples']: text(e, 'linking examples')
    for table in d['connectors']:
        for row in table: [text(row[k], 'linking connectors') for k in ('type', 'connectors', 'example')]
    need(len(d['levels']) == 3, 'linking: the marker table does not have 3 levels')
    fact(len(d['table']) == 7, 'linking: the marker table is not 7 meanings by 3 levels')
    for row in d['table']:
        need(len(row['levels']) == 3 and row['levels'][0], f"linking: {row['meaning']} has no basic markers")
        markers = [m for level in row['levels'] for m in level]
        need(len(set(markers)) == len(markers), f"linking: a marker is repeated in {row['meaning']}")
        for m in markers: text(m, f"linking {row['meaning']}")


def rules(d):
    ns = [r['n'] for r in d['rules']]
    need(ns == list(range(1, len(ns) + 1)), 'rules: not numbered 1, 2, 3 … in order')
    for r in d['rules']:
        text(r['title'], f"rule {r['n']}")
        if 'aside' in r: text(r['aside'], f"rule {r['n']}")
        if 'from' in r: text(r['from'], f"rule {r['n']}")
        for b in r['blocks']:
            (kind, value), = b.items()
            where = f"rule {r['n']} {kind}"
            if kind in ('p', 'h', 'example'): text(value, where)
            elif kind in ('list', 'ours'): need(value, f'{where}: empty'); [text(v, where) for v in value]
            elif kind == 'table': need(value['rows'] and all(len(row) == len(value['rows'][0]) for row in value['rows']), f'{where}: uneven rows')
            elif kind == 'words': need(value['words'] and value['examples'], f'{where}: empty column'); text(value['title'], where)
            else: need(False, f'{where}: unknown block')


def band6(d):
    for key in ('answer', 'corrected'):
        notes = d[f'{key}Notes']
        for para in d[key]:
            depth = 0
            for tag in re.findall(r'\[([^\]]*)\]', para):
                need(re.fullmatch(r'b56|b7|c\d+|-|\+|/', tag), f'band6 {key}: unknown tag [{tag}]')
                depth += -1 if tag == '/' else 1
                need(depth >= 0, f'band6 {key}: a tag is closed before it opens')
            need(depth == 0, f'band6 {key}: a tag is not closed')
            for n in re.findall(r'\[c(\d+)\]', para): need(n in notes, f'band6 {key}: comment {n} has no text')
        need(sorted(notes, key=int) == sorted({n for p in d[key] for n in re.findall(r'\[c(\d+)\]', p)}, key=int), f'band6 {key}: a comment is not used')
    fact(len(d['betterOrder']) == 4 and len(d['currentOrder']) == 5, 'band6: the two orders are not 4 and 5 ideas')


def parts(d):
    """`word-parts.json` (made by `build_study_parts.py`) sorts every family form of `words.json`, and nothing else, into parts."""
    lists = json.loads((ROOT / 'words.json').read_text())['sublists']
    family = {w['word']: w['family'] for s in lists for w in s['words']}
    need(set(d['words']) == set(family), 'word-parts: headwords differ from words.json; run build_study_parts.py')
    for head, v in d['words'].items():
        sorted_ = [f for fs in v['parts'].values() for f in fs]
        need(set(v['parts']) <= {'verb', 'noun', 'adjective', 'adverb'} and all(v['parts'].values()), f'word-parts {head}: an unknown or empty part')
        need(set(sorted_) == set(family.get(head, [])), f'word-parts {head}: forms differ from its family; run build_study_parts.py')
        need(set(v.get('irregular', [])) <= set(sorted_), f'word-parts {head}: an irregular form is not in the family')
        forms(head, v, set(family.get(head, [])) | {head})


ROLES = {'-s form', 'past tense', 'past participle', '-ing form', 'plural', 'opposite'}


def forms(head, v, family):
    """The family sorted into forms (`study_forms.py`): known parts and roles, every form of the family shown, an opposite naming its word."""
    need(v['head'] and set(v['head']) <= {'verb', 'noun', 'adjective', 'adverb', 'conjunction', 'preposition'}, f'word-parts {head}: no or an unknown own part')
    shown = set()
    for row in v['rows']:
        need(row['part'] in ('verb', 'noun', 'adjective', 'adverb') and row['items'] and row['items'][0].get('role', 'opposite') == 'opposite', f'word-parts {head}: a row starts with a form of nothing')
        for i in row['items']:
            need(i['form'] in family and i.get('role', 'opposite') in ROLES, f'word-parts {head}: {i["form"]} is not in the family or has an unknown role')
            need(i.get('role') != 'opposite' or i.get('of') in family, f'word-parts {head}: the opposite {i["form"]} names no word of the family')
            shown.add(i['form'])
    for o in v.get('other', []):
        need(o['role'] in ('US spelling', 'other spelling') and o['form'] in family, f'word-parts {head}: other spelling {o["form"]} is wrong')
        shown.add(o['form'])
    need(shown == family - {head} or shown == family, f'word-parts {head}: forms not shown on the card: {sorted(family - {head} - shown)}')


def structure(d):
    for column, list_ in d['build'].items():
        need(list_ and len(set(list_)) == len(list_), f'structure: {column} is empty or repeats a word')
        [text(w, f'structure {column}') for w in list_]
    need(len(d['steps']) == 5 and sum(1 for s in d['steps'] if s.get('build')) == 1, 'structure: not five steps with one introduction builder')
    for s in d['steps']:
        text(s['title'], 'structure step'); text(s['text'], f"structure {s['title']}")
        need(('instead' in s) == ('write' in s), f"structure {s['title']}: an Instead of without a Write, or the other way round")
        for c in s.get('chips', []): text(c, f"structure {s['title']}")
        for label, sentence in s.get('examples', []): text(label, f"structure {s['title']}"); text(sentence, f"structure {s['title']}")
    need(len(d['budget']) == 2, 'structure: the word budget is missing')
    fact(d['fixes'], 'structure: the fixes are missing')


SHAPES = {'up', 'upLot', 'upSteady', 'top', 'down', 'downLot', 'downSteady', 'bottom', 'wave', 'flat'}
DEGREE_SHAPES = {'steep', 'slight', 'gradual'}


def trends(d):
    seen = []
    def words(list_, where):
        need(list_, f'trends {where}: empty')
        for w in list_:
            text(w['w'], f'trends {where}'); seen.append(w['w'])
            for e in w.get('eg', []): text(e, f"trends {w['w']}")
    need({g['shape'] for g in d['groups']} <= SHAPES and {g['shape'] for g in d['degree']} <= DEGREE_SHAPES, 'trends: a group has a shape with no picture')
    fact({g['shape'] for g in d['groups']} == SHAPES and len(d['groups']) == 10, 'trends: not the ten groups of direction, one picture each')
    fact({g['shape'] for g in d['degree']} == DEGREE_SHAPES, 'trends: the three degree groups need a picture each')
    for g in d['groups']:
        for p in g['parts']: words(p['words'], g['name'])
    for g in d['degree']: words(g['adverbs'], g['name']); words(g['adjectives'], g['name'])
    need(len(set(seen)) == len(seen), f'trends: a word is in two places: {sorted({w for w in seen if seen.count(w) > 1})}')
    fact(len(d['charts']) == 9, 'trends: not nine charts')
    for c in d['charts']:
        where = f"trends chart {c['title']}"
        need(len(c['months']) == 12 and all(0 <= i <= 11 and v > 0 for i, v in c['line']) and [i for i, _ in c['line']] == sorted({i for i, _ in c['line']}), f'{where}: odd line')
        need(all(i in [j for j, _ in c['line']] for i, _ in c['labels']), f'{where}: a label is not on the line')
        for _, label in c['labels']:   # a labelled value is one the file's sentences give
            for n in re.findall(r'\d+', label): need(re.search(rf'\b{n}\b', c['says']), f'{where}: the value {n} is not in its sentence')
        text(c['says'], where); [text(m, where) for m in c['more']]
    fact(len(d['meanings']) == 8 and len(d['patterns']) == 2 and d['fixes'], 'trends: meanings, patterns or fixes are missing')


def gaps(d):
    trends_ = json.loads((ROOT1 / 'trends.json').read_text())
    egs = {w['w']: w.get('eg', []) for g in trends_['groups'] for p in g['parts'] for w in p['words']}
    for g in trends_['degree']:
        for w in g['adverbs'] + g['adjectives']: egs[w['w']] = w.get('eg', [])
    got = d['gaps']
    need(set(got) == set(egs), f'gaps: not one entry per trend word: {sorted(set(got) ^ set(egs))}')
    for w, e in got.items():
        text(e['sentence'], f'gaps {w}')
        need(e['gap'] in e['sentence'] and 0 < len(e['gap'].split()) <= 4, f'gaps {w}: the gap is not a stretch of its sentence')
        need(e['sentence'].count(e['gap']) == 1, f'gaps {w}: the gap is in its sentence twice')
        if not e.get('ours'): need(egs[w] and e['sentence'] == egs[w][0], f"gaps {w}: a sentence that is not ours must be the file's first one")
        else: need(not e['sentence'] in egs[w], f'gaps {w}: marked ours but it is the file\'s sentence')
        need(all(a != e['gap'] for a in e.get('also', [])), f'gaps {w}: also repeats the gap')


def numbers(d):
    ns = [f['n'] for f in d['fractions']]
    need(ns == sorted(set(ns)) and 0 < ns[0] and ns[-1] <= 100, 'numbers: fractions are not in order between 0 and 100')
    for f in d['fractions']:
        need(f['say'] and len(set(f['say'])) == len(f['say']), f"numbers {f['n']}: no or repeated phrases")
        [text(s, f"numbers {f['n']}") for s in f['say']]
        if 'eg' in f: text(f['eg'], f"numbers {f['n']}")
    need(len({b['n'] for b in d['big']}) == len(d['big']), 'numbers: a big number is repeated')
    fact(len(d['big']) == 12 and len(d['approx']) == 14, 'numbers: not 12 big numbers and 14 approximation words')
    for a in d['approx']: text(a['w'], 'numbers approx'); text(a['eg'], 'numbers approx'); text(a['use'], 'numbers approx use')
    need('approxNote' in d, 'numbers: the note saying the Meaning column is ours is missing')
    phrases = [x['phrase'] for x in d['dates']]
    need(len(set(phrases)) == len(phrases), 'numbers: a date phrase is repeated')
    fact(len(phrases) == 30, 'numbers: not 30 different date phrases')
    for x in d['dates']: need(x['eg'], f"numbers {x['phrase']}: no example"); [text(e, f"numbers {x['phrase']}") for e in x['eg']]
    for r in d['rules']: text(r['title'], 'numbers rule'); [text(s, 'numbers rule') for s in r['text'] + r['eg']]
    fact(d['fixes'], 'numbers: the fixes are missing')


def maps(d):
    for s in d['directions']: text(s, 'maps direction'); need(s.count('**') >= 2, f'maps: nothing marked in {s!r}')
    for s in d['places']: text(s, 'maps place')
    fact(len(d['groups']) == 4, 'maps: not four groups')
    for g in d['groups']:
        words = [r['w'] for r in g['rows']]
        need(len(set(words)) == len(words), f"maps {g['name']}: a word is repeated")
        for r in g['rows']: text(r['w'], f"maps {g['name']}"); text(r['eg'], f"maps {r['w']}")
    fact(d['fixes'], 'maps: the fixes are missing')

def map_gaps(d):
    maps_ = json.loads((ROOT1 / 'maps.json').read_text())
    egs = {r['eg'] for g in maps_['groups'] for r in g['rows']} | {x.replace('**', '') for x in maps_['directions']}
    names = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
    need(list(d['directions']) == names, f"map-gaps: the directions must be {names}")
    for n, e in d['directions'].items():
        text(e['sentence'], f'map-gaps {n}')
        need(e['sentence'].count(e['gap']) == 1, f'map-gaps {n}: the gap must be in the sentence once')
        need(n in e['gap'], f'map-gaps {n}: the gap does not name its direction')
        if e.get('ours'): need(e['sentence'] not in egs, f'map-gaps {n}: marked ours but it is the file\'s sentence')
        else: need(e['sentence'] in egs, f"map-gaps {n}: a sentence that is not ours must be the file's")
        need(all(a != e['gap'] for a in e.get('accepted', [])), f'map-gaps {n}: accepted repeats the gap')
    for sentence in maps_['places']: need(sentence.count('**') >= 2, f'maps: no preposition marked in {sentence!r}')
    direction_of = lambda phrase: re.search(r'(?:north|south)-(?:east|west)|north|south|east|west', phrase.lower()).group(0)
    covered = {direction_of(phrase) for x in maps_['directions'] for phrase in x.split('**')[1::2]}
    need(set(d['read']) == set(names) - covered, f"map-gaps: read must be the directions the file's sentences never use: {sorted(set(names) - covered)}")
    for n, sentences in d['read'].items():
        for x in sentences:
            need(x.count('**') == 2 and n in x.split('**')[1], f'map-gaps read {n}: mark the phrase naming it with ** **')
            need(x.replace('**', '') not in egs, f'map-gaps read {n}: that sentence is the file\'s')
    groups = {g['name']: [r['w'] for r in g['rows']] for g in maps_['groups']}
    need(set(d['short']) == set(groups), 'map-gaps: every group needs a short name')
    for k, fits in d['fits'].items():
        g, w = k.split('/')
        need(g in groups and w in groups[g], f'map-gaps: {k} is not a word of the file')
        need(fits and w not in fits and all(f in groups[g] for f in fits), f'map-gaps {k}: fits must be other words of the same group')
    fact(d['fixes'], 'map-gaps: the fixes are missing')


def linking_gaps(d):
    link = json.loads((ROOT / 'linking.json').read_text())
    markers = {m for r in link['table'] for l in r['levels'] for m in l if '…' not in m}
    need(set(d['gaps']) <= markers, f'linking-gaps: not in the table: {sorted(set(d["gaps"]) - markers)}')
    for m, e in d['gaps'].items():
        text(e['sentence'], f'linking-gaps {m}'); need(e['sentence'].count(e['gap']) == 1, f'linking-gaps {m}: the stretch to write must be in the sentence once')
        need(e['gap'].lower() == m or e.get('accepted'), f'linking-gaps {m}: the gap is not the marker, so it needs `accepted`')
        need(all(f in markers for f in e.get('fits', [])), f'linking-gaps {m}: a word in fits is not in the table')
        need(m not in e.get('fits', []), f'linking-gaps {m}: fits itself')

def meanings(d):
    """`word-meanings.json` (made by `build_study_meanings.py`): meanings only of Word List headwords, each a plain definition that does not give the word away."""
    words = json.loads((ROOT / 'words.json').read_text())
    family = {w['word']: set(w['family']) | {w['word']} for s in words['sublists'] for w in s['words']}
    need(set(d['words']) == set(family), 'word-meanings: headwords differ from words.json; run build_study_meanings.py')
    for head, ms in d['words'].items():
        need(len(ms) <= 4, f'word-meanings {head}: more than four meanings')
        for m in ms:
            text(m['def'], f'word-meanings {head}')
            need(m['pos'] in ('noun', 'verb', 'adjective', 'adverb'), f'word-meanings {head}: an unknown part of speech')
            need(head not in m['fits'] and all(f.isalpha() for f in m['fits']), f'word-meanings {head}: fits holds the word itself or a phrase')
            need(not set(re.findall(r'[a-z]+', m['def'].lower())) & family.get(head, set()), f'word-meanings {head}: the definition gives the word away')
        need(len({m['def'] for m in ms}) == len(ms), f'word-meanings {head}: a meaning is repeated')
    need(isinstance(d['fixes'], list), 'word-meanings: the fixes list is missing')

for name, check in [('structure', structure), ('trends', trends), ('trend-gaps', gaps), ('numbers', numbers), ('maps', maps), ('map-gaps', map_gaps)]:
    file = ROOT1 / f'{name}.json'
    if not file.exists(): problems.append(f'missing {file}'); continue
    check(json.loads(file.read_text()))

for name, check in [('word-parts', parts), ('word-meanings', meanings), ('words', words), ('formal', formal), ('linking', linking), ('linking-gaps', linking_gaps), ('rules', rules), ('band6', band6)]:
    file = ROOT / f'{name}.json'
    if not file.exists(): problems.append(f'missing {file}'); continue
    check(json.loads(file.read_text()))

print('\n'.join(problems) or 'IELTS study sheets OK' + ('' if REAL else ' (the counts of the real sheets were not checked: this is not the real library)'))
sys.exit(1 if problems else 0)
