"""The speech model kept running for the launcher (`app/src/offline/speakingTranscribe.ts`), so the Speaking window can transcribe an answer a few seconds after it is recorded.

Reads one JSON request per line on stdin, {"id": 1, "file": "/path/answer.webm"}, and answers one JSON line each on stdout: {"id": 1, "words": [{"w", "s", "e", "p"}]} or {"id": 1, "error": "..."}.
Prints {"ready": true} once the model (faster-whisper `small.en`, the one `transcribe_speaking.py` downloads) is loaded. Offline: it never downloads. The listening settings are the tool's own.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from transcribe_speaking import hear  # noqa: E402


def main() -> None:
    from faster_whisper import WhisperModel
    model = WhisperModel("small.en", device="cpu", compute_type="int8")
    print(json.dumps({"ready": True}), flush=True)
    for line in sys.stdin:
        request = json.loads(line)
        try:
            answer = {"id": request["id"], "words": hear(model, Path(request["file"]))}
        except Exception as e:   # one bad recording must not stop the model
            answer = {"id": request["id"], "error": f"{type(e).__name__}: {e}"}
        print(json.dumps(answer), flush=True)


if __name__ == "__main__":
    main()
