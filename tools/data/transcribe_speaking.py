"""Writes out what you said in your saved Speaking answers, so you can read them and spot the errors. Everything runs on this Mac; nothing is uploaded.

The Speaking window's "Save Recordings to This Mac" button writes each answer (audio and a small .json note with its question) to `speaking-recordings/`. This reads them, listens
with the faster-whisper model `small.en` (downloaded once, about 480 MB, from Hugging Face), and writes `speaking-recordings/report.html`: for each answer its question, your words,
and your recording to replay (click a word to hear it). From the model's words it marks fillers (um, uh), pauses of 1.2 s or more, a word said twice in a row, and words the model
was unsure of. A speech model tends to tidy mistakes, so it is set to keep what was said (fillers kept, no earlier sentence to lean on); listen where a sentence reads too neatly.

Run from the workspace root:
  uv run --python 3.11 --with faster-whisper --with "huggingface_hub<1.0" tools/data/transcribe_speaking.py [folder] [--model small.en] [--again] [--no-open]
Answers already written (`<name>.words.json`) are not heard again unless `--again`. The report opens in the Mac's browser when it is written (`--no-open` leaves it).
"""
import html
import json
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AUDIO = (".webm", ".ogg", ".m4a", ".mp4", ".wav")
FILLERS = {"um", "umm", "uh", "uhm", "er", "erm", "ah", "hmm", "mm"}
PAUSE = 1.2   # seconds of silence between two words that is shown as a pause
UNSURE = 0.6   # a word the model gives less than this chance is shown as one it was unsure of
LEAN = "Umm, let me think. Uh, so, I, I went there, er, last week, you know."   # a spoken, hesitant sample: it keeps the model from tidying fillers and repeats away


def hear(model, audio: Path) -> list[dict]:
    segments, _ = model.transcribe(str(audio), language="en", beam_size=5, word_timestamps=True, condition_on_previous_text=False, vad_filter=False, initial_prompt=LEAN)
    return [{"w": w.word.strip(), "s": round(w.start, 2), "e": round(w.end, 2), "p": round(w.probability, 2)} for seg in segments for w in seg.words if w.word.strip()]


def jobs(folder: Path) -> list[Path]:
    """The recordings in the folder, oldest name first (a note `<name>.json` is read beside each when there is one)."""
    return sorted(p for p in folder.iterdir() if p.suffix in AUDIO and not p.name.startswith("."))


def note_of(audio: Path) -> dict:
    note = audio.with_suffix(".json")
    return json.loads(note.read_text()) if note.exists() else {"label": audio.stem, "question": "", "book": "", "mode": ""}


def words_of(audio: Path, model_name: str, again: bool) -> list[dict]:
    cache = audio.with_suffix(".words.json")
    if cache.exists() and not again:
        print(f"reading {audio.name} (heard before)", flush=True)
        return json.loads(cache.read_text())
    print(f"hearing {audio.name} ...", flush=True)
    from faster_whisper import WhisperModel
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    words = hear(model, audio)
    cache.write_text(json.dumps(words))
    return words


def marked(words: list[dict]) -> str:
    """The answer as HTML: each word a span to click (its start second), with fillers, pauses, repeats and unsure words marked."""
    out, last = [], None
    for i, w in enumerate(words):
        norm = re.sub(r"[^a-z']", "", w["w"].lower())
        if i and w["s"] - words[i - 1]["e"] >= PAUSE:
            out.append(f'<span class="pause">[pause {w["s"] - words[i - 1]["e"]:.1f} s]</span>')
        kinds = [k for k, hit in (("filler", norm in FILLERS), ("repeat", bool(norm) and norm == last), ("unsure", w["p"] < UNSURE)) if hit]
        tip = f' title="the model was {round((1 - w["p"]) * 100)}% unsure"' if "unsure" in kinds else ""
        out.append(f'<span class="w {" ".join(kinds)}" data-t="{w["s"]}"{tip}>{html.escape(w["w"])}</span>')
        last = norm
    return " ".join(out)


def figures(words: list[dict], seconds: float) -> str:
    if not words:
        return "No speech was heard."
    fillers = sum(re.sub(r"[^a-z']", "", w["w"].lower()) in FILLERS for w in words)
    pauses = sum(words[i]["s"] - words[i - 1]["e"] >= PAUSE for i in range(1, len(words)))
    speaking = max(words[-1]["e"] - words[0]["s"], 1)
    return f'{len(words)} words, {len(words) / speaking * 60:.0f} words a minute, {fillers} {"filler" if fillers == 1 else "fillers"}, {pauses} long {"pause" if pauses == 1 else "pauses"}'


