"""Map source language labels (zh-CN, swh_Latn, arb, pa-IN...) to LTDI codes.

Resolution order for a label:
1. Explicit row in config/crosswalk.csv (ltdi "-" means: deliberately excluded)
2. Exact LTDI code, or a language's ISO 639-3 code
3. A member absorbed by a macrolanguage scored as one language (swh -> sw, arb -> ar), per
   config/macrolanguages.csv, or merged into another language (tl -> fil), per
   config/language_overrides.csv
4. A macrolanguage represented by its members: its label_to member (zh -> cmn, no -> nb),
   or else its most-spoken member
5. Shorter forms of the label, run through steps 1-4 again: language-script-region, then
   language-script, language-region and language (pa-Arab-IN: pa-arab, so Western Punjabi)
Labels that don't resolve return None and are skipped by collectors. Speech locales are first looked up
in config/crosswalk_speech.csv (ar-EG -> Egyptian Arabic), with any script subtag left out
(ar-Arab-EG): see to_ltdi(speech=True).
"""

from __future__ import annotations

import csv
import json
from functools import lru_cache

from . import CONFIG, DATA


# How each table entry was made, for the mapping audit (MAPPED, ltdi.collectors' mapping report)
HOW: dict[str, str] = {}
# (label, speech) -> (LTDI code or None, how), for every label looked up while RECORD is on
MAPPED: dict[tuple[str, bool], tuple[str | None, str]] = {}
RECORD = False


@lru_cache(maxsize=1)
def _table() -> dict[str, str | None]:
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    in_scope = {l["code"] for l in langs}
    table: dict[str, str | None] = {}

    def put(k, v, how):
        if k not in table:
            table[k] = v
            HOW[k] = how
    for lang in langs:
        table[lang["code"].lower()] = lang["code"]
        HOW[lang["code"].lower()] = "code"
        if lang.get("iso_639_3"):
            put(lang["iso_639_3"].lower(), lang["code"], "ISO 639-3 code")
    from .backbone import absorbed_by, macrolanguages, records
    macros = macrolanguages()
    recs = records()
    for member, unit in absorbed_by().items():  # by code and by ISO 639-3 code (tl and tgl -> fil)
        put(member, unit, "member scored with its macrolanguage")
        if recs.get(member, {}).get("iso_639_3_code"):
            put(recs[member]["iso_639_3_code"], unit, "member scored with its macrolanguage")
    for m, r in macros.items():
        if m not in in_scope and r["label_to"]:
            put(m, r["label_to"], "macrolanguage, to its chosen member")
    # other macrolanguages represented by members: credit the most-spoken member in scope. Missing fields
    # are allowed for; anything else malformed raises, since it would change how labels such as zh resolve.
    pop = {c: d.get("total_population") or 0 for c, d in recs.items()}
    for c, d in recs.items():
        if (d.get("language_scope") or {}).get("scope") == "MACROLANGUAGE" and c not in in_scope and c not in table:
            members = [m for m in d.get("individual_language_bcp_47_codes") or [] if m in in_scope]
            if members and c not in macros:
                table[c] = max(members, key=lambda m: pop.get(m, 0))
                HOW[c] = "macrolanguage, to its most-spoken member"
            if d.get("iso_639_3_code") and c in table:
                put(d["iso_639_3_code"], table[c], HOW[c])
    with (CONFIG / "crosswalk.csv").open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            table[row["label"].lower()] = None if row["ltdi"] == "-" else row["ltdi"]
            HOW[row["label"].lower()] = "excluded in crosswalk.csv" if row["ltdi"] == "-" else "crosswalk.csv"
    return table


def _norm(label: str) -> str:
    return label.strip().lower().replace("_", "-")


@lru_cache(maxsize=1)
def _speech() -> dict[str, str]:
    with (CONFIG / "crosswalk_speech.csv").open(encoding="utf-8") as f:
        return {r["label"].lower(): r["ltdi"] for r in csv.DictReader(f)}


def to_ltdi(label: str, speech: bool = False) -> str | None:
    """speech=True for speech recognition, text-to-speech and voice assistant locales, where a
    country locale names the variety spoken there (ar-EG: Egyptian Arabic; config/crosswalk_speech.csv).
    Saudi and Yemeni locales, which cover several varieties, stay Arabic."""
    code, how = _resolve(label, speech)
    if RECORD:
        MAPPED.setdefault((label, speech), (code, how))
    return code


def _resolve(label: str, speech: bool) -> tuple[str | None, str]:
    table = _table()
    key = _norm(label)
    if speech:
        for k in (key, _without_script(key)):
            if k in _speech():
                return _speech()[k], "crosswalk_speech.csv" + ("" if k == key else f", as {k}")
    for k in _fallbacks(key):
        if k in table:
            return table[k], HOW.get(k, "") + ("" if k == key else f", shortened to {k}")
    return None, "not matched"


def _is_script(subtag: str) -> bool:
    return len(subtag) == 4 and subtag.isalpha()


def _without_script(key: str) -> str:
    """ar-arab-eg -> ar-eg"""
    parts = key.split("-")
    return "-".join(parts[:1] + parts[2:]) if len(parts) > 1 and _is_script(parts[1]) else key


def _fallbacks(key: str) -> list[str]:
    """The label, then shorter forms: pa-arab-in -> pa-arab-in, pa-arab, pa-in, pa (each once)."""
    parts = key.split("-")
    out = [key]
    if len(parts) > 1 and _is_script(parts[1]):
        out += ["-".join(parts[:2])]
        if len(parts) > 2:
            out += ["-".join(parts[:1] + parts[2:3])]
    elif len(parts) > 2:
        out += ["-".join(parts[:2])]
    out.append(parts[0])
    return list(dict.fromkeys(out))
