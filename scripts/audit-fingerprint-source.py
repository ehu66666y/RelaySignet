"""Independently recheck same-label JS divergences from raw public observations.

Uses the entropy identity JS(P, Q) = H((P+Q)/2) - (H(P)+H(Q))/2.
Does not read the generated answer dictionaries, keyed cells, or JS modules.
"""
import hashlib
import json
import math
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent.parent
SHA256 = "160104321694472ba328d48de6f6b93ee962d0e97fb4d212a023efa5a2de9f7c"


def normalized(raw):
    if not raw or len(raw.encode("utf-16-le")) > 256:
        return ""
    if any(unicodedata.category(c) in {"Cf", "Cs", "Co", "Cn"} for c in raw):
        return ""
    word = " ".join(unicodedata.normalize("NFKC", raw).lower().split())
    while word and (word[0] == " " or unicodedata.category(word[0]).startswith("P")):
        word = word[1:]
    while word and (word[-1] == " " or unicodedata.category(word[-1]).startswith("P")):
        word = word[:-1]
    if len(word.encode("utf-16-le")) > 128 or any(c in "<>" or unicodedata.category(c) == "Cc" for c in word):
        return ""
    return "".join(str(int(c)) if c in "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹" else c for c in word)


def entropy(words):
    freq = (n / len(words) for n in Counter(words).values())
    return -sum(p * math.log2(p) for p in freq)


def divergence(ref, trial):
    if len(ref) != 12 or len(trial) != 6:
        raise ValueError("Unbalanced sample")
    # Duplicating the six trials gives the two empirical laws equal weight.
    js = entropy(ref + 2 * trial) - (entropy(ref) + entropy(trial)) / 2
    return math.floor(js * 1_000_000 + 0.5)


def main(folder):
    path = folder / "pamela-publish-data.zip"
    if path.stat().st_size != 52_366_366 or hashlib.sha256(path.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Unrecognized raw data archive")
    suite = json.loads((ROOT / "data/fingerprint/suite.json").read_bytes())
    report = json.loads((ROOT / "docs/data/fingerprint-evaluation.json").read_bytes())
    records = defaultdict(lambda: defaultdict(list))
    with ZipFile(path) as archive, archive.open("data/runs/main-02/responses.jsonl") as stream:
        for line in stream:
            row = json.loads(line)
            cell = row["task_id"] + "/" + row["lang"]
            if cell not in suite["probes"] or row["temperature"] != 1 or row["finish_reason"] != "stop" or row["error"]:
                continue
            word = normalized(row["raw"])
            if word:
                records[row["model"]][cell].append((row["request_utc"], row["rep"], word))
    selected = {
        name: {k: [obs[2] for obs in sorted(rows)] for k, rows in group.items()}
        for name, group in records.items() if len(group) == 32 and min(map(len, group.values())) >= 24
    }
    if set(selected) != set(suite["meta"]):
        raise ValueError("Enrollment mismatch")
    for mode, cells in [("full", suite["probes"]), ("quick", suite["quick"])]:
        expected = report["modes"][mode]["byLabel"]
        if set(selected) != set(expected):
            raise ValueError("Evaluation label mismatch")
        for label, series in selected.items():
            total = sum(divergence(series[k][:12], series[k][-6:]) for k in cells)
            computed = math.floor(total / len(cells) + 0.5) / 1_000_000
            if computed != expected[label]["js"]:
                raise ValueError("Divergence mismatch for " + label)
        print(mode, len(selected), "same-label divergences match the public report")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
