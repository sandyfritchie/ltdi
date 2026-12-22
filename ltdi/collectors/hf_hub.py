"""Datasets on the Hugging Face Hub tagged with each language.

  hf_datasets   number of public datasets whose card lists the language
                (any tag that resolves to the language, e.g. sw and swh; a dataset counts once)

Datasets tagged with many languages (Bible corpora, web crawls, machine-translated sets and their
many re-uploads) would otherwise make up most of the count for smaller languages, whatever they hold
for each one. A dataset tagged with more than 20 languages counts as 20 / (languages it tags):
one tagged with 200 languages counts a tenth for each. One tagged with more than 1,000 doesn't count: these
are lists of language names, word lists, untranscribed recordings and copies of them, which say nothing
about the language that PanLex and MMS ulab (panlex.py, untranscribed_speech.py) don't say directly.

Some languages' codes are also words, other languages' abbreviations or the first choice in the Hub's menu,
so datasets with nothing in the language carry them (human DNA for "dna", Upper Grand Valley Dani; test uploads
for "aa", Afar). For those in config/hf_tags.csv, a dataset tagged with 50 languages or fewer counts only if
its name has the word given there.

Reads the whole dataset listing once (about a thousand datasets per request, within the Hub's
rate limit) and keeps each dataset's language tags, so the cost does not grow with the number of
languages. The listing is cached in .cache/hf_language_tags.json; used until --refresh or older than --max-age days.

Run:  python -m ltdi.collectors hf_hub   (needs huggingface.co; takes several minutes)
"""

from __future__ import annotations

import csv
import json
import re
import time
from collections import defaultdict

from .. import CACHE, CONFIG
from ..crosswalk import to_ltdi
from ..http import cache_fresh, request
from ..records import Record
from ._common import ltdi_codes

API = "https://huggingface.co/api/datasets?limit=1000&expand[]=tags"
LISTING = CACHE / "hf_language_tags.json"


def listing() -> dict[str, list[str]]:
    """Dataset id -> its language tags, for every public dataset that has any."""
    if cache_fresh(LISTING):  # follows --refresh and --max-age, as downloads do
        return json.loads(LISTING.read_text(encoding="utf-8"))
    out, url, pages = {}, API, 0
    while url:
        body, headers = request(url, timeout=180)  # retries rate limits and dropped connections
        for d in json.loads(body):
            tags = [t[9:] for t in d.get("tags", []) if t.startswith("language:")]
            if tags:
                out[d["id"]] = tags
        m = re.search(r'<([^>]+)>;\s*rel="next"', headers.get("Link", ""))
        url = m.group(1) if m else None
        pages += 1
        left = re.search(r"r=(\d+);t=(\d+)", headers.get("RateLimit", ""))
        if left and int(left.group(1)) < 5:  # wait out the window rather than hit 429
            time.sleep(int(left.group(2)) + 1)
        if pages % 50 == 0:
            print(f"  {pages} pages, {len(out)} datasets with language tags")
    CACHE.mkdir(parents=True, exist_ok=True)
    LISTING.write_text(json.dumps(out), encoding="utf-8")
    return out


MANY = 20  # languages a dataset can tag and still count in full for each
BLANKET = 1000  # and any more than this, and it counts for none
NAMED = 50   # up to this many, one with a code in config/hf_tags.csv must name the language
TESTERS = ("Menoviar28/", "Mimi1782/")  # accounts with hundreds of test uploads, each tagged with another language


def named() -> dict[str, re.Pattern]:
    """config/hf_tags.csv: language -> what a dataset's name must have for the language's tag to be meant."""
    with open(CONFIG / "hf_tags.csv", newline="", encoding="utf-8") as f:
        return {r["language"]: re.compile(r["name_has"], re.I) for r in csv.DictReader(f)}


def meant(code: str, ds: str, width: int, needs: dict[str, re.Pattern]) -> bool:
    """Whether a dataset counts for the language: not a blanket tag, nor one of another meaning of its code."""
    return width <= BLANKET and not ds.startswith(TESTERS) and (width > NAMED or code not in needs or bool(needs[code].search(ds)))


def collect() -> list[Record]:
    found: dict[str, set[str]] = defaultdict(set)
    tags: dict[str, set[str]] = defaultdict(set)
    width: dict[str, int] = {}
    needs = named()
    for ds, labels in listing().items():
        codes = {c: l for l in labels if (c := to_ltdi(l))}
        width[ds] = len(set(codes))
        for label in labels:
            code = to_ltdi(label)
            if code and meant(code, ds, width[ds], needs):
                found[code].add(ds)
                tags[code].add(label)
    out = []
    for code in ltdi_codes():
        weighted = sum(min(1.0, MANY / width[ds]) for ds in found[code])
        many = sum(width[ds] > MANY for ds in found[code])
        note = [f"{len(found[code])} datasets"] if found[code] else []
        if many:
            note.append(f"{many} tagged with more than {MANY} languages, counted in part")
        if tags[code]:
            note.append("tags: " + ", ".join(sorted(tags[code])))
        out.append(Record(code, "hf_datasets", round(weighted, 2), "datasets, weighted", "Hugging Face Hub",
                          f"https://huggingface.co/datasets?language=language:{code}", note="; ".join(note)))
    return out
