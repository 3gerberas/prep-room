"""Cuts an IELTS Listening recording (one file per test) into its intro and four parts, with smaller local copies.

  python3 tools/data/split_ielts_audio.py map <book> <test>   find the cut points, write them to audio/parts.json
  python3 tools/data/split_ielts_audio.py cut <book> <test>   write the part files from parts.json (originals stay untouched)
  python3 tools/data/split_ielts_audio.py convert <20|19>     IELTS 20 and 19: their 16 recordings are already one per part, so they are just made into the same kind of copy
  python3 tools/data/split_ielts_audio.py ear <book>          make a page of short clips of every joint, to check the cuts by ear (audio/work/ear-check/index.html)
  python3 tools/data/split_ielts_audio.py check <book>        check parts.json: contiguous, adds up, plausible lengths

`map` needs the speech time-stamps from `ielts_audio_words.py` (audio/work/test-N-words.json). Each part ends with the narrator saying that it is
the end of the part and how long there is to check answers; a long silence follows, and the next part's announcement ("Part 2.") starts right
after it. A cut goes MARGIN seconds before the end of that silence. The intro (the test's opening instructions) is its own file, used only
in test mode, so the intro and the four parts chained give the recording back exactly.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MARGIN = 0.5
NUMBER = {1: "one|1", 2: "two|2", 3: "three|3", 4: "four|4"}   # the recogniser writes numbers either way
MIN_LONG = 20.0     # a silence this long is a check time, not a pause between sentences
PER_PART = {   # the books whose recordings are one per part: folder, and the file of test n, part m
    "20": (ROOT / "books" / "Cambridge IELTS 20" / "Audio", lambda n, m: f"T{n}S{m}.m4a"),
    "19": (ROOT / "books" / "Cambridge IELTS 19" / "Audio", lambda n, m: f"Test{n} Part{m}.mp3"),
}
BOOKS = {"21": ("Cambridge IELTS 21", "Cambridge IELTS 21 Audio", lambda n: f"Cambridge 21 - Test {n}.mp3")}


def paths(book: str):
    folder = ROOT / "content" / f"ielts-cambridge-{book}" / "audio"
    return folder, folder / "parts.json", folder / "work"


def silences(src: Path, noise: str = "-40dB", d: float = 2.0):
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(src), "-af", f"silencedetect=noise={noise}:d={d}", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    out, start = [], None
    for line in err.splitlines():
        if m := re.search(r"silence_start: ([\d.]+)", line):
            start = float(m[1])
        elif (m := re.search(r"silence_end: ([\d.]+)", line)) and start is not None:
            out.append((start, float(m[1])))
    return out


def duration(src: Path) -> float:
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(src)], capture_output=True, text=True).stdout)


def find_cuts(words: list[dict], sil: list[tuple[float, float]]):
    """The four cut points (before Part 1, 2, 3 and 4) and the words that showed where."""
    cuts, evidence = [], []
    first = next(s for s in words if re.search(r"turn to part (one|1)\b", s["text"], re.I))
    # "Now turn to Part 1." sits between a 2 s silence and a 5 s one (after which "Part 1." is said): the cut goes in the first of them.
    five = next((a, b) for a, b in sil if 4.5 <= b - a <= 6.0 and a >= first["start"])
    before = [e for a, e in sil if e <= five[0] and e - a >= 1.5]
    cuts.append(before[-1] - MARGIN); evidence.append(first["text"])
    for n in (1, 2, 3):
        end = next((s for s in words if re.search(rf"end of part ({NUMBER[n]})\b", s["text"], re.I)), None)
        if end:   # the usual way: "That is the end of Part N", then the check time
            gap = next((a, b) for a, b in sil if b - a >= MIN_LONG and end["end"] - 2 <= a <= end["end"] + 15)
            evidence.append(f"{end['text']}  [silence {gap[0]:.1f}-{gap[1]:.1f}]")
        else:     # the recogniser missed that sentence: the long silence that ends where the next part's announcement is heard
            nxt = next(s for s in words if re.match(rf"part ({NUMBER[n + 1] if n < 3 else 'four|4'})\b", s["text"], re.I))
            gap = next((a, b) for a, b in sil if b - a >= MIN_LONG and nxt["start"] - 3 <= b <= nxt["end"] + 3)
            evidence.append(f"(announcement) {nxt['text'][:40]}  [silence {gap[0]:.1f}-{gap[1]:.1f}]")
        cuts.append(gap[1] - MARGIN)
    return cuts, evidence


def cmd_map(book: str, test: int):
    folder, table, work = paths(book)
    name, audio, file = BOOKS[book]
    src = ROOT / "books" / name / audio / file(test)
    words = json.load(open(work / f"test-{test}-words.json"))["segments"]
    total = duration(src)
    cuts, evidence = find_cuts(words, silences(src))
    edges = [0.0, *cuts, total]
    entry = {"test": test, "source": f"books/{name}/{audio}/{file(test)}", "duration": round(total, 2),
             "intro": {"file": f"test-{test}/intro.ogg", "start": 0.0, "end": round(cuts[0], 2)},
             "parts": [{"part": i + 1, "file": f"test-{test}/part-{i + 1}.ogg", "start": round(edges[i + 1], 2), "end": round(edges[i + 2], 2), "found": evidence[i]} for i in range(4)]}
    data = json.load(open(table)) if table.exists() else {"tests": []}
    data["tests"] = sorted([t for t in data["tests"] if t["test"] != test] + [entry], key=lambda t: t["test"])
    json.dump(data, open(table, "w"), indent=1)
    print(f"test {test}: intro 0-{cuts[0]:.1f}; parts " + ", ".join(f"{p['start']:.1f}-{p['end']:.1f}" for p in entry["parts"]))


def cmd_cut(book: str, test: int):
    folder, table, _ = paths(book)
    entry = next(t for t in json.load(open(table))["tests"] if t["test"] == test)
    src = ROOT / entry["source"]
    (folder / f"test-{test}").mkdir(exist_ok=True)
    for row in [entry["intro"], *entry["parts"]]:
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", str(row["start"]), "-to", str(row["end"]), "-i", str(src), "-ac", "1", "-c:a", "libopus", "-b:a", "24k", "-application", "audio", str(folder / row["file"])], check=True)
        print(f"  {row['file']}: {duration(folder / row['file']):.1f} s")


def intro_cut(sil: list[tuple[float, float]]) -> float:
    """Where the test introduction ends: before "Now turn to Part 1", which sits between a 2 s silence and a 5 s one (after which "Part 1." is said)."""
    five = next((a, b) for a, b in sil if 4.5 <= b - a <= 6.0 and a >= 25)
    return [e for a, e in sil if e <= five[0] and e - a >= 1.5][-1] - MARGIN


def cmd_convert(book: str):
    """IELTS 20 and 19: their recordings are already one per part, but each test's Part 1 file starts with the test introduction, which is cut off as the intro."""
    folder, table, _ = paths(book)
    source, name_of = PER_PART[book]
    tests = []
    for n in range(1, 5):
        (folder / f"test-{n}").mkdir(parents=True, exist_ok=True)
        rows = []
        for m in range(1, 5):
            src = source / name_of(n, m)
            total = duration(src)
            cut = round(intro_cut(silences(src, d=0.3)), 2) if m == 1 else 0.0
            pieces = [("intro", 0.0, cut), ("part-1", cut, total)] if m == 1 else [(f"part-{m}", 0.0, total)]
            for name, start, end in pieces:
                out = folder / f"test-{n}" / f"{name}.ogg"
                subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", str(start), "-to", str(end), "-i", str(src), "-ac", "1", "-c:a", "libopus", "-b:a", "24k", "-application", "audio", str(out)], check=True)
                rows.append({"name": name, "file": f"test-{n}/{name}.ogg", "start": start, "end": round(end, 2), "source": f"books/Cambridge IELTS {book}/Audio/{name_of(n, m)}"})
                print(f"  {rows[-1]['file']}: {duration(out):.1f} s")
        intro = {k: v for k, v in rows[0].items() if k != "name"}
        tests.append({"test": n, "intro": intro, "parts": [{"part": i + 1, **{k: v for k, v in r.items() if k != "name"}} for i, r in enumerate(rows[1:])]})
    json.dump({"tests": tests}, open(table, "w"), indent=1)


