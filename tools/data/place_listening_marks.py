"""Places the answer marks of IELTS Listening audioscripts: `{n}` is the number of the question whose answer is heard right after it.

The book prints each question number in the margin of the line that holds the underlined answer; the first loading put the number at the end of that line. A mark belongs
directly before the answer (the user, 2026-11-24). Run from the workspace root (standard library only):
  python3 tools/data/place_listening_marks.py <book> [test ...]            show what would move (nothing is written)
  python3 tools/data/place_listening_marks.py <book> [test ...] --write    move the marks in `content/ielts-cambridge-<book>/listening/test-N.json`

Two ways of placing, neither changes any word of the audioscript (the timing files count words, not marks):
  - a word or number answer: the key's answer is found in the text, and the question's mark goes directly before it when exactly one place within 40 words of the old mark says it;
  - everything else (a letter answer, an answer the audio writes differently, an answer said twice) is placed by hand in `tools/data/ielts-listening-marks.json`, read from the underlined
    words of the book: {"<book>": {"<test>": [{"part": 3, "q": [21, 22], "before": ["play around with", "something appetising"]}]}}. Each phrase must occur once in the part; each
    place gets every number in `q` (a choose-two pair has both); all earlier marks of those questions in that part are removed.
"""
import itertools
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HAND = ROOT / "tools" / "data" / "ielts-listening-marks.json"
TOKEN = re.compile(r"\{\d+\}|[^\s{]+")
REACH = 40   # words from the old mark within which the answer is looked for


def pieces(text: str) -> list[str]:
    """A phrase as the lowercase letters and digits of each of its words, hyphenated words split ("sixty-nine" is two)."""
    return [p for w in text.split() for p in (re.sub(r"[^a-z0-9]", "", x.lower().replace("’", "")) for x in w.split("-")) if p]


def forms(answer: str) -> list[list[str]]:
    """What a key's answer may be said as: each "/" alternative, with each bracketed part kept or dropped ("locker(s)", "(the) 5(th) (of) May")."""
    out = []
    for alternative in answer.split("/"):
        parts = re.split(r"(\([^)]*\))", alternative)
        optional = [i for i, p in enumerate(parts) if p.startswith("(")]
        for keep in itertools.product([0, 1], repeat=len(optional)):
            chosen = dict(zip(optional, keep))
            words = pieces("".join(p[1:-1] if chosen.get(i) else "" if i in chosen else p for i, p in enumerate(parts)))
            if words and words not in out:
                out.append(words)
    return out


def is_letter(answers: list[str]) -> bool:
    return all(re.fullmatch(r"[A-H](/[A-H])*", a.strip()) for a in answers)


class Part:
    """One part's audioscript as a flat list of tokens (words and marks), edited by character in the turns' texts."""

    def __init__(self, turns: list[dict]):
        self.turns = turns

    def tokens(self) -> list[dict]:
        return [{"turn": i, "start": m.start(), "end": m.end(), "text": m.group(), "mark": m.group().startswith("{")} for i, t in enumerate(self.turns) for m in TOKEN.finditer(t["text"])]

    def words(self) -> list[dict]:
        """The word tokens, each with its sub-pieces' text, and the position among the part's words."""
        return [t for t in self.tokens() if not t["mark"]]

    def marks_of(self, q: int) -> list[dict]:
        return [t for t in self.tokens() if t["mark"] and int(t["text"][1:-1]) == q]

    def flat(self) -> tuple[list[str], list[int]]:
        """Every word's pieces in one list, and for each the index of its word."""
        flat, owner = [], []
        for i, w in enumerate(self.words()):
            for p in pieces(w["text"]):
                flat.append(p)
                owner.append(i)
        return flat, owner

    def find(self, phrase: list[str]) -> list[int]:
        """The word index where each occurrence of a phrase (as pieces) begins."""
        flat, owner = self.flat()
        return [owner[s] for s in range(len(flat) - len(phrase) + 1) if flat[s:s + len(phrase)] == phrase]

    def remove(self, mark: dict) -> None:
        text = self.turns[mark["turn"]]["text"]
        a, b = mark["start"], mark["end"]
        if a > 0 and text[a - 1] == " ":
            a -= 1
        elif b < len(text) and text[b] == " ":
            b += 1
        self.turns[mark["turn"]]["text"] = text[:a] + text[b:]

    def insert_before(self, word_index: int, numbers: list[int]) -> None:
        w = self.words()[word_index]
        text = self.turns[w["turn"]]["text"]
        self.turns[w["turn"]]["text"] = text[:w["start"]] + "".join(f"{{{n}}} " for n in numbers) + text[w["start"]:]


