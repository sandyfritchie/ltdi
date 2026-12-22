"""Lexical translations from PanLex (panlex.org), a CC0 database of words and their translations
gathered from about 2,500 dictionaries and word lists.

PanLex's own download and API are no longer online, and the project stopped updating with its March 2024
database dump. That dump is kept, one file per language, as the Hugging Face dataset
cointegrated/panlex-meanings (pinned below), which this reads: each row is an expression (a word or
phrase) with one of its meanings, and expressions in different languages that share a meaning translate
each other.

  lexicon_panlex   distinct expressions in the language with at least one meaning, across its varieties

Every language's file is read. One with fewer than 20 expressions isn't a word list (often it's the language's
name alone, or the numbers up to ten) and is left out. Lists under 1,000 words count nothing towards the score, but they order the
languages the score's floor puts level (config/methodology.toml, traces).

About 4 GB in all, so it runs on GitHub Actions (Actions -> PanLex -> Run workflow), or here:
  python -m ltdi.collectors panlex
"""

from __future__ import annotations

import io
import json
import re
from concurrent.futures import ThreadPoolExecutor

from ..crosswalk import to_ltdi
from ._common import ltdi_codes
from ..http import note, stream
from ..records import Record

DATASET = "cointegrated/panlex-meanings"
REVISION = "0422f0e60f39a5ed9306ee637555789fdc5b5837"  # pinned: the 2024-03-01 PanLex dump
TREE = f"https://huggingface.co/api/datasets/{DATASET}/tree/{REVISION}/data?expand=false"
FILE = f"https://huggingface.co/datasets/{DATASET}/resolve/{REVISION}/data/{{name}}"
BLOB = f"https://huggingface.co/datasets/{DATASET}/blob/{REVISION}/data/{{stem}}.tsv"
SOURCE = "PanLex (2024-03-01 dump)"
LEAST = 20  # expressions


# Hugging Face limits anonymous downloads: stream() waits as asked and tries again (8 times here), and
# starts a file again when the connection drops partway through it
TRIES = 8


def files() -> list[dict]:
    out, url = [], TREE
    while url:
        def page(r):
            return json.load(r), re.search(r'<([^>]+)>;\s*rel="next"', r.headers.get("link") or "")
        got, m = stream(url, page, tries=TRIES)
        out += got
        url = m.group(1) if m else None
    return [f for f in out if f["path"].endswith(".tsv")]


def count(name: str) -> tuple[str, int, int, list[str]]:
    """One language's file: (its ISO 639-3 code, distinct expressions, rows, its varieties' PanLex ids)."""
    return stream(FILE.format(name=name), lambda r: _count(name, r), tries=TRIES)


def _count(name: str, r) -> tuple[str, int, int, list[str]]:
    exprs, rows, uids = set(), 0, set()
    lines = io.TextIOWrapper(r, encoding="utf-8")
    head = next(lines).rstrip("\n").split("\t")
    it, iu = head.index("txt"), head.index("langvar_uid")
    for line in lines:
        parts = line.rstrip("\n").split("\t")
        if len(parts) <= max(it, iu):
            continue
        rows += 1
        exprs.add(parts[it])
        uids.add(parts[iu])
    return name.removesuffix(".tsv"), len(exprs), rows, sorted(uids)


def link(code: str, stem: str) -> str:
    """A language's own word list (tools/panlex_words.py, data/panlex_words.csv): PanLex's pages are offline.
    Languages too large for one link to the dump's file."""
    import csv
    from pathlib import Path
    index = Path(__file__).resolve().parents[2] / "data" / "panlex_words.csv"
    if index.exists():
        for r in csv.DictReader(open(index, newline="", encoding="utf-8")):
            if r["language"] == code:
                return r["url"]
    return BLOB.format(stem=stem)


def collect() -> list[Record]:
    fs = files()
    if len(fs) < 7000:
        raise RuntimeError(f"panlex: only {len(fs)} files listed in {TREE}")
    note(f"https://huggingface.co/datasets/{DATASET}@{REVISION}", REVISION, __import__("datetime").date.today().isoformat())
    names = [f["path"].split("/")[-1] for f in fs]
    with ThreadPoolExecutor(3) as pool:
        results = list(pool.map(count, names))
    best: dict[str, tuple[int, int, list[str], str]] = {}
    for iso, n, rows, uids in results:
        code = to_ltdi(iso)
        if code and n >= LEAST and n > best.get(code, (0,))[0]:  # a macrolanguage and a member can share a code: the larger
            best[code] = (n, rows, uids, iso)
    found = [Record(code, "lexicon_panlex", n, "expressions", SOURCE, link(code, iso),
                    note=f"{n:,} expressions in {rows:,} entries (an expression with one of its meanings), "
                         f"in {len(uids)} {'variety' if len(uids) == 1 else 'varieties'}")
             for code, (n, rows, uids, iso) in sorted(best.items())]
    # every other language: no list in the dump (a zero, written as one "*" row), not "not collected", which
    # would leave the indicator out of its data score and put a small dictionary below none at all
    return found + [Record(code, "lexicon_panlex", 0, "expressions", SOURCE, f"https://huggingface.co/datasets/{DATASET}")
                    for code in ltdi_codes() if code not in best]
