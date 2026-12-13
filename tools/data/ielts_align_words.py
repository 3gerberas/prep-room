"""Times every word of an IELTS Listening audioscript against its recording, and finds the narrator's spoken instructions.

Run from the workspace root (the speech recogniser runs on this Mac, nothing is uploaded):
  uv run --python 3.11 --with faster-whisper --with "huggingface_hub<1.0" tools/data/ielts_align_words.py <book number> <test> [part ...]

For each part it reads `content/ielts-cambridge-<book>/audio/test-<test>/part-<n>.ogg`, lets the recogniser (faster-whisper, tiny English model) write the words with their times
(cached in `audio/work/asr/`), matches those words to the book's audioscript in `listening/test-<test>.json`, and writes `audio/test-<test>/part-<n>.words.json`:
  turns: for each audioscript turn, the start second of each of its words (words are the turn's text with the {n} markers taken out, split on spaces)
  narrator: the examiner's spoken instructions the book does not print, each placed before a turn (`before`), or inside the turn it interrupts (`before` and `at`, the number
            of that turn's words said first), with its words' start seconds
  coverage: the share of the book's words that matched a heard word (the rest are timed by their neighbours)
  silent: only when the recording has a long stretch with no sound where printed words belong (`from`, `to` in seconds)

The recogniser's plain pass skips speech that follows a long silence (the narrator's "Before you hear the rest of the talk..."), so a second pass hears again, with the
recogniser's own voice filter, every stretch of sound the first pass left without words (`audio/work/asr/test-N-part-M.fill.json`). It needs `ffmpeg` on PATH.
"""
import difflib
import functools
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NARRATOR = re.compile(r"(questions? [\w-]+ (to|and|through) [\w-]+|you will hear|you now have|check your answers|before you hear|that is the end|now turn to|now listen|listen and answer|part (one|two|three|four|1|2|3|4)\b|seconds to look)", re.I)


def norm(word: str) -> str:
    return re.sub(r"[^a-z0-9]", "", word.lower().replace("£", "").replace("’", ""))


def book_words(turns: list[dict]) -> list[tuple[int, str]]:
    """Each word of each turn as (turn index, word), split exactly as the page splits it."""
    return [(i, w) for i, t in enumerate(turns) for piece in re.split(r"\{\d+\}", t["text"]) for w in piece.split()]


@functools.cache
def model():
    from faster_whisper import WhisperModel
    return WhisperModel("tiny.en", device="cpu", compute_type="int8")


def listen(audio: Path, voice_filter: bool) -> list[dict]:
    segments, _ = model().transcribe(str(audio), language="en", word_timestamps=True, vad_filter=voice_filter, condition_on_previous_text=False)
    return [{"w": w.word.strip(), "s": round(w.start, 2), "e": round(w.end, 2)} for seg in segments for w in seg.words]


def length(audio: Path) -> float:
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(audio)], capture_output=True, text=True).stdout)


def silences(audio: Path, noise_db: int, least: float) -> list[tuple[float, float]]:
    """The stretches of the recording quieter than `noise_db` for at least `least` seconds (the last one may run to the end)."""
    log = subprocess.run(["ffmpeg", "-v", "info", "-i", str(audio), "-af", f"silencedetect=noise={noise_db}dB:d={least}", "-f", "null", "-"], capture_output=True, text=True).stderr
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
    return list(zip(starts, ends + [length(audio)] * (len(starts) - len(ends))))


def skipped(audio: Path, heard: list[dict]) -> list[tuple[float, float]]:
    """Stretches of sound, at least 2 s, that the first pass wrote (almost) no words for, with stretches under 1.5 s apart joined."""
    sound, at = [], 0.0
    for a, b in silences(audio, -50, 0.4):
        sound.append((at, a))
        at = b
    sound.append((at, length(audio)))
    covered = lambda a, b: sum(max(0, min(b, h["e"] + 0.3) - max(a, h["s"] - 0.3)) for h in heard)
    joined: list[tuple[float, float]] = []
    for a, b in sound:
        if b - a < 2.0 or covered(a, b) >= 0.25 * (b - a):
            continue
        if joined and a - joined[-1][1] < 1.5:
            joined[-1] = (joined[-1][0], b)
        else:
            joined.append((a, b))
    return joined


