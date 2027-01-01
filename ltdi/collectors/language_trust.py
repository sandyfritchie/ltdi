"""The World Bank's Language Data Trust: radio programmes and household interviews that broadcasters and
government offices license through it, from the two tables behind its public catalogue
(https://datapartnership.org/lrl-catalog/).

Listed on each language's page and in the database download, never counted: the recordings are for approved,
non-commercial research, and most have no transcripts. Writes data/language_trust.csv, a row a language, with
the hours the catalogue gives so far (a collection it doesn't give hours for yet adds none, nor does one shared by
several languages, as it doesn't say how many are in each). No records.

Run:  python -m ltdi.collectors language_trust   (monthly, with the other slow or changing lists)
"""

from __future__ import annotations

import csv
import io
import re
from collections import defaultdict

from .. import DATA
from ..http import fetch
from ..names import resolve
from ..records import Record

CATALOGUE = "https://datapartnership.org/lrl-catalog/"
COLLECTIONS = "https://raw.githubusercontent.com/datapartnership/lrl-catalog/main/collections.csv"
OUT = DATA / "language_trust.csv"
FIELDS = ["id", "language", "name", "steward", "task", "hours", "licence", "paid", "url", "distributor"]
# languages the catalogue names in their own way: Chisena is recorded in Nsanje, in Malawi
OWN_NAMES = {"Chisena": "swk"}


def collect() -> list[Record]:
    rows = list(csv.DictReader(io.StringIO(fetch(COLLECTIONS).decode("utf-8-sig"))))
    if not rows or not {"language", "type", "hours"} <= set(rows[0]):
        raise RuntimeError("The Language Data Trust's catalogue has changed format")
    hours: dict[str, float] = defaultdict(float)
    for r in rows:
        if "audio" not in r["type"].lower():
            continue
        # "Chichewa, some Arabic" is Chichewa's
        names = [n for n in re.split(r"\s*[,;/]\s*", r["language"]) if n and not n.lower().startswith("some ")]
        for name in names:
            code = OWN_NAMES.get(name) or resolve(name)
            if not code:
                print(f"  language_trust: no language found for {name!r}")
                continue
            hours[code] += float(r["hours"].replace(",", "") or 0) if len(names) == 1 else 0
    if not any(hours.values()):
        raise RuntimeError("The Language Data Trust's catalogue gives no hours")
    with OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        for code, h in sorted(hours.items()):
            w.writerow({"id": "language_data_trust", "language": code, "name": "Language Data Trust (radio and interviews, mostly untranscribed)",
                        "steward": "World Bank", "task": "speech research", "hours": round(h, 1) if h else "",
                        "licence": "Non-commercial research, for approved proposals", "paid": "no", "url": CATALOGUE, "distributor": "Language Data Trust"})
    return []