def cmd_ear(book: str):
    """For each joint between two files: the last 6 s of one then the first 6 s of the next, as chained playback would sound, on one page."""
    folder, table, work = paths(book)
    out = work / "ear-check"
    out.mkdir(parents=True, exist_ok=True)
    rows = []
    for t in json.load(open(table))["tests"]:
        files = [t["intro"], *t["parts"]]
        for a, b in zip(files, files[1:]):
            if book in PER_PART and b["part"] != 1:   # IELTS 20 and 19: parts 1 to 4 are separate recordings: only the intro joint was cut by us
                continue
            clip = out / f"test-{t['test']}-{a['file'].split('/')[1][:-4]}-to-{b['file'].split('/')[1][:-4]}.mp3"
            da = duration(folder / a["file"])
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", str(max(0, da - 6)), "-i", str(folder / a["file"]), "-t", "6", "-i", str(folder / b["file"]), "-filter_complex", "[0:a][1:a]concat=n=2:v=0:a=1", "-ac", "1", "-b:a", "96k", str(clip)], check=True)
            rows.append((t["test"], a["file"].split("/")[1][:-4], b["file"].split("/")[1][:-4], clip.name))
    html = ["<!doctype html><meta charset=utf-8><title>Cuts to check</title><style>body{font:16px system-ui;max-width:42rem;margin:2rem auto;padding:0 1rem}li{margin:1rem 0}audio{display:block;width:100%}</style>",
            f"<h1>Cambridge IELTS {book}: check each cut by ear</h1><p>Each clip is 6 seconds before the joint and 6 seconds after it. The joint is in the middle (at 6 s). Good: the first half ends in silence or at the end of what is said; the second half starts in silence, or just before the new part's announcement is said, and never cuts a word off.</p><ol>"]
    html += [f"<li><b>Test {n}: end of {a} / start of {b}</b><audio controls preload=none src='{c}'></audio></li>" for n, a, b, c in rows]
    (out / "index.html").write_text("\n".join(html) + "</ol>")
    print(f"{len(rows)} clips: {out / 'index.html'}")


