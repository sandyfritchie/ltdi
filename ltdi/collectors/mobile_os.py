"""Mobile operating systems where a language is spoken, from StatCounter Global Stats (CC BY-SA 3.0).

StatCounter measures page views on phones across the sites that use its tracker, by country and month.
For each country where a language is spoken, the shares of Android and iOS are averaged over the last
twelve complete months, then weighted by the language's speakers who are online there (speakers x
internet use, from data/countries.csv). Shown on language pages; not scored.

  mobile_android_share  share of mobile page views from Android, in the countries where it's spoken
  mobile_ios_share      the same for iOS

StatCounter can't be reached from every network, so downloading runs in GitHub Actions:
  python -m ltdi.collectors.mobile_os --fetch    one request per country into data/sources/mobile_os.csv,
                                                 with each country's page on StatCounter (linked from
                                                 language pages: the country with most speakers online)
  python -m ltdi.collectors mobile_os            per-language records from that file
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import html
import io
import json
import re
import sys
import time
import unicodedata
from collections import defaultdict

from .. import DATA
from ..http import fetch_text
from ..records import Record

SOURCE = DATA / "sources" / "mobile_os.csv"
PAGE = "https://gs.statcounter.com/os-market-share/mobile"
CSV = ("https://gs.statcounter.com/os-market-share/mobile/chart.php?device=Mobile&device_hidden=mobile"
       "&statType_hidden=os_combined&region_hidden={cc}&granularity=monthly&statType=Operating%20System"
       "&region={cc}&fromInt={f}&toInt={t}&fromMonthYear={fm}&toMonthYear={tm}&csv=1")
MONTHS = 12


def months(today: dt.date | None = None) -> tuple[str, str]:
    """The last MONTHS complete months, as (first, last) in YYYY-MM."""
    d = (today or dt.date.today()).replace(day=1) - dt.timedelta(days=1)
    last = d.strftime("%Y-%m")
    y, m = d.year, d.month - (MONTHS - 1)
    while m < 1:
        y, m = y - 1, m + 12
    return f"{y:04d}-{m:02d}", last


def parse(text: str) -> dict | None:
    """Average Android and iOS shares (0-1) over the months in one country's CSV."""
    rows = list(csv.DictReader(io.StringIO(text)))
    if not rows or "Android" not in rows[0] or "iOS" not in rows[0]:
        return None
    a = [float(r["Android"] or 0) for r in rows]
    i = [float(r["iOS"] or 0) for r in rows]
    if not any(a) and not any(i):
        return None
    return {"android": round(sum(a) / len(a) / 100, 4), "ios": round(sum(i) / len(i) / 100, 4),
            "months": len(rows), "from": rows[0]["Date"], "to": rows[-1]["Date"]}


# Countries whose menu name and page name differ more than the matching below allows
SLUGS = {"us": "united-states-of-america", "kr": "south-korea", "kp": "north-korea", "la": "lao",
         "cd": "congo-democratic-republic-of-the", "cg": "congo-republic-of-the", "vg": "british-virgin-islands",
         "pn": "pitcairn-islands"}


def _norm(n: str) -> str:
    n = unicodedata.normalize("NFKD", html.unescape(n)).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", n).split())


def pages(text: str) -> tuple[dict[str, str], dict[str, str]]:
    """({ISO2 code: its StatCounter page slug}, {ISO2 code: menu name} for the rest), joining the page's country
    menu ("Korea, Republic of") to its country links ("South Korea") by name."""
    slugs = {_norm(n): sl for sl, n in re.findall(r'href="/os-market-share/mobile/([a-z0-9-]+)">([^<]+)</a>', text)}
    found, rest = dict(SLUGS), {}
    for cc, n in re.findall(r'<option value="([A-Z]{2})">([^<]+)</option>', text):
        cc = cc.lower()
        if cc in found:
            continue
        hit = next((slugs[_norm(c)] for c in (n, n.split(",")[0], n.split("(")[0]) if _norm(c) in slugs), None)
        if hit:
            found[cc] = hit
        else:
            rest[cc] = n
    return found, rest


