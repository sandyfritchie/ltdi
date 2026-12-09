"""Speaker counts from Wikipedia, for languages LinguaMeta gives none.

Each language's English Wikipedia article is found through its "ISO 639:xxx" redirect (raw wikitext,
cached in .cache) and the speaker figure read from the infobox. A figure is used only when the infobox's own iso3 code
is the language's (so an article about a macrolanguage, dialect cluster or family is never taken for
one of its members) and no other language in scope lands on the same article.

Run:  python -m ltdi.wikipedia_speakers   (needs en.wikipedia.org)
Writes data/wikipedia_speakers.csv, which the backbone reads; run the backbone again afterwards.

With --l2, reads second-language speakers instead, for the most-spoken languages (TOP_L2, by LinguaMeta's
count): data/wikipedia_l2.csv gives first- and second-language counts and their total, which the backbone
uses where it is larger than LinguaMeta's figure, so every count means everyone who speaks the language.
"""

from __future__ import annotations

import csv
import json
import re
import urllib.parse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

from . import DATA
from .http import fetch

RAW = "https://en.wikipedia.org/w/index.php?action=raw&title="
OUT = DATA / "wikipedia_speakers.csv"
OUT_L2 = DATA / "wikipedia_l2.csv"
TOP_L2 = 250
# Second-language counts not used: Malay's counts Indonesian speakers, who have their own page; Kituba's
# infobox figures are garbled ("17,350000")
SKIP_L2 = {"ms", "ktu"}
MULT = {"thousand": 1e3, "million": 1e6, "billion": 1e9}


def article(iso: str) -> tuple[str, str] | None:
    """(title, wikitext) of the article the ISO 639 redirect points to, read as raw wikitext (cached)."""
    title = f"ISO 639:{iso}"
    for _ in range(2):
        try:
            text = fetch(RAW + urllib.parse.quote(title.replace(" ", "_"))).decode("utf-8", "replace")
        except Exception:
            return None
        m = re.match(r"(?i)\s*#REDIRECT\s*\[\[([^\]#|]+)", text)
        if not m:
            return title, text
        title = m.group(1).strip()
    return None


def field(box: str, name: str) -> str:
    m = re.search(rf"^\|\s*{name}\s*=(.*)$", box, re.M)
    return m.group(1).strip() if m else ""


def clean(s: str) -> str:
    s = re.sub(r"(?s)<!--.*?-->", "", s)
    s = re.sub(r"(?s)<ref[^>/]*/>|<ref[^>]*>.*?</ref>", "", s)
    s = re.sub(r"\{\{\s*(?:sigfig|formatnum|nowrap|small|nobr)\s*[|:]\s*([^|}]*)[^}]*\}\}", r"\1", s, flags=re.I)
    s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", s)
    return re.sub(r"<[^>]+>", " ", s).strip()


def parse_speakers(raw: str) -> float | None:
    """The first count in an infobox speakers field: '13 million', '{{sigfig|60.4|2}} million',
    '7+ million', 'c. 2,000 (2010)'. None for 'none', 'extinct' and the like."""
    s = clean(raw)
    if not s or re.match(r"(?i)\s*(none|extinct|no native|unknown|\?|nil|l2\b)", s):
        return None
    for m in re.finditer(r"(?<![A-Za-z\d.])(\d[\d,]*(?:\.\d+)?)\s*\+?\s*(thousand|million|billion)?", s, re.I):
        num, mult = m.group(1).replace(",", ""), (m.group(2) or "").lower()
        value = float(num)
        if not mult and re.fullmatch(r"(1[89]|20)\d\d", m.group(1)):  # a year (2,000 with a comma is a count)
            continue
        return value * MULT.get(mult, 1)
    return None


NUM = r"(\d[\d,]*(?:\.\d+)?)(?:\s*[–-]\s*[\d.,]+)?\s*\+?\s*(thousand|million|billion)?"  # a range: its lower end


def _n(m: re.Match | None) -> float | None:
    return float(m.group(1).replace(",", "")) * MULT.get((m.group(2) or "").lower(), 1) if m else None


