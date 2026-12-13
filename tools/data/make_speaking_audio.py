"""Renders the examiner's spoken questions for IELTS Speaking: one MP3 per card and voice, on this Mac, with the free Kokoro model.

Run from the workspace root (it needs packages the other tools do not, so it goes through uv; the model files are downloaded once, outside the project):

    uv run --python 3.12 --with kokoro-onnx --with soundfile python tools/data/make_speaking_audio.py --model-dir <folder> [--voices af_nicole,bf_emma] [--books ielts-cambridge-21]

Clips go to content/<book>/speaking-audio/<voice>/test-N/<card id>.ogg (Opus, 24 kbps mono) and each voice's sample to content/ielts-speaking-voices/<voice>.ogg.
A clip whose text, voice and settings are unchanged is skipped, so a run can be stopped and started again, and a corrected question renders alone.
The text read is the card's `spokenText` (src/engine/speaking.ts): the question, or the cue card line by line.
"""
import argparse, hashlib, json, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BOOKS = ['ielts-cambridge-21', 'ielts-cambridge-20', 'ielts-cambridge-19']
SAMPLE_LINE = 'Hello. I will be your examiner today.'   # the same line as SAMPLE_LINE in SpeakingControls.tsx
GAP_SECONDS = 0.6   # between the lines of a cue card
SETTINGS = 'kokoro-v1.0 speed1.0 gap0.6 loudnorm-I-19 opus-24k-voip-mono'


def cards(test: dict) -> list[tuple[str, str]]:
    """(card id, the lines the examiner reads), in the order of speakingCards() in src/engine/speaking.ts."""
    out = [(f'p1-{i + 1}', [q]) for i, q in enumerate(test['part1']['questions'])]
    p2 = test['part2']
    out.append(('p2', [p2['prompt'], 'You should say:', *p2['say'], p2['closing']]))
    for i, topic in enumerate(test['part3']):
        out += [(f'p3-{i + 1}-{j + 1}', [q]) for j, q in enumerate(topic['questions'])]
    return out


def render(kokoro, voice: str, lines: list[str], target: Path):
    import numpy as np, soundfile as sf
    lang = 'en-gb' if voice[0] == 'b' else 'en-us'
    parts, rate = [], 24000
    for i, line in enumerate(lines):
        samples, rate = kokoro.create(line, voice=voice, speed=1.0, lang=lang)
        parts += [samples] + ([np.zeros(int(rate * GAP_SECONDS), dtype=samples.dtype)] if i < len(lines) - 1 else [])
    with tempfile.TemporaryDirectory() as tmp:
        wav, part = Path(tmp) / 'clip.wav', target.with_suffix('.part.ogg')
        sf.write(wav, np.concatenate(parts), rate)
        target.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav), '-af', 'loudnorm=I=-19:TP=-2:LRA=7', '-ac', '1', '-c:a', 'libopus', '-b:a', '24k', '-application', 'voip', '-f', 'ogg', str(part)], check=True)
        part.rename(target)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--model-dir', required=True)
    ap.add_argument('--voices', help='comma-separated voice ids; default: every voice in voices.json')
    ap.add_argument('--books', default=','.join(BOOKS))
    args = ap.parse_args()
    from kokoro_onnx import Kokoro
    model = Path(args.model_dir)
    kokoro = Kokoro(str(model / 'kokoro-v1.0.onnx'), str(model / 'voices-v1.0.bin'))
    catalog = json.loads((ROOT / 'content/ielts-speaking-voices/voices.json').read_text())
    voices = args.voices.split(',') if args.voices else [v['id'] for v in catalog['voices']]
    for voice in voices:
        sample = ROOT / 'content/ielts-speaking-voices' / f'{voice}.ogg'
        if not sample.exists():
            render(kokoro, voice, [SAMPLE_LINE], sample)
        for book in args.books.split(','):
            folder = ROOT / 'content' / book / 'speaking-audio' / voice
            marks_file = folder / 'marks.json'
            marks = json.loads(marks_file.read_text()) if marks_file.exists() else {}
            for file in sorted((ROOT / 'content' / book / 'speaking').glob('test-*.json')):
                test = json.loads(file.read_text())
                for card_id, lines in cards(test):
                    key = f"test-{test['test']}/{card_id}"
                    mark = hashlib.sha1(json.dumps([SETTINGS, lines]).encode()).hexdigest()
                    target = folder / f'{key}.ogg'
                    if target.exists() and marks.get(key) == mark:
                        continue
                    render(kokoro, voice, lines, target)
                    marks[key] = mark
                    marks_file.write_text(json.dumps(marks, indent=0))
            print(f'{voice} {book} done', flush=True)


if __name__ == '__main__':
    sys.exit(main())
