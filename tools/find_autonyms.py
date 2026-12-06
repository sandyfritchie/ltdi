"""Find endonyms for languages that have none: CLDR's name for the language in its own locale, else the
native name in the infobox of the language's English Wikipedia article (reached through its ISO 639
redirect). A name is kept only if it's written in the language's main script.

  python tools/find_autonyms.py > /tmp/autonym_candidates.csv

Prints code, autonym, source, url, how (cldr / wikipedia-template / wikipedia-text) for review; the ones
kept go into config/autonyms.csv.
"""

from __future__ import annotations

import collections
import csv
import json
import re
import sys
import urllib.parse

from fontTools import unicodedata as ud

sys.path.insert(0, ".")
from ltdi import DATA  # noqa: E402
from ltdi.http import fetch  # noqa: E402

CLDR_COMMIT = "7d2b9cb11cec08f4d333ad73209deb3df0711c3b"
CLDR = f"https://raw.githubusercontent.com/unicode-org/cldr-json/{CLDR_COMMIT}/cldr-json"
CLDR_PAGE = f"https://github.com/unicode-org/cldr-json/blob/{CLDR_COMMIT}/cldr-json/cldr-localenames-full/main/{{}}/languages.json"
API = "https://en.wikipedia.org/w/api.php?action=query&redirects=1&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&titles="
HAN = {"hans", "hant", "hani"}
TEMPLATES = r"lang|transl|big|huge|nobold|native name|script|nq|nastaliq|noitalic|ipa|zh"
CODE = re.compile(r"[a-z]{2,3}(-[A-Za-z]{4})?(-[A-Z]{2})?|[A-Z][a-z]{3}")


def script_of(t: str) -> str | None:
    c = collections.Counter(ud.script(ch).lower() for ch in t if ud.script(ch) not in ("Zyyy", "Zinh", "Zzzz"))
    return c.most_common(1)[0][0] if c else None


def same_script(s: str | None, main: str) -> bool:
    return s == main or (s == "hani" and main in HAN | {"jpan"}) or (main == "jpan" and s in ("hira", "kana")) \
        or (main == "kore" and s in ("hang", "hani")) or (main in ("syre", "syrn", "syrj") and s == "syrc")


def field(box: str, name: str) -> str:
    """An infobox field's value, which may hold nested templates."""
    m = re.search(rf"^\|\s*{name}\s*=", box, re.M)
    if not m:
        return ""
    i, depth, out = m.end(), 0, []
    while i < len(box):
        two = box[i:i + 2]
        if two in ("{{", "[["):
            depth += 1; out.append(two); i += 2; continue
        if two in ("}}", "]]"):
            if depth == 0:
                break
            depth -= 1; out.append(two); i += 2; continue
        if box[i] == "\n" and depth == 0 and box[i + 1:i + 2] in ("|", "}"):
            break
        out.append(box[i]); i += 1
    return "".join(out).strip()


def candidates(raw: str) -> list[tuple[str, str]]:
    """(name, how) from a native-name field: names inside templates first, then the plain text."""
    raw = re.sub(r"(?s)<!--.*?-->|<ref[^>/]*/>|<ref[^>]*>.*?</ref>", "", raw)
    raw = re.sub(r"\{\{\s*(?:hamza)\s*\}\}", "ʼ", raw)
    found = []
    for _ in range(4):  # innermost templates first
        for m in re.finditer(r"\{\{\s*(" + TEMPLATES + r")\s*\|([^{}]*)\}\}", raw, re.I):
            parts = [p.strip() for p in m.group(2).split("|")]
            for p in parts:
                if p and "=" not in p and not CODE.fullmatch(p):
                    found.append((p, "wikipedia-template"))
        raw = re.sub(r"\{\{\s*(" + TEMPLATES + r")\s*\|([^{}]*)\}\}", lambda m: " ", raw, flags=re.I)
    rest = re.sub(r"\{\{[^{}]*\}\}", " ", raw)
    rest = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", rest)
    rest = re.sub(r"<[^>]+>|'''?|&nbsp;", " ", rest)
    pieces = [p.strip(" ,;:/()•·-–—\"'") for p in re.split(r"[,/•;\n]|\(|\)|<br\s*/?>| or ", rest)]
    found += [(p, "wikipedia-text") for p in pieces if p]
    return found