def speakers_text(box: str) -> str:
    """The infobox's speakers and speakers2 fields as plain text, with list templates unwrapped."""
    out = []
    for name in ("speakers", "speakers2"):
        m = re.search(rf"^\|\s*{name}\s*=(.*?)(?=^\s*\|\s*[a-z_]+\d*\s*=|\Z)", box, re.M | re.S)
        if m:
            out.append(m.group(1))
    s = " ".join(out)
    s = re.sub(r"(?s)<!--.*?-->", "", s)
    s = re.sub(r"(?s)<ref[^>/]*/>|<ref[^>]*>.*?</ref>", "", s)
    s = re.sub(r"\{\{\s*(?:ubl|plainlist|plain list|unbulleted list|hlist|flatlist)\s*\|", " ", s, flags=re.I)
    s = re.sub(r"\{\{\s*(?:sigfig|formatnum|nowrap|small|nobr)\s*[|:]\s*([^|}]*)[^}]*\}\}", r"\1", s, flags=re.I)
    s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"<[^>]+>|&nbsp;|[*}|]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def parse_l2(s: str) -> tuple[float | None, float | None, float | None]:
    """(L1, L2, total) from speakers_text: 'L1: 58 million L2: 36 million Total: 94 million'; an L2 count may
    also be written '70 million L2 users'."""
    l1 = _n(re.search(r"\b(?:L1|Native)\b\s*:\s*" + NUM, s))
    l2 = _n(re.search(r"\bL2\b(?:\s+speakers)?\s*:\s*" + NUM, s)) or _n(re.search(NUM + r"\s*L2\b", s))
    total = _n(re.search(r"\bTotal\b(?:\s*\([^)]*\))?(?:\s+speakers)?\s*:?\s*" + NUM, s, re.I))
    if l1 is None:
        l1 = _n(re.match(r"\s*(?:c\.\s*)?" + NUM, s))
    if not l2 and total and l1 and total > l1:
        l2 = total - l1
    return l1, l2, total


def main_l2() -> None:
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    top = sorted((l for l in langs if l.get("iso_639_3") and l.get("speakers")), key=lambda l: -l["speakers"])[:TOP_L2]
    with ThreadPoolExecutor(3) as pool:
        pages = dict(zip((l["code"] for l in top), pool.map(article, (l["iso_639_3"] for l in top))))
    rows = []
    for l in top:
        if l["code"] in SKIP_L2:
            continue
        page = pages.get(l["code"])
        if not page or page[0].startswith("ISO 639:"):
            continue
        title, box = page
        iso3 = clean(field(box, "iso3")).lower()
        if iso3 and iso3 != l["iso_639_3"]:  # an article about a family or another language
            continue
        text = speakers_text(box)
        l1, l2, total = parse_l2(text)
        if not l2:
            continue
        total = max(total or 0, (l1 or 0) + l2) or None
        rows.append({"code": l["code"], "l1": int(l1 or 0) or "", "l2": int(l2), "total": int(total),
                     "date": clean(field(box, "date")), "article": title, "as_written": text[:200]})
    with OUT_L2.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["code", "l1", "l2", "total", "date", "article", "as_written"])
        w.writeheader()
        w.writerows(rows)
    print(f"{len(top)} languages; {len(rows)} with a second-language count written to {OUT_L2.relative_to(DATA.parent)}")


def main() -> None:
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    want = {l["iso_639_3"]: l["code"] for l in langs if not l["speakers"] and l.get("iso_639_3")}
    found, article_of = {}, {}
    with ThreadPoolExecutor(3) as pool:
        pages = dict(zip(want, pool.map(article, want)))
    for iso, page in pages.items():
        if not page or page[0].startswith("ISO 639:"):
            continue
        title, box = page
        article_of[iso] = title
        iso3 = clean(field(box, "iso3")).lower()
        if iso3 != iso or field(box, "lc1"):
            continue
        n = parse_speakers(field(box, "speakers"))
        if n:
            found[iso] = (n, clean(field(box, "date")), clean(field(box, "speakers"))[:120], title)
    shared = defaultdict(list)
    for iso, title in article_of.items():
        shared[title].append(iso)
    rows = [{"code": want[iso], "speakers": int(n), "date": date, "article": title, "as_written": raw}
            for iso, (n, date, raw, title) in sorted(found.items()) if len(shared[title]) == 1]
    with OUT.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["code", "speakers", "date", "article", "as_written"])
        w.writeheader()
        w.writerows(rows)
    print(f"{len(want)} languages without a count; {len(article_of)} with an article; "
          f"{len(rows)} counts written to {OUT.relative_to(DATA.parent)}")


if __name__ == "__main__":
    import sys
    main_l2() if "--l2" in sys.argv else main()
