"""Checks the cut audio by listening to it: the first 40 seconds of every part file must contain that part's own announcement.

Run: uv run --python 3.11 --with faster-whisper --with "huggingface_hub<1.0" tools/data/verify_ielts_audio_cuts.py <book>
Where a book has an intro (IELTS 21) it must open with the test's own introduction ("This is the IELTS Listening Test"); part N must say "Part N" (Part 1 says "Now turn to Part 1").
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from faster_whisper import WhisperModel

ROOT = Path(__file__).resolve().parents[2]
WORD = {1: "one|1", 2: "two|2", 3: "three|3", 4: "four|4"}


def main(book: str) -> int:
    folder = ROOT / "content" / f"ielts-cambridge-{book}" / "audio"
    model, failed = WhisperModel("tiny.en", device="cpu", compute_type="int8"), 0
    for t in json.load(open(folder / "parts.json"))["tests"]:
        checks = [(t["intro"], r"this is the IELTS Listening Test")] if t["intro"] else []   # IELTS 20 has no intro: each part is its own recording
        for row, want in checks + [(p, rf"\bpart ({WORD[p['part']]})\b") for p in t["parts"]]:
            with tempfile.TemporaryDirectory() as tmp:
                clip = Path(tmp) / "clip.mp3"
                subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(folder / row["file"]), "-t", "40", "-c", "copy", str(clip)], check=True)
                text = " ".join(s.text for s in model.transcribe(str(clip), language="en")[0])
            ok = bool(re.search(want, text, re.I))
            failed += not ok
            print(("ok   " if ok else "FAIL ") + f"test {t['test']} {row['file'].split('/')[1]:12s} {text[:90]!r}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
