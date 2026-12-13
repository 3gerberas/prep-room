"""Where the library is, for the data tools: the repository root, and the library folder `PREP_CONTENT` (a path from the root; `content`,
the real library, unless set; `content-sample`, the small library of our own that the repository can build and test without the books)."""
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTENT_DIR = os.environ.get('PREP_CONTENT') or 'content'
CONTENT = ROOT / CONTENT_DIR


def source_ids() -> set:
    """The ids of the sources the library lists in `meta/sources.json`."""
    return set(json.loads((CONTENT / 'meta' / 'sources.json').read_text())['items'])


def real_library() -> bool:
    """True when the real library is there (GregMat's tests and the Cambridge IELTS books); checks of the real books' facts run only then."""
    return (CONTENT / 'data' / 'tests.json').exists() and (CONTENT / 'ielts-cambridge-21' / 'book.json').exists()


def skip(tool: str, why: str) -> None:
    """Say that a check does not apply to this library, and stop with success."""
    print(f'{tool}: skipped, {why} (library folder: {CONTENT_DIR})')
    raise SystemExit(0)