def problems(book: str) -> list[str]:
    folder, table, _ = paths(book)
    bad = []
    for t in json.load(open(table))["tests"]:
        if "duration" not in t:   # IELTS 20: every part is its own recording (Part 1's intro is cut from the same one)
            for row in [t["intro"], *t["parts"]]:
                f = folder / row["file"]
                if not f.exists(): bad.append(f"{row['file']} is missing")
                elif abs(duration(f) - (row["end"] - row["start"])) > 0.5: bad.append(f"{row['file']} is {duration(f):.1f} s, expected {row['end'] - row['start']:.1f}")
            for p in t["parts"]:
                if not 300 <= p["end"] - p["start"] <= 700: bad.append(f"test {t['test']} part {p['part']}: {p['end'] - p['start']:.0f} s is not a plausible part length")
            if abs(t["intro"]["end"] - t["parts"][0]["start"]) > 0.001: bad.append(f"test {t['test']}: the intro does not end where part 1 starts")
            continue
        rows = [t["intro"], *t["parts"]]
        if rows[0]["start"] != 0 or abs(rows[-1]["end"] - t["duration"]) > 0.05:
            bad.append(f"test {t['test']}: does not cover the whole recording")
        for a, b in zip(rows, rows[1:]):
            if abs(a["end"] - b["start"]) > 0.001:
                bad.append(f"test {t['test']}: {a['file']} and {b['file']} are not contiguous")
        for p in t["parts"]:
            if not 300 <= p["end"] - p["start"] <= 600:
                bad.append(f"test {t['test']} part {p['part']}: {p['end'] - p['start']:.0f} s is not between 5 and 10 minutes")
        for row in rows:
            f = folder / row["file"]
            if not f.exists():
                bad.append(f"{row['file']} is missing")
            elif abs(duration(f) - (row["end"] - row["start"])) > 0.5:
                bad.append(f"{row['file']} is {duration(f):.1f} s, expected {row['end'] - row['start']:.1f}")
    return bad


if __name__ == "__main__":
    cmd, book = sys.argv[1], sys.argv[2]
    if cmd == "map": cmd_map(book, int(sys.argv[3]))
    elif cmd == "cut": cmd_cut(book, int(sys.argv[3]))
    elif cmd == "convert": cmd_convert(book)
    elif cmd == "ear": cmd_ear(book)
    elif cmd == "check":
        found = problems(book)
        print("\n".join(found) if found else "ok")
        sys.exit(1 if found else 0)