def fill_gaps(audio: Path, heard: list[dict]) -> list[dict]:
    """The words the first pass skipped: each skipped stretch (and 3 s before it) is heard again with the recogniser's voice filter."""
    added: list[dict] = []
    for a, b in skipped(audio, heard):
        start = max(a - 3, 0.0)
        with tempfile.TemporaryDirectory() as folder:
            clip = Path(folder) / "clip.wav"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(start), "-t", str(b - start + 2), "-i", str(audio), str(clip)], check=True)
            words = listen(clip, True)
        for w in words:
            s, e = round(w["s"] + start, 2), round(w["e"] + start, 2)
            if a - 0.7 <= s <= b + 0.7 and not any(h["s"] - 0.05 < s < h["e"] for h in heard + added):
                added.append({"w": w["w"], "s": s, "e": e})
    return added


def heard_words(cache: Path) -> list[dict]:
    """The recogniser's words for a part: its first pass and the words the second pass added."""
    return sorted(json.loads(cache.read_text()) + json.loads(cache.with_suffix(".fill.json").read_text()), key=lambda h: h["s"])


def hear(audio: Path, cache: Path) -> list[dict]:
    if not cache.exists():
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(listen(audio, False)))
    fill = cache.with_suffix(".fill.json")
    if not fill.exists():
        fill.write_text(json.dumps(fill_gaps(audio, json.loads(cache.read_text()))))
    return heard_words(cache)


def matched_blocks(a: list[str], b: list[str]) -> list[difflib.Match]:
    """The runs of book words (a) found in the heard words (b). A run of 3 words or fewer counts only when a run of 4 or more lies within 10 words of it in both, so a
    phrase the narrator happens to share with the dialogue ("a short phrase") does not pull the dialogue over the narrator."""
    raw = [k for k in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks() if k.size >= 2 or (k.size == 1 and len(a[k.a]) > 4)]
    solid = [k for k in raw if k.size >= 4]
    close = lambda k, s: s.a - (k.a + k.size) <= 10 and k.a - (s.a + s.size) <= 10 and s.b - (k.b + k.size) <= 10 and k.b - (s.b + s.size) <= 10
    return [k for k in raw if k.size >= 4 or any(close(k, s) for s in solid)]


def align(turns: list[dict], heard: list[dict]) -> dict:
    book = book_words(turns)
    a = [norm(w) for _, w in book]
    b = [norm(h["w"]) for h in heard]
    matched: dict[int, int] = {}   # book word index -> heard word index
    for block in matched_blocks(a, b):
        for k in range(block.size):
            matched[block.a + k] = block.b + k
    start = [0.0] * len(book)
    anchors = sorted(matched)
    for i in anchors:
        start[i] = heard[matched[i]]["s"]
    first = heard[0]["s"] if heard else 0.0
    last = heard[-1]["e"] if heard else 0.0
    turn_of = [t for t, _ in book]
    take = lambda j: 0.08 * len(a[j]) + 0.15   # about how long a word takes to say
    i = 0
    while i < len(book):
        if i in matched:
            i += 1
            continue
        j = i
        while j < len(book) and j not in matched:
            j += 1
        run = list(range(i, j))   # book words nobody heard, between two heard ones
        prev, nxt = (i - 1 if i > 0 else None), (j if j < len(book) else None)
        lo = heard[matched[prev]]["e"] if prev is not None else first
        hi = heard[matched[nxt]]["s"] if nxt is not None else last
        total = sum(take(k) for k in run)
        if hi - lo <= total * 1.5:   # no pause in between: share the gap out by word length
            before = 0.0
            for k in run:
                start[k] = round(lo + (hi - lo) * before / max(total, 1e-9), 2)
                before += take(k)
        else:   # a pause in between (the narrator, the time to read questions): words of the turn that came first follow it, words of the turn that came next lead into the one after
            ahead = [k for k in run if nxt is not None and turn_of[k] == turn_of[nxt] and not (prev is not None and turn_of[k] == turn_of[prev])]
            if prev is None:   # nothing printed comes first, so every word leads into the speech that follows (not forward from the start over the narrator)
                ahead = list(run)
            t = lo
            for k in [k for k in run if k not in ahead]:   # the rest of the turn before the pause, and short turns the recogniser missed, which follow the speech before it
                start[k] = round(t, 2); t += take(k)
            t2 = hi
            for k in reversed(ahead):   # the start of the turn after the pause leads into the speech after it
                t2 -= take(k); start[k] = round(t2, 2)
        i = j
    for i in range(1, len(start)):   # never run backwards
        start[i] = max(start[i], start[i - 1])
    turn_starts: list[list[float]] = [[] for _ in turns]
    for (t, _), s in zip(book, start):
        turn_starts[t].append(round(s, 2))
    used = set(matched.values())
    return {"turns": turn_starts, "matched": len(matched), "total": len(book), "unmatched_heard": [k for k in range(len(heard)) if k not in used]}