def card(audio: Path, note: dict, words: list[dict]) -> str:
    when = note.get("recordedAt", "")
    try:
        when = datetime.fromisoformat(when.replace("Z", "+00:00")).astimezone().strftime("%d %b %Y, %H:%M")
    except ValueError:
        pass
    head = " · ".join(x for x in (note.get("book"), f'Test {note["test"]}' if "test" in note else "", note.get("label"), note.get("mode"), when) if x)
    question = f'<p class="q">{html.escape(note["question"]).replace(chr(10), "<br>")}</p>' if note.get("question") else ""
    text = marked(words) if words else "<span class='none'>No speech was heard.</span>"
    return (f'<article><h2>{html.escape(head)}</h2>{question}<audio controls preload="none" src="{html.escape(audio.name)}"></audio>'
            f'<p class="answer">{text}</p><p class="figures">{figures(words, note.get("seconds", 0))}</p></article>')


PAGE = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Speaking Answers · Prep Room</title>
<style>
:root { --ink:#1b2333; --ink2:#4b566b; --line:#d8deea; --bg:#f3f5f9; --pen:#2342a6; --bad:#b23a2e; --warn:#8a6100; }
body { margin:0; background:var(--bg); color:var(--ink); font:17px/1.65 system-ui, sans-serif; } main { max-width:46rem; margin:0 auto; padding:24px 16px 64px; }
h1 { font:700 2rem/1.2 Georgia, serif; margin:0 0 8px; } .intro { color:var(--ink2); margin:0 0 24px; }
article { background:#fff; border:1px solid var(--line); border-radius:12px; padding:16px 18px; margin:0 0 16px; } h2 { font-size:1rem; margin:0 0 6px; }
.q { color:var(--ink2); margin:0 0 10px; font-size:.95rem; } audio { width:100%; margin:4px 0 10px; } .answer { margin:0 0 8px; font-size:1.05rem; }
.w { cursor:pointer; border-radius:4px; } .w:hover { background:#e8ecf8; } .w.filler { color:var(--warn); background:#fff3d6; } .w.repeat { color:var(--bad); background:#fbe9e6; }
.w.unsure { border-bottom:2px dotted var(--bad); } .w.playing { background:#cfd9f6; } .pause { color:var(--ink2); font-size:.85rem; margin:0 2px; } .figures { color:var(--ink2); font-size:.9rem; margin:0; } .none { color:var(--ink2); }
.key span { margin-right:14px; }
</style><main><h1>Speaking Answers</h1>
<p class="intro">What the speech model heard in your recordings, under each question. A speech model tends to tidy mistakes, so where a sentence reads too neatly, listen to it: click any word to hear that moment.</p>
<p class="intro key"><span class="w filler">filler</span><span class="w repeat">word said twice</span><span class="w unsure">the model was unsure</span><span class="pause">[pause]</span></p>
@@CARDS@@
</main><script>
document.querySelectorAll('article').forEach(a => { const audio = a.querySelector('audio'); a.querySelectorAll('.w').forEach(w => w.addEventListener('click', () => { audio.currentTime = Number(w.dataset.t); audio.play(); }));
  audio.addEventListener('timeupdate', () => { let now = null; a.querySelectorAll('.w').forEach(w => { if (Number(w.dataset.t) <= audio.currentTime) now = w; w.classList.remove('playing'); }); if (now && !audio.paused) now.classList.add('playing'); }); });
</script></html>
"""


def main(argv: list[str]) -> None:
    again = "--again" in argv
    model = argv[argv.index("--model") + 1] if "--model" in argv else "small.en"
    args = [a for i, a in enumerate(argv) if not a.startswith("-") and (i == 0 or argv[i - 1] != "--model")]   # (the folder is the one thing that is not a switch)
    folder = Path(args[0]) if args else ROOT / "speaking-recordings"
    found = jobs(folder)
    if not found:
        sys.exit(f"No recordings in {folder}. Press Save Recordings to This Mac in the Speaking window first.")
    cards = []
    for audio in found:
        words = words_of(audio, model, again)
        audio.with_suffix(".txt").write_text(" ".join(w["w"] for w in words) + "\n")
        cards.append(card(audio, note_of(audio), words))
    report = folder / "report.html"
    report.write_text(PAGE.replace("@@CARDS@@", "\n".join(cards)))
    print(f"{len(found)} answers written to {report}")
    if "--no-open" not in argv:
        subprocess.run(["open", str(report)], check=False)


if __name__ == "__main__":
    main(sys.argv[1:])
