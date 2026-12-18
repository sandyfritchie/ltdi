"""How good a service is for a language: every measurement LTDI holds, and the band each falls in.

Two sources, one row per service and test set in each:
  config/quality.csv        published figures (GigaSpeechBench, AfroBench, makers' own...), whose values are in
                            data/records/ under each row's indicator. A service can have several; the one marked
                            main is the one the score and the site use at present (config.services())
  data/quality_scores.csv   LTDI's own evaluations, copied from the ltdi-eval repo (results/site/), where the
                            choices between overlapping results are made and the held ones listed

Bands (config/quality_bands.csv): Good, Fair or Low by measure. Error rates counted in characters (languages
written without spaces) run at about 40% of those counted in words, so they have marks of their own.

What counts (counted()): one figure per language and service, on the same scale for every service. The score
takes it as a level from 0 to 1 (level()): 1 at the Good mark, 0.5 at the Low mark, 0 as far again below it.
  translation, text recognition   LTDI's evaluation on the first of TEST_SETS the service has for the language
  speech-to-text                  LTDI's evaluation on FLEURS. Everyday speech (GigaSpeechBench) is harder, so its
                                  figures count only for languages FLEURS lacks, for every service alike
A published figure fills in where a service has no evaluation, if it was measured independently and is recent
(quality.csv: by, year, scored).

Run:  python -m ltdi.quality ../ltdi-eval/results/site/quality_scores.csv   copy the evaluations in
"""

from __future__ import annotations

import csv
import dataclasses
import re
import sys
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

from . import CONFIG, DATA
from .config import counted_source, load_config, quality_measures, services
from .records import Record, read_dir

SCORES = DATA / "quality_scores.csv"
KEY = ("language", "service", "benchmark")
# the test sets a technology is scored on, the first one a service has a result for counting
TEST_SETS = {"mt": ("flores", "bouquet", "ntrex", "salt31"), "speech_input": ("fleurs",), "ocr": ("flores", "bouquet")}
TEST_NAMES = {"flores": "FLORES+", "bouquet": "BOUQuET", "ntrex": "NTREX-128", "salt31": "SALT-31", "fleurs": "FLEURS"}
UNITS = {"chrf_into_english": "chrF++ into English", "wer": "% WER", "cer": "% CER"}
# the technologies measured by translation into English: English itself has no label for them ("na", not applicable)
INTO_ENGLISH = ("mt", "llm")
LLM_RESULT = "llm_bouquet_into_english"  # the best open-weight model's translation into English (collectors/bouquet_results.py)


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


@dataclasses.dataclass
class Counted(Record):
    """The figure that counts for a service: value is its level; these are what the pages show."""
    test_set: str = ""
    figure: float | None = None
    figure_unit: str = ""
    second: float | None = None  # into the language (translation), or without tone and vowel marks (speech, text recognition)


def level(technology: str, measure: str, value: float) -> float:
    """A figure on the scale the score uses: 1 at the Good mark or better, 0.5 at the Low mark, 0 as far again below it."""
    b = bands()[technology, measure]
    return min(1.0, max(0.0, 0.5 + 0.5 * (value - b["low"]) / (b["good"] - b["low"])))


def band_of_level(q: float) -> str:
    """The band a level falls in: the same as band() gives the figure it came from."""
    return "good" if q >= 1 else "fair" if q >= 0.5 else "low"


def counted(records: list[Record], rows: list[dict] | None = None) -> list[Record]:
    """The figure that counts for each language and service (see the top), as records named <service>_quality
    whose value is its level. records: LTDI's records, for the published figures; rows: its own evaluations."""
    rows = evaluations() if rows is None else rows
    out: dict[tuple[str, str], Record] = {}
    place = {(t, b): i for t, bs in TEST_SETS.items() for i, b in enumerate(bs)}
    for e in sorted((e for e in rows if (e["technology"], e["benchmark"]) in place),
                    key=lambda e: place[e["technology"], e["benchmark"]]):
        out.setdefault((e["language"], e["service"]), Counted(
            e["language"], f"{e['service']}_quality", level(e["technology"], e["measure"], e["value"]), "level",
            f"LTDI evaluation ({e['run_date'][:4]})", e["url"], e["run_date"], test_set=TEST_NAMES[e["benchmark"]],
            figure=e["value"], figure_unit=UNITS[e["measure"]], second=float(e["value_2"]) if e.get("value_2") else None))
    on_fleurs = {e["language"] for e in rows if e["benchmark"] == "fleurs"}
    tech = {s["id"]: s["technology"] for s in services()}
    edition = load_config()
    published = {m["indicator"]: m for m in quality_measures()
                 if m["indicator"] and tech[m["service"]] in TEST_SETS and counted_source(m, edition)}
    for r in records:
        m = published.get(r.indicator)
        if not m or r.value is None or (m["benchmark"] == "gigaspeechbench" and r.language in on_fleurs):
            continue
        measure = {"% WER": "wer", "% CER": "cer"}.get(r.unit)
        poor, good = float(m["poor"]), float(m["good"])
        q = level(tech[m["service"]], measure, r.value) if measure else min(1.0, max(0.0, (r.value - poor) / (good - poor)))
        out.setdefault((r.language, m["service"]), Counted(
            r.language, f"{m['service']}_quality", q, "level", r.source, r.url, r.retrieved, test_set=m["test_set"],
            figure=r.value, figure_unit=r.unit if measure else f"{r.unit} from English"))
    return list(out.values())


