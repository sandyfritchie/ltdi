"""How good a service is for a language: every measurement LTDI holds, and the band each falls in.

Two sources, one row per service and test set in each:
  config/quality.csv        published figures (GigaSpeechBench, AfroBench, makers' own...), whose values are in
                            data/records/ under each row's indicator. A service can have several; the one marked
                            main is the one the score and the site use at present (config.services())
  data/quality_scores.csv   LTDI's own evaluations, copied from the ltdi-eval repo (results/site/), where the
                            choices between overlapping results are made and the held ones listed

LTDI's own evaluations aren't scored, shown or committed yet (.gitignore): without the file, everything
here works from the published figures alone.

Bands (config/quality_bands.csv): Good, Fair or Low by measure. Error rates counted in characters (languages
written without spaces) run at about 40% of those counted in words, so they have marks of their own.

Run:  python -m ltdi.quality ../ltdi-eval/results/site/quality_scores.csv   copy the evaluations in
"""

from __future__ import annotations

import csv
import sys
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

from . import CONFIG, DATA
from .config import quality_measures, services
from .records import read_dir

SCORES = DATA / "quality_scores.csv"
KEY = ("language", "service", "benchmark")


@lru_cache
def bands() -> dict[tuple[str, str], dict]:
    with (CONFIG / "quality_bands.csv").open(encoding="utf-8") as f:
        return {(r["technology"], r["measure"]): {"higher": r["higher_is_better"] == "yes", "good": float(r["good"]), "low": float(r["low"])}
                for r in csv.DictReader(f)}


def band(technology: str, measure: str, value: float) -> str | None:
    """"good", "fair" or "low"; None for a measure without bands (language identification's F1)."""
    b = bands().get((technology, measure))
    if b is None:
        return None
    v, good, low = (value, b["good"], b["low"]) if b["higher"] else (-value, -b["good"], -b["low"])
    return "good" if v >= good else "fair" if v >= low else "low"


def evaluations(path: Path = SCORES) -> list[dict]:
    """LTDI's own evaluations, one per language, service and test set; an error if two share all three."""
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as f:
        rows = [{**r, "value": float(r["value"])} for r in csv.DictReader(f)]
    seen: set[tuple] = set()
    for r in rows:
        key = tuple(r[k] for k in KEY)
        if key in seen:
            raise ValueError(f"{path.name}: two results for {', '.join(key)}")
        seen.add(key)
    return rows


def figures() -> dict[tuple[str, str], dict[str, float]]:
    """(language, service) -> {test set: value}: published figures and LTDI's own evaluations together."""
    out: dict[tuple[str, str], dict[str, float]] = defaultdict(dict)
    by_indicator = {m["indicator"]: m for m in quality_measures() if m["indicator"]}
    for r in read_dir(DATA / "records"):
        if m := by_indicator.get(r.indicator):
            out[r.language, m["service"]][m["benchmark"]] = r.value
    for e in evaluations():
        # a published figure for the same test set stands (MADLAD-400 on BOUQuET: 854 sentences, against 200 here)
        out[e["language"], e["service"]].setdefault(e["benchmark"], e["value"])
    return dict(out)


def copy_in(source: Path) -> tuple[int, int]:
    """Copy the evaluations of services LTDI tracks, for languages the service lists. Returns kept, left out."""
    tracked = {s["id"] for s in services()}
    offered = {(r.language, r.indicator) for r in read_dir(DATA / "records") if r.indicator in tracked and r.value}
    with source.open(encoding="utf-8") as f:
        reader = csv.DictReader(f)
        fields, rows = reader.fieldnames, list(reader)
    kept = [r for r in rows if (r["language"], r["service"]) in offered]
    with SCORES.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fields, lineterminator="\n")
        w.writeheader()
        w.writerows(kept)
    evaluations()
    return len(kept), len(rows) - len(kept)


if __name__ == "__main__":
    print("copied in {:,} results; left out {:,} for languages the service doesn't list".format(*copy_in(Path(sys.argv[1]))))
