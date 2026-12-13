"""Reads the word timing of IELTS Listening parts (`audio/test-N/part-M.words.json`, made by `ielts_align_words.py`) and reports how far to trust it. Read-only.

Run from the workspace root (standard library only, no recogniser needed: it reads the cached recogniser output in `audio/work/asr/`):
  python3 tools/data/audit_ielts_words.py                 every part that has a timing file, as a table
  python3 tools/data/audit_ielts_words.py 21 1            one test
  python3 tools/data/audit_ielts_words.py --ear           also a list of moments to listen to, and book passages the recording did not seem to say

Per part: the book's words, the share heard (matched), narrator lines, the estimated stretches (book words the recogniser did not hear, timed by their neighbours),
the longest of them in seconds, estimated words more than 1.5 s from any heard word (the ones that can underline the wrong word), and the narrator's question
ranges that are not questions of the part or leave a question out. A part whose share heard is under 90 percent, or that has a CHECK line, needs a person's look.
The recogniser's words are its first pass and the second pass over stretches of sound the first one skipped (`ielts_align_words.heard_words`).
"""
import bisect
import json
import random
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ielts_align_words as align  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]


def part_report(book: str, test: str, part: str, data: dict, ear: bool) -> dict | None:
    folder = ROOT / "content" / f"ielts-cambridge-{book}"
    words_file = folder / "audio" / f"test-{test}" / f"part-{part}.words.json"
    asr_file = folder / "audio" / "work" / "asr" / f"test-{test}-part-{part}.json"
    if not words_file.exists():
        return None
    timing = json.loads(words_file.read_text())
    passage = next(p for p in data["passages"] if str(p["number"]) == part)
    turns = passage["transcript"]
    book_words = align.book_words(turns)
    flat = [t for starts in timing["turns"] for t in starts]
    report = {"book": book, "test": test, "part": part, "words": len(book_words), "coverage": timing["coverage"], "narrator": len(timing["narrator"]), "notes": []}
    if not asr_file.exists():
        report["notes"].append("no cached recogniser output: stretches not measured")
        return report
    heard = align.heard_words(asr_file)
    a = [align.norm(w) for _, w in book_words]
    b = [align.norm(h["w"]) for h in heard]
    matched: set[int] = set()
    for blk in align.matched_blocks(a, b):   # the aligner's own rule, so the two cannot drift apart
        matched.update(range(blk.a, blk.a + blk.size))
    runs, cur = [], []
    for i in range(len(book_words)):
        if i in matched:
            if cur:
                runs.append(cur)
                cur = []
        else:
            cur.append(i)
    if cur:
        runs.append(cur)
    heard_idx = sorted(matched)
    far = 0
    for run in runs:
        for k in run:
            p = bisect.bisect_left(heard_idx, k)
            near = min([abs(flat[k] - flat[heard_idx[q]]) for q in (p - 1, p) if 0 <= q < len(heard_idx)] or [0])
            far += near > 1.5
    report.update(stretches=len(runs), longest=max((flat[r[-1]] - flat[r[0]] for r in runs), default=0.0), longest_words=max((len(r) for r in runs), default=0), far=far)
    mine = {q for g in passage["groups"] for q in range(g["from"], g["to"] + 1)}
    said: set[int] = set()
    for line in timing["narrator"]:
        for x, y in re.findall(r"questions? ([\w-]+) (?:to|and|through) ([\w-]+)", line["text"], re.I):
            lo, hi = align.number(x), align.number(y)
            if lo is None or hi is None or not {lo, hi} <= mine:
                report["notes"].append(f"CHECK narrator names questions {x} to {y}")
            else:
                said.update(range(lo, hi + 1))
    if timing["narrator"] and mine - said:
        report["notes"].append(f"CHECK no narrator line names questions {sorted(mine - said)[0]}-{sorted(mine - said)[-1]}" if len(mine - said) > 1 else f"CHECK no narrator line names question {sorted(mine - said)[0]}")
    if not timing["narrator"]:
        report["notes"].append("CHECK no narrator lines found")
    if ear:
        rng = random.Random(f"{book}-{test}-{part}")
        moments = []
        for i in sorted(rng.sample(range(5, len(book_words) - 5), 3)):
            moments.append((flat[i], " ".join(w for _, w in book_words[i - 2:i + 4])))
        report["ear"] = moments
        report["unsaid"] = [(round(flat[r[0]], 1), " ".join(book_words[k][1] for k in r)) for r in runs if len(r) >= 4]
    for gap in timing.get("silent", []):
        report["notes"].append(f"the recording has no sound from {gap['from']} to {gap['to']} s where printed words belong (shown to the reader)")
    if report["coverage"] < 0.9:
        report["notes"].append("CHECK under 90 percent of the book's words were heard")
    return report


def main(argv: list[str]) -> None:
    ear = "--ear" in argv
    args = [x for x in argv if not x.startswith("--")]
    books = [args[0]] if args else ["21", "20", "19"]
    tests = [args[1]] if len(args) > 1 else ["1", "2", "3", "4"]
    rows = []
    for book in books:
        for test in tests:
            file = ROOT / "content" / f"ielts-cambridge-{book}" / "listening" / f"test-{test}.json"
            if not file.exists():
                continue
            data = json.loads(file.read_text())
            for part in "1234":
                r = part_report(book, test, part, data, ear)
                if r:
                    rows.append(r)
    print("| Book | Test | Part | Words | Heard | Narrator lines | Estimated stretches | Longest (s) | Words >1.5 s from heard | Notes |")
    print("|---|---|---|---|---|---|---|---|---|---|")
    for r in rows:
        print(f"| {r['book']} | {r['test']} | {r['part']} | {r['words']} | {r['coverage']:.0%} | {r['narrator']} | {r.get('stretches', '?')} | {r.get('longest', 0):.1f} | {r.get('far', '?')} | {'; '.join(r['notes']) or 'ok'} |")
    flagged = [r for r in rows if any(n.startswith("CHECK") for n in r["notes"]) or r.get("far", 0) > 3]
    print(f"\n{len(rows)} parts with timings; {len(flagged)} need a person's look.")
    if ear:
        for r in rows:
            print(f"\nIELTS {r['book']} Test {r['test']} Part {r['part']}: moments to listen to (seconds into the part's recording, then the words there)")
            for t, text in r.get("ear", []):
                print(f"  {int(t // 60)}:{t % 60:04.1f}  \"{text}\"")
            for t, text in r.get("unsaid", []):
                print(f"  the recogniser did not hear, at about {int(t // 60)}:{t % 60:04.1f}: \"{text[:110]}\"")


if __name__ == "__main__":
    main(sys.argv[1:])