def page_for(cc: str, found: dict, rest: dict) -> str:
    """A country's page: from the menu, else a guess from its name that the page itself confirms."""
    if cc in found:
        return f"{PAGE}/{found[cc]}"
    if cc in rest:
        guess = _norm(re.split(r"[,(]", rest[cc])[0]).replace(" ", "-")
        try:
            if f"os-market-share/mobile/{guess}\"" in fetch_text(f"{PAGE}/{guess}"):
                found[cc] = guess
                return f"{PAGE}/{guess}"
        except Exception:
            pass
    return PAGE


def fetch() -> None:
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    codes = sorted({c["code"].upper() for l in langs for c in l["countries"]})
    fm, tm = months()
    try:
        found, rest = pages(fetch_text(f"{PAGE}/worldwide"))
    except Exception as e:
        print(f"country pages: {e}", file=sys.stderr)
        found, rest = {}, {}
    out = []
    for cc in codes:
        url = CSV.format(cc=cc, f=fm.replace("-", ""), t=tm.replace("-", ""), fm=fm, tm=tm)
        try:
            r = parse(fetch_text(url))
        except Exception as e:
            print(f"{cc}: {e}", file=sys.stderr)
            r = None
        if r:
            out.append({"country": cc.lower(), **r, "page": page_for(cc.lower(), found, rest)})
        time.sleep(1)
    SOURCE.parent.mkdir(parents=True, exist_ok=True)
    with SOURCE.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, ["country", "android", "ios", "months", "from", "to", "page"])
        w.writeheader()
        w.writerows(out)
    print(f"wrote {SOURCE}: {len(out)} of {len(codes)} countries, {fm} to {tm}")


def collect() -> list[Record]:
    if not SOURCE.exists():
        return []
    os_by = {r["country"]: r for r in csv.DictReader(SOURCE.open(encoding="utf-8"))}
    online, pop = {}, {}
    if (DATA / "countries.csv").exists():
        for r in csv.DictReader((DATA / "countries.csv").open(encoding="utf-8")):
            if r["indicator"] == "internet":
                online[r["country"]] = float(r["value"]) / 100
            elif r["indicator"] == "population":
                pop[r["country"]] = float(r["value"])
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    out = []
    for l in langs:
        tot, acc, used = 0.0, defaultdict(float), []
        by_pop = bool(l.get("speakers")) and not any(c.get("speakers") for c in l["countries"])
        for c in l["countries"]:
            r = os_by.get(c["code"])
            base = pop.get(c["code"], 0) if by_pop else (c.get("speakers") or 0)
            w = base * online.get(c["code"], 0)
            if not r or not w:
                continue
            tot += w
            acc["android"] += w * float(r["android"])
            acc["ios"] += w * float(r["ios"])
            used.append((w, c["code"]))
        if not tot:
            continue
        used.sort(reverse=True)
        top_row = os_by[used[0][1]]
        top = top_row.get("page") or PAGE  # the page of the country with most speakers online
        used_codes = [c.upper() for _, c in used]
        by_what = "population online" if by_pop else "speakers online"
        where = (f"Mobile page views, {top_row['from']} to {top_row['to']}, weighted by {by_what} in {len(used_codes)} "
                 f"{'country' if len(used_codes) == 1 else 'countries'}: {', '.join(used_codes[:8])}{'…' if len(used_codes) > 8 else ''}")
        out += [Record(l["code"], f"mobile_{k}_share", round(acc[k] / tot, 3), "share", "StatCounter Global Stats", top,
                       method="download", note=where) for k in ("android", "ios")]
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--fetch", action="store_true", help="download each country's figures into data/sources/")
    if ap.parse_args(argv).fetch:
        fetch()


if __name__ == "__main__":
    sys.exit(main())