def labels(facts: dict[str, Record], cfg: dict, code: str | None = None) -> dict[str, str]:
    """{technology: "good", "fair", "low" or "none" (not measured)} for a language, for each technology with bands
    that a commercial service offers: the best measured of those services. Language models take the best open-weight
    model's translation into English instead (commercial ones have no published per-language results), listed or not.
    English (code "en") gets "na", not applicable, for the technologies measured into English (INTO_ENGLISH)."""
    out = {}
    for name, t in cfg["dimensions"]["tech"]["technologies"].items():
        offered = [i for i in (*t.get("consumer", []), *t.get("regional", [])) if i in facts and facts[i].value]
        if name in TEST_SETS:
            q = [facts[f"{i}_quality"].value for i in offered if f"{i}_quality" in facts]
            if offered:
                out[name] = "na" if code == "en" and name in INTO_ENGLISH else band_of_level(max(q)) if q else "none"
        elif name == "llm":
            f = facts.get(LLM_RESULT)
            if f or offered:
                out[name] = "na" if code == "en" else band("llm", "chrf_into_english", f.value) if f else "none"
    return out


def shown(facts: dict[str, Record]) -> dict[str, list]:
    """{service: [band, figure, unit, second figure, test set, date, page]}: each offered service's counted figure,
    for the language page."""
    return {i: [band_of_level(q.value), q.figure, q.figure_unit, q.second, q.test_set, q.retrieved, q.url]
            for i, f in facts.items() if f.value and isinstance(q := facts.get(f"{i}_quality"), Counted)}


LLM_MODELS = DATA / "llm_bouquet_models.csv"  # each model's BOUQuET translation, both ways (collectors/bouquet_results.py)
LLM_PARTS = DATA / "records" / "parts" / "llm_results.csv"  # each model's Global PIQA accuracy (collectors/llm_results.py)
PIQA_MAKERS = (("Claude", "anthropic"), ("Gemini", "google"), ("GPT", "openai"))


def all_results() -> list[dict]:
    """Every quality result the site shows, for the Quality tab and the database: LTDI's own evaluations
    (data/quality_scores.csv), then the language models' published results, as their pages show them: each model's
    BOUQuET translation, both ways, and its Global PIQA accuracy (as a percentage). A published result's run date
    is its year. quality: Good, Fair or Low, or "" for a measure without bands."""
    num = lambda x: float(x) if x not in ("", None) else None
    out = []
    provider = {sv["id"]: sv["provider"] for sv in services()}
    for r in evaluations():
        b = band(r["technology"], r["measure"], r["value"]) or ""
        out.append({"language": r["language"], "technology": r["technology"], "service": r["service"], "provider": provider.get(r["service"], ""),
                    "model": r["model"], "evaluated_by": "LTDI", "test_set": r["benchmark"], "measure": r["measure"], "value": r["value"],
                    "margin_95": num(r["ci95"]), "measure_2": r["measure_2"], "value_2": num(r["value_2"]), "margin_95_2": num(r["ci95_2"]),
                    "items": int(r["n"]) if r["n"] else None, "item_unit": r["n_unit"], "quality": b.title(), "run_date": r["run_date"],
                    "source_url": r["url"]})
    llm = dict(technology="llm", margin_95=None, margin_95_2=None)
    if LLM_MODELS.exists():
        with LLM_MODELS.open(encoding="utf-8") as f:
            for r in csv.DictReader(f):
                v = float(r["chrf_into_english"])
                out.append({**llm, "language": r["language"], "service": r["model"], "provider": r["provider"], "model": r["model"],
                            "evaluated_by": "Meta (BOUQuET leaderboard)", "test_set": "bouquet", "measure": "chrf_into_english", "value": v,
                            "measure_2": "chrf_into_language", "value_2": num(r["chrf_into_language"]), "items": int(r["n"]),
                            "item_unit": "sentences", "quality": (band("llm", "chrf_into_english", v) or "").title(), "run_date": r["year"],
                            "source_url": r["url"]})
    if LLM_PARTS.exists():
        with LLM_PARTS.open(encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if r["indicator"] == "llm_global_piqa":
                    year = re.search(r"\d{4}", r.get("note") or "")
                    out.append({**llm, "language": r["language"], "service": r["part"], "model": r["part"],
                                "provider": next((p for m, p in PIQA_MAKERS if r["part"].startswith(m)), ""),
                                "evaluated_by": "Global PIQA authors", "test_set": "global_piqa", "measure": "accuracy",
                                "value": round(float(r["value"]) * 100, 1), "measure_2": "", "value_2": None, "items": None, "item_unit": "",
                                "quality": "", "run_date": year.group(0) if year else "", "source_url": r["url"]})
    return out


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
