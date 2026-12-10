"""Wiktionary editions: the dictionary written in each language, and how many entries it has.

An edition's entries are words of any language, explained in the edition's language (French Wiktionary
defines English words in French), so it measures dictionary work done in the language, not its own
vocabulary; English Wiktionary's entries for a language are counted separately (ltdi/documentation.py).
Shown on the language page, not scored.

  wiktionary_entries   entries in the language's own Wiktionary edition

Read from Meta-Wiki's table of Wiktionaries, refreshed from each edition's own statistics several times
a day, in the same form as the List of Wikipedias (wikipedia.py), whose edition codes it shares.

Run:  python -m ltdi.collectors wiktionary   (needs meta.wikimedia.org)
"""

from __future__ import annotations

from ..crosswalk import to_ltdi
from ..htmltables import tables
from ..http import fetch
from ..records import Record
from ._common import ltdi_codes
from .wikipedia import EDITION_CODE, SEVERAL, SKIP, _int

LIST = "https://meta.wikimedia.org/wiki/Wiktionary/Table"


def editions() -> dict[str, list[tuple[str, int, int]]]:
    """LTDI code -> [(edition, entries, active users)]"""
    out: dict[str, list] = {}
    for t in tables(fetch(LIST, cache=False).decode("utf-8")):
        head = t["rows"][0] if t["rows"] else []
        if "Entries" not in head or "Wiki" not in head:
            continue
        col = {h.split("\n")[0].strip(): i for i, h in enumerate(head)}
        for row in t["rows"][1:]:
            if len(row) < len(head):
                continue
            wiki = row[col["Wiki"]].strip()
            code = None if wiki in SKIP | SEVERAL else to_ltdi(EDITION_CODE.get(wiki, wiki))
            if code:
                out.setdefault(code, []).append((wiki, _int(row[col["Entries"]]), _int(row[col["Active users"]])))
    if len(out) < 100:
        raise RuntimeError(f"wiktionary: only {len(out)} editions read from {LIST}")
    return out


def collect() -> list[Record]:
    by_code = editions()
    out = []
    for code in ltdi_codes():
        eds = by_code.get(code, [])
        entries, users = sum(n for _, n, _ in eds), sum(u for _, _, u in eds)
        url = f"https://{eds[0][0]}.wiktionary.org/" if eds else LIST
        note = (f"{users:,} active {'user' if users == 1 else 'users'}" if eds else "")
        out.append(Record(code, "wiktionary_entries", entries, "entries", "Wiktionary", url, method="api", note=note))
    return out