ENGLISH = re.compile(r"\b(of|the|and|language|languages|dialects?|Western|Eastern|Northern|Southern|Central|Upper|Lower|"
                     r"North|South|East|West|Old|New|Standard|Creole|Pidgin|Sign|people)\b")


def plausible(name: str, english: str, others: set[str]) -> bool:
    """Not markup, a code, an English description, IPA, the language's English name or another language's name."""
    return 1 < len(name) <= 50 and not re.search(r"[={}\[\]<>|0-9?ːˈ/]|romani[sz]ed|ISO|IPA|https?:", name) \
        and len(name.split()) <= 5 and not ENGLISH.search(name) and name.lower() != english.lower() \
        and name.lower() not in others


def cldr_names(codes: set[str]) -> dict[str, tuple[str, str]]:
    avail = set(json.loads(fetch(f"{CLDR}/cldr-core/availableLocales.json"))["availableLocales"]["full"])
    out = {}
    for code in sorted(codes & avail):
        try:
            names = json.loads(fetch(f"{CLDR}/cldr-localenames-full/main/{code}/languages.json"))["main"][code]["localeDisplayNames"]["languages"]
        except Exception:
            continue
        if names.get(code):
            out[code] = (names[code], CLDR_PAGE.format(code))
    return out


def wikipedia(isos: dict[str, str]) -> dict[str, tuple[str, str]]:
    """{code: (wikitext, article title)} for each language's ISO 639 redirect, 50 at a time."""
    out, items = {}, sorted(isos.items())
    for i in range(0, len(items), 50):
        batch = dict((f"ISO 639:{iso}", code) for code, iso in items[i:i + 50])
        try:
            d = json.loads(fetch(API + urllib.parse.quote("|".join(batch))))["query"]
        except Exception as e:
            print(f"  batch {i}: {e}", file=sys.stderr)
            continue
        to = {r["from"]: r["to"] for r in d.get("redirects", [])}
        pages = {p["title"]: p for p in d.get("pages", []) if "revisions" in p}
        for title, code in batch.items():
            p = pages.get(to.get(title, title))
            if p:
                out[code] = (p["revisions"][0]["slots"]["main"]["content"], p["title"])
    return out


def main() -> None:
    langs = [l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
             if not l.get("autonym") and l.get("scripts")]
    print(f"{len(langs)} languages without an endonym", file=sys.stderr)
    cl = cldr_names({l["code"] for l in langs})
    wp = wikipedia({l["code"]: l.get("iso_639_3") or l["code"] for l in langs if l["code"] not in cl})
    names = {l["name"].lower() for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}
    w = csv.writer(sys.stdout, lineterminator="\n")
    w.writerow(["code", "name", "autonym", "source", "url", "how"])
    for l in langs:
        code, main = l["code"], l["scripts"][0]
        if code in cl and same_script(script_of(cl[code][0]), main):
            w.writerow([code, l["name"], cl[code][0], f"Unicode CLDR ({code} locale's name for the language)", cl[code][1], "cldr"])
            continue
        if code not in wp:
            continue
        text, title = wp[code]
        iso = (l.get("iso_639_3") or code).lower()
        iso3 = re.sub(r"<[^>]*>|\{\{[^}]*\}\}", "", field(text, "iso3")).strip().lower()
        if iso3 != iso:  # an article about a group of languages, or another language: its native name isn't this one's
            continue
        others = names - {l["name"].lower()}
        for name, how in candidates(field(text, "nativename") or field(text, "native_name")):
            if plausible(name, l["name"], others) and same_script(script_of(name), main):
                w.writerow([code, l["name"], name, f"Wikipedia: {title} (infobox native name)",
                            "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_")), how])
                break


if __name__ == "__main__":
    main()