def narrator(heard: list[dict], unmatched: list[int], turn_starts: list[list[float]]) -> list[dict]:
    """Runs of heard words that are not in the book's text and read like the examiner's instructions."""
    runs: list[list[int]] = []
    for k in unmatched:
        if runs and k == runs[-1][-1] + 1 and heard[k]["s"] - heard[runs[-1][-1]]["e"] < 1.2:
            runs[-1].append(k)
        else:
            runs.append([k])
    found = []
    for run in runs:
        words = [heard[k] for k in run]
        cut = next((i + 1 for i, w in enumerate(words) if re.search(r"[.?!]$", w["w"])), 0)   # the last words of the conversation can stick to the front of the announcement
        if 0 < cut < len(words) and not NARRATOR.search(" ".join(w["w"] for w in words[:cut])):
            words = words[cut:]
        tokens: list[tuple[str, float]] = []
        for w in words:   # "11 -16" is heard as two words; it reads "11 to 16" (the new word takes the time of the one it came from)
            m = re.fullmatch(r"-(\d+)", w["w"])
            if m and tokens and tokens[-1][0].isdigit():
                tokens += [("to", w["s"]), (m.group(1), w["s"])]
            else:
                tokens.append((w["w"], w["s"]))
        text = " ".join(t for t, _ in tokens)
        if len(words) >= 4 and NARRATOR.search(text):
            line = {"before": 0, "start": words[0]["s"], "end": words[-1]["e"], "text": text, "words": [t for _, t in tokens]}
            inside = next((i for i, ts in enumerate(turn_starts) if ts and ts[0] < line["start"] and ts[-1] > line["end"]), None)   # a printed turn can run across the narrator's break
            if inside is None:
                line["before"] = next((i for i, ts in enumerate(turn_starts) if ts and ts[0] >= line["start"]), len(turn_starts))
            else:
                line["before"], line["at"] = inside, sum(1 for t in turn_starts[inside] if t < line["start"])
            found.append(line)
    return found


def silent(audio: Path, turn_starts: list[list[float]]) -> list[dict]:
    """Stretches of 10 s or more with no sound where at least 3 printed words are timed: the recording does not hold those lines."""
    stretches = [(a, b) for a, b in silences(audio, -60, 10) if sum(a + 0.5 < t < b - 0.5 for ts in turn_starts for t in ts) >= 3]
    return [{"from": round(a, 1), "to": round(b, 1)} for a, b in stretches]


NUMBER_WORDS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split())}


def number(word: str) -> int | None:
    return int(word) if word.isdigit() else NUMBER_WORDS.get(word.lower()) or {"thirty": 30, "forty": 40}.get(word.lower())


def check_ranges(said: list[dict], data: dict, part: str) -> list[str]:
    """Question ranges the narrator names ("questions 7 to 10") that are not questions of this part."""
    mine = {q for p in data["passages"] if str(p["number"]) == part for g in p["groups"] for q in range(g["from"], g["to"] + 1)}
    wrong = []
    for line in said:
        for a, b in re.findall(r"questions? ([\w-]+) (?:to|and|through) ([\w-]+)", line["text"], re.I):
            lo, hi = number(a), number(b)
            if lo is None or hi is None or not {lo, hi} <= mine:
                wrong.append(f"{a} to {b}")
    return wrong


def main(book: str, test: str, parts: list[str]) -> None:
    folder = ROOT / "content" / f"ielts-cambridge-{book}"
    data = json.loads((folder / "listening" / f"test-{test}.json").read_text())
    for part in parts or ["1", "2", "3", "4"]:
        turns = next(p for p in data["passages"] if str(p["number"]) == part)["transcript"]
        audio = folder / "audio" / f"test-{test}" / f"part-{part}.ogg"
        heard = hear(audio, folder / "audio" / "work" / "asr" / f"test-{test}-part-{part}.json")
        result = align(turns, heard)
        coverage = round(result["matched"] / max(result["total"], 1), 3)
        said = narrator(heard, result["unmatched_heard"], result["turns"])
        out = {"source": "the tiny English speech recogniser, matched to the book's audioscript", "coverage": coverage, "turns": result["turns"], "narrator": said}
        if (quiet := silent(audio, result["turns"])):
            out["silent"] = quiet
        (folder / "audio" / f"test-{test}" / f"part-{part}.words.json").write_text(json.dumps(out, separators=(",", ":")))
        print(f"part {part}: {result['total']} words, {coverage:.0%} matched, {len(said)} narrator lines")
        wrong = check_ranges(said, data, part)
        if wrong:
            print("   CHECK the narrator's question numbers:", wrong)
        for line in said:
            where = f"before turn {line['before']}" + (f" after its word {line['at']}" if "at" in line else "")
            print(f"   [{line['start']:.1f}s {where}] {line['text']}")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3:])
