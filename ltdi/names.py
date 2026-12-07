"""Language names, as vendors print them, resolved to LTDI codes.

Uses every English name LinguaMeta records for a language (from ISO 639, CLDR and others). A name
shared by several languages goes to the most-spoken one. A parenthesised qualifier is tried first
as part of the name ("Chinese (Cantonese)"), then dropped ("Arabic (Egypt)" -> Arabic). Names
LinguaMeta does not record, or records for another language, are in config/language_names.csv.
"""

from __future__ import annotations

import csv
import re
import unicodedata
from functools import lru_cache

from . import ROOT
from .crosswalk import _resolve as _resolve_label


def _resolve_code(label: str) -> str | None:
    return _resolve_label(label, False)[0]  # not recorded in the mapping audit: LinguaMeta's own codes


def norm(name: str) -> str:
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    name = re.sub(r"[‘’'`]", "", name.lower())
    return re.sub(r"[^a-z0-9()]+", " ", name).strip()


@lru_cache(maxsize=None)
def _table() -> dict[str, str]:
    from .backbone import records

    best: dict[str, tuple[int, str]] = {}
    for rec in records().values():
        code = _resolve_code(rec["bcp_47_code"])
        if not code:
            continue
        pop = rec.get("total_population") or 0
        for n in rec.get("name_data", []):
            if n.get("bcp_47_code") == "en":
                key = norm(n["name"])
                rank = (2 if n.get("is_canonical") else 1, pop)
                if key not in best or rank > best[key][0]:
                    best[key] = (rank, code)
    table = {k: c for k, (_, c) in best.items() if k}  # a name with no Latin letters normalises to nothing
    with open(ROOT / "config" / "language_names.csv", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if norm(row["name"]):
                table[norm(row["name"])] = row["ltdi"] if row["ltdi"] != "-" else ""
    return table


# name -> (LTDI code, how), for every name looked up while crosswalk.RECORD is on (the mapping audit)
MAPPED: dict[str, tuple[str | None, str]] = {}


def resolve(name: str) -> str | None:
    """LTDI code for a vendor's language name; "" if config says it is not a language we score, None if unknown."""
    from . import crosswalk
    code, how = _resolve(name)
    if crosswalk.RECORD:
        MAPPED.setdefault(name, (code, how + (" (excluded in language_names.csv)" if code == "" else "")))
    return code


def _resolve(name: str) -> tuple[str | None, str]:
    t = _table()
    name = re.split(r"\s+[\u2014\u2013]\s+|\*", name)[0]  # "Chinese (Simplified) — Pinyin", "Hindi*"
    tries = [name]
    if "," in name:  # "Albanian, Gheg" -> "Gheg Albanian"; "Ahirani, Transliteration" -> "Ahirani"
        head, tail = (s.strip() for s in name.split(",", 1))
        tries += [f"{tail} {head}", head]
    for n in tries:
        key = norm(n)
        if not key:  # no Latin letters or digits ("日本語", "—"): nothing to look up
            continue
        if key in t:
            return t[key], "name" + ("" if n == name else f", as {n}")
        base = norm(re.sub(r"\(.*?\)|\[.*?\]", " ", n))
        for k in (base, re.sub(r"^(modern|standard) ", "", base)):
            if k and k in t:
                return t[k], f"name, qualifier dropped: {k}"
    return None, "not matched"
