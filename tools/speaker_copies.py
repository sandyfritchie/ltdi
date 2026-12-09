"""Flag speaker counts that may have been copied from a related language.

Two languages of the same family, counted in the same country, with the same figure of 100,000 or more
(not a one-digit round number such as 200,000): Northern and Southern Dong both had all of Kam's 1.5
million, and five Kichwa varieties all of Kichwa's 1.2 million. Many matches are two independent round
estimates, so a match is a prompt to check the sources, not proof of an error.

config/speaker_matches_seen.csv lists the pairs already seen; tests/test_speaker_copies.py fails on any
other, so a new one is looked at when it appears.

Run:  python tools/speaker_copies.py           lists the pairs not yet seen
      python tools/speaker_copies.py --write   records every current pair as seen
"""

from __future__ import annotations

import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from ltdi import DATA  # noqa: E402
from ltdi.glottolog import classification  # noqa: E402

SEEN = Path(__file__).resolve().parent.parent / "config" / "speaker_matches_seen.csv"
MIN = 100_000


def pairs() -> list[tuple[int, str, str]]:
    """(speakers, code, code) for each pair of related languages sharing a country and a figure"""
    family = {k: (v or [None])[0] for k, v in classification().items()}
    by = defaultdict(list)
    for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8")):
        n = l.get("speakers") or 0
        if n >= MIN and l.get("scope") != "MACROLANGUAGE" and len(str(n).rstrip("0")) >= 2:
            by[n].append(l)
    out = []
    for n, ls in by.items():
        for i, a in enumerate(ls):
            for b in ls[i + 1:]:
                fa, fb = family.get(a.get("glottocode") or ""), family.get(b.get("glottocode") or "")
                shared = {c["code"] for c in a["countries"] if c.get("speakers")} & {c["code"] for c in b["countries"] if c.get("speakers")}
                if fa and fa == fb and shared:
                    out.append((n, *sorted((a["code"], b["code"]))))
    return sorted(out, key=lambda p: (-p[0], p[1], p[2]))


def seen() -> set[tuple[str, str]]:
    with SEEN.open(encoding="utf-8") as f:
        return {(r["a"], r["b"]) for r in csv.DictReader(f)}


def main() -> None:
    now = pairs()
    if "--write" in sys.argv:
        with SEEN.open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(["speakers", "a", "b"])
            w.writerows(now)
        print(f"{len(now)} pairs recorded in {SEEN.name}")
        return
    old = seen()
    new = [p for p in now if (p[1], p[2]) not in old]
    for n, a, b in new:
        print(f"{n:>12,}  {a}  {b}")
    print(f"{len(new)} new of {len(now)} pairs")


if __name__ == "__main__":
    main()
