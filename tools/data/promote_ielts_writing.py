"""Make reviewed Writing drafts live: copy content/ielts-cambridge-NN/writing/draft/test-N.json to writing/test-N.json (the picture is already in writing/figures/).

    python3 tools/data/promote_ielts_writing.py 21 1 2 3 4

Run it only after a reviewer has gone through the draft against the page images. A live file that already exists is first copied to
content/ielts-cambridge-NN/history/. The data check runs afterwards.
"""
import json
import shutil
import subprocess
import sys
from datetime import date

from paths import ROOT


def main() -> None:
    book, tests = sys.argv[1], sys.argv[2:]
    folder = ROOT / 'content' / f'ielts-cambridge-{book}'
    for n in tests:
        draft, live = folder / 'writing' / 'draft' / f'test-{n}.json', folder / 'writing' / f'test-{n}.json'
        if live.exists():
            (folder / 'history').mkdir(exist_ok=True)
            copy = folder / 'history' / f'writing-test-{n}-{date.today():%Y%m%d}.json'
            k = 2
            while copy.exists():   # never replace an earlier backup
                copy = copy.with_name(f'writing-test-{n}-{date.today():%Y%m%d}-{k}.json')
                k += 1
            shutil.copy2(live, copy)
        data = json.loads(draft.read_text())
        for task in data['tasks']:
            task.pop('page', None)
        live.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
        print(f'test {n}: live')
    subprocess.run([sys.executable, str(ROOT / 'tools' / 'data' / 'validate_ielts.py')], check=True)


if __name__ == '__main__':
    main()
