"""Time-stamps the speech in an IELTS Listening recording with a small speech recogniser that runs on this Mac (faster-whisper, tiny English model).

Run: uv run --python 3.11 --with faster-whisper --with "huggingface_hub<1.0" tools/data/ielts_audio_words.py <recording.mp3> <out.json>
(The older huggingface_hub is pinned because its newest release fails to download the model.) The output is a list of {start, end, text} segments. Used only to find where each part's announcement is; nothing leaves the machine
(the model is downloaded once from the public model host).
"""
import json
import sys

from faster_whisper import WhisperModel


def main(src: str, out: str) -> None:
    model = WhisperModel("tiny.en", device="cpu", compute_type="int8")
    segments, info = model.transcribe(src, language="en", vad_filter=False, condition_on_previous_text=False)
    rows = [{"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip()} for s in segments]
    json.dump({"source": src, "duration": round(info.duration, 1), "segments": rows}, open(out, "w"), indent=1)
    print(f"{len(rows)} segments, {info.duration:.0f} s")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
