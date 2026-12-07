"""List the language matches worth a second look, from data/checks/mappings.csv.

Each collector run records every language label and name it looked up and how it was matched
(ltdi.collectors, ltdi.crosswalk, ltdi.names); `python -m ltdi.collectors NAME --map-only` records them
without writing records. This picks out the kinds of match that have gone wrong before:

  most-spoken member   a macrolanguage label credited to its most-spoken member by default (bal -> bcc),
                       with no row in config/macrolanguages.csv saying that's right
  script dropped       a label whose script isn't one the language is recorded as written in, matched
                       after dropping it (ms-Arab -> Malay): the source may mean another language
  no script recorded   a label naming a script, for a language with no script recorded (so nothing to
                       check it against, and its page shows none)
  qualifier dropped    a name matched after dropping its brackets ("Malay (Jawi)" -> Malay)
  several labels       labels for two or more different languages (not one language's scripts or codes)
                       from one source matched to the same language, so their values may be added
                       together or one may overwrite the other
  not matched          labels and names that matched nothing, so their data is left out
  collector failed     a collector that stopped with an error during the audit, so its matches are the last recorded

Writes data/checks/mapping_review.csv and prints a count of each, by collector.
Run: python tools/mapping_review.py
"""

from __future__ import annotations

import csv
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = DATA / "checks" / "mapping_review.csv"


def norm(label: str) -> str:
    return label.strip().lower().replace("_", "-")


def main() -> int:
    rows = list(csv.DictReader((DATA / "checks" / "mappings.csv").open(encoding="utf-8")))
    langs = {l["code"]: l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}
    out = []

    def add(check, r, ltdi=None, label=None, note=""):
        out.append({"check": check, "collector": r["collector"], "kind": r["kind"], "label": label or r["label"],
                    "ltdi": ltdi if ltdi is not None else r["ltdi"],
                    "name": langs.get(ltdi if ltdi is not None else r["ltdi"], {}).get("name", ""), "how": note or r["how"]})

    by_code = defaultdict(list)
    for r in rows:
        how = r["how"]
        if "most-spoken member" in how:
            add("most-spoken member", r)
        m = re.search(r"shortened to (\S+)", how)
        if m and r["ltdi"]:
            parts = re.split(r"-[a-z0-9]-", norm(r["label"]))[0].split("-")  # not -u-sd-chag extensions
            script = next((p for p in parts[1:] if len(p) == 4 and p.isalpha()), None)
            own = set(langs.get(r["ltdi"], {}).get("scripts") or [])
            if own & {"hans", "hant"}:
                own |= {"hani"}  # Han, either form
            if script and own and script not in own:
                add("script dropped", r)
            elif script and not own:
                add("no script recorded", r)
        if "qualifier dropped" in how and r["ltdi"]:
            add("qualifier dropped", r)
        if how.startswith("not matched"):
            add("not matched", r)
        if r["kind"] == "failed":
            add("collector failed", r)
            continue
        if r["ltdi"]:
            by_code[(r["collector"], r["kind"] == "name", r["ltdi"])].append(r)
    for (collector, is_name, code), rs in sorted(by_code.items()):
        if is_name:
            continue  # names: a language's several names (Farsi, Persian) are expected
        # the same language in several scripts or countries (srp_Cyrl, srp_Latn), or by its two- and
        # three-letter codes (fa, fas), is one language; flag only labels for different languages
        own = {code.lower(), (langs.get(code, {}).get("iso_639_3") or "").lower()}
        bases = {norm(r["label"]).split("-")[0] for r in rs}
        others = bases - own
        if others and len(bases) > 1:
            labels = sorted({r["label"] for r in rs}, key=str.lower)
            add("several labels", rs[0], code, " | ".join(labels), "; ".join(sorted({r["how"] for r in rs})))

    order = ["collector failed", "several labels", "most-spoken member", "script dropped", "no script recorded", "qualifier dropped", "not matched"]
    out.sort(key=lambda r: (order.index(r["check"]), r["collector"], r["label"].lower()))
    with OUT.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["check", "collector", "kind", "label", "ltdi", "name", "how"], lineterminator="\n")
        w.writeheader()
        w.writerows(out)
    counts = Counter((r["check"], r["collector"]) for r in out)
    for check in order:
        cs = {c: n for (k, c), n in counts.items() if k == check}
        if cs:
            print(f"{check}: {sum(cs.values())} ({', '.join(f'{c} {n}' for c, n in sorted(cs.items(), key=lambda x: -x[1]))})")
    print(f"{len(out)} rows -> {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