def word_index_after(part: Part, mark: dict) -> int:
    """The index of the first word after a mark."""
    tokens = part.tokens()
    at = next(i for i, t in enumerate(tokens) if t is not None and t["turn"] == mark["turn"] and t["start"] == mark["start"])
    return sum(1 for t in tokens[:at] if not t["mark"])


def automatic(part: Part, answers: dict[str, list[str]], skip: set[int]) -> tuple[list[tuple[int, int, int]], list[int]]:
    """For each mark of a word or number question: (question, which of its marks, word index where it should stand), and the questions that need placing by hand."""
    moves, hand = [], []
    questions = sorted({int(t["text"][1:-1]) for t in part.tokens() if t["mark"]})
    for q in questions:
        if q in skip or is_letter(answers[str(q)]):
            continue
        wanted = [f for a in answers[str(q)] for f in forms(a)]
        for k, mark in enumerate(part.marks_of(q)):
            here = word_index_after(part, mark)
            places = sorted({s for f in wanted for s in part.find(f) if abs(s - here) <= REACH})
            if len(places) == 1:
                moves.append((q, k, places[0]))
            else:
                hand.append(q)
    return moves, sorted(set(hand))


def misplaced(part: Part, answers: dict[str, list[str]]) -> list[int]:
    """The word and number questions whose mark is not directly before the answer, where the text says the answer in exactly one place near the mark."""
    moves, _ = automatic(part, answers, set())
    return sorted({q for q, k, target in moves if word_index_after(part, part.marks_of(q)[k]) != target})


def place(part: Part, answers: dict[str, list[str]], by_hand: list[dict]) -> tuple[int, list[int]]:
    moved = 0
    handled = {q for h in by_hand for q in h["q"]}
    for h in by_hand:
        for q in h["q"]:
            for mark in reversed(part.marks_of(q)):
                part.remove(mark)
        for phrase in h["before"]:
            lead, bar, rest = phrase.partition("|")   # "It's |Kaeden": the mark goes at the bar; with no bar it goes before the phrase
            if not bar:
                lead, rest = "", phrase
            found = part.find(pieces(lead + rest))
            if len(found) != 1:
                raise SystemExit(f"part {h['part']} questions {h['q']}: \"{phrase}\" occurs {len(found)} times, it must occur once")
            part.insert_before(found[0] + len(lead.split()), sorted(h["q"]))
            moved += 1
    moves, hand = automatic(part, answers, handled)
    for q, k, target in moves:
        if word_index_after(part, part.marks_of(q)[k]) != target:
            mark = part.marks_of(q)[k]
            part.remove(mark)
            # the target index counts words only, so removing a mark does not move it
            part.insert_before(target, [q])
            moved += 1
    return moved, hand


def show(part: Part, q: int) -> str:
    text = " ".join(t["text"] for t in part.turns)
    m = re.search(rf"(\S+\s+){{0,5}}\{{{q}\}}(\s+\S+){{0,5}}", text)
    return m.group().replace("\n", " ") if m else "?"


def main(argv: list[str]) -> None:
    write = "--write" in argv
    args = [a for a in argv if not a.startswith("-")]
    book, tests = args[0], args[1:] or ["1", "2", "3", "4"]
    hand_all = json.loads(HAND.read_text()) if HAND.exists() else {}
    for t in tests:
        file = ROOT / "content" / f"ielts-cambridge-{book}" / "listening" / f"test-{t}.json"
        data = json.loads(file.read_text())
        if data.get("copy"):
            print(f"test {t}: a copy's own audioscript marks nothing")
            continue
        total, left = 0, []
        for passage in data["passages"]:
            part = Part(passage["transcript"])
            before = {q: show(part, q) for q in range(1, 41)}
            moved, hand = place(part, data["answers"], [h for h in hand_all.get(book, {}).get(t, []) if h["part"] == passage["number"]])
            total += moved
            left += [q for q in hand if not any(q in h["q"] for h in hand_all.get(book, {}).get(t, []))]
            for q in sorted({int(m) for tr in passage["transcript"] for m in re.findall(r"\{(\d+)\}", tr["text"])}):
                if before[q] != show(part, q) and "-v" in argv:
                    print(f"  Q{q}: {before[q]}   ->   {show(part, q)}")
        print(f"test {t}: {total} marks placed; still to place by hand: {sorted(set(left)) or 'none'}")
        if write:
            file.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main(sys.argv[1:])
