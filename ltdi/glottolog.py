"""Endangerment levels and family trees from Glottolog.

Endangerment, for languages LinguaMeta doesn't assess:

Glottolog's Agglomerated Endangerment Status (AES) is the source LinguaMeta took its levels from, but
LinguaMeta's copy predates later releases, which assess more languages. Glottolog's six levels map
onto UNESCO's scale as LinguaMeta maps them. Each value's comment names the assessment it rests on;
some belong to a variety or community rather than the whole language ("Latgalian (376-lav) =
Vulnerable" for Latvian), so `suspect()` flags those for review.

The release is pinned (TAG); the CLDF values are fetched once into .cache (git, sparse).
"""

from __future__ import annotations

import csv
import re
import subprocess
from functools import lru_cache

from . import CACHE

REPO = "https://github.com/glottolog/glottolog-cldf"
TAG = "v5.4"
FILES = ["cldf/values.csv", "cldf/codes.csv", "cldf/languages.csv"]

LEVEL = {"not endangered": "not_endangered", "threatened": "vulnerable", "shifting": "definitely_endangered",
         "moribund": "severely_endangered", "nearly extinct": "critically_endangered", "extinct": "extinct"}


def _root():
    root = CACHE / f"glottolog-cldf-{TAG}"
    if not all((root / f).exists() for f in FILES):
        CACHE.mkdir(parents=True, exist_ok=True)
        if not (root / ".git").exists():
            subprocess.run(["git", "clone", "-q", "--depth", "1", "--branch", TAG, "--filter=blob:none",
                            "--no-checkout", REPO, str(root)], check=True)
        subprocess.run(["git", "-C", str(root), "sparse-checkout", "set", "--no-cone", *("/" + f for f in FILES)], check=True)
        subprocess.run(["git", "-C", str(root), "checkout", "-q", TAG], check=True)
    return root


@lru_cache(maxsize=1)
def aes() -> dict[str, tuple[str, str]]:
    """{glottocode: (LTDI level, Glottolog's comment)}"""
    root = _root()
    with (root / "cldf/codes.csv").open(encoding="utf-8") as f:
        codes = {r["ID"]: r["Name"] for r in csv.DictReader(f)}
    out = {}
    with (root / "cldf/values.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["Parameter_ID"] == "aes" and codes.get(r["Code_ID"]) in LEVEL:
                out[r["Language_ID"]] = (LEVEL[codes[r["Code_ID"]]], r["Comment"] or "")
    return out


def suspect(comment: str, iso: str | None, name: str) -> bool:
    """Whether the assessment seems to rest on something other than the language itself: the comment's
    first entry names neither the language's ISO code nor its name."""
    first = comment.split(";")[0].split("=")[0]
    if iso and re.search(rf"\b{re.escape(iso)}\b", first):
        return False
    # the name's longer words (not "of", "the"), or all of them where none is longer than three letters (Ewe, Ga)
    words = re.findall(r"\w+", name.lower())
    words = [w for w in words if len(w) > 3] or words
    return not any(re.search(rf"\b{re.escape(w)}\b", first.lower()) for w in words)


@lru_cache(maxsize=1)
def names() -> dict[str, str]:
    """{glottocode: name} for every languoid: families, subgroups, languages and dialects."""
    with (_root() / "cldf/languages.csv").open(encoding="utf-8") as f:
        return {r["ID"]: r["Name"] for r in csv.DictReader(f)}


@lru_cache(maxsize=1)
def countries() -> dict[str, list[str]]:
    """{glottocode: the countries Glottolog lists it as spoken in, lower-case ISO 3166 codes}"""
    with (_root() / "cldf" / "languages.csv").open(encoding="utf-8") as f:
        return {r["ID"]: [c.lower() for c in r["Countries"].split(";") if c] for r in csv.DictReader(f) if r["Countries"]}


@lru_cache(maxsize=1)
def classification() -> dict[str, list[str]]:
    """{glottocode: its ancestors' glottocodes, family first}; isolates and unclassified languages have none.
    Glottolog's classification value is the path from the top-level family down to the parent."""
    out = {}
    with (_root() / "cldf/values.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["Parameter_ID"] == "classification" and r["Value"]:
                out[r["Language_ID"]] = r["Value"].split("/")
    return out


@lru_cache(maxsize=1)
def coordinates() -> tuple[dict[str, tuple[float, float]], dict[str, tuple[float, float]]]:
    """({glottocode: (lat, lon)}, {iso_639_3: (lat, lon)}) from Glottolog's languoid table."""
    by_gc: dict[str, tuple[float, float]] = {}
    by_iso: dict[str, tuple[float, float]] = {}
    with (_root() / "cldf/languages.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            lat, lon = r.get("Latitude"), r.get("Longitude")
            if not lat or not lon:
                continue
            pt = (float(lat), float(lon))
            by_gc[r["ID"]] = pt
            iso = (r.get("ISO639P3code") or "").strip().lower()
            if iso and iso not in by_iso:
                by_iso[iso] = pt
    return by_gc, by_iso


@lru_cache(maxsize=1)
def iso_to_glottocode() -> dict[str, str]:
    """{iso_639_3: glottocode} from Glottolog's languoid table, preferring language-level entries."""
    out: dict[str, str] = {}
    with (_root() / "cldf/languages.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            iso = (r.get("ISO639P3code") or "").strip().lower()
            if not iso:
                continue
            if iso not in out or r.get("Level") == "language":
                out[iso] = r["ID"]
    return out


# Glottolog's Most Extensive Description (MED) types, from fullest to least documented
MED_LABEL = {
    "med-long_grammar": ("long_grammar", "Long grammar (>300 pp.)"),
    "med-grammar": ("grammar", "Grammar (<300 pp.)"),
    "med-grammar_sketch": ("grammar_sketch", "Grammar sketch"),
    "med-phonology_or_text": ("phonology_or_text", "Phonology, text, or dictionary"),
    "med-wordlist_or_less": ("wordlist_or_less", "Wordlist or less"),
}


@lru_cache(maxsize=1)
def med() -> dict[str, dict[str, str]]:
    """{glottocode: {'type': code_name, 'label': human_label, 'comment': ref}} for Glottolog's
    Most Extensive Description (MED) parameter."""
    root = _root()
    out: dict[str, dict[str, str]] = {}
    with (root / "cldf/values.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["Parameter_ID"] != "med":
                continue
            mapped = MED_LABEL.get(r["Code_ID"])
            if mapped:
                out[r["Language_ID"]] = {
                    "type": mapped[0],
                    "label": mapped[1],
                    "comment": (r.get("Comment") or "").strip(),
                }
    return out

