"""A writing sample for each language: Article 1 of the Universal Declaration of Human Rights.

From the UDHR in XML project (https://efele.net/udhr, formerly Unicode's "UDHR in Unicode"; repository
eric-muller/udhr), which puts the translations collected by the UN Office of the High Commissioner for
Human Rights and others into one XML form. Only texts at its stage 4 ("reasonably complete") are used,
from a pinned commit. Not an indicator: the site shows the text on each language's page.

Where several texts map to one language (dialects, scripts, older orthographies), the one kept is in
the language's main script, then tagged for the language itself rather than a variety of it, then
with the plainest tag. A language written in more than one script keeps one text for each of its
scripts there's a text in, in the order of its scripts.

  python -m ltdi.collectors.udhr   -> data/udhr_article1.csv
"""

from __future__ import annotations

import csv
import html
import json
import re
import sys
import xml.etree.ElementTree as ET

from .. import DATA
from ..crosswalk import to_ltdi
from ..http import fetch

REPO = "eric-muller/udhr"
COMMIT = "588b3f4b2d0467aff54842a4b926551b69d5a66a"  # 28 July 2026
RAW = f"https://raw.githubusercontent.com/{REPO}/{COMMIT}/data/udhr"
OUT = DATA / "udhr_article1.csv"
NS = "{http://efele.net/udhr}"
FIELDS = ["language", "f", "bcp47", "script", "dir", "name", "text", "latin"]

# A Latin transliteration for Latin-script readers, by ICU's transforms (CLDR's rules; pip install PyICU): BGN/PCGN
# romanisation where CLDR has it for the language, ISO 15919 for the Indic scripts, Pinyin for Mandarin, and
# ICU's general rules for the rest. Left out
# where rules can't do it well: scripts that leave out vowels (Arabic, Hebrew, Syriac), scripts without spaces
# between words (Thai, Lao, Khmer, Burmese), Han in languages other than Mandarin, Japanese, and any script ICU
# doesn't cover (any letter left unconverted), and where the language's own Latin-script text is shown.
TRANSLIT_BY_LANG = {"ru": "Russian-Latin/BGN", "uk": "Ukrainian-Latin/BGN", "be": "Belarusian-Latin/BGN",
                    "bg": "Bulgarian-Latin/BGN", "mk": "Macedonian-Latin/BGN", "sr": "Serbian-Latin/BGN",
                    "kk": "Kazakh-Latin/BGN", "ky": "Kirghiz-Latin/BGN", "mn": "Mongolian-Latin/BGN",
                    "uz": "Uzbek-Latin/BGN", "tk": "Turkmen-Latin/BGN", "az": "Azerbaijani-Latin/BGN",
                    "am": "Amharic-Latin/BGN", "dv": "Maldivian-Latin/BGN", "hy": "Armenian-Latin/BGN",
                    "ka": "Georgian-Latin/BGN"}
TRANSLIT_SKIP = {"Latn", "Arab", "Hebr", "Syrc", "Thai", "Laoo", "Khmr", "Mymr", "Jpan"}


def transliterate(language: str, script: str, text: str) -> str:
    if script in TRANSLIT_SKIP or (script in ("Hans", "Hant", "Hani") and language != "cmn"):
        return ""
    import unicodedata
    import icu
    t = icu.Transliterator.createInstance(TRANSLIT_BY_LANG.get(language, "Any-Latin"))
    if script == "Ethi":  # Ethiopic word space and full stop
        text = text.replace("፡", " ").replace("።", ".").replace("፣", ",")
    out = t.transliterate(text).replace("，", ", ").replace("。", ". ").replace("；", "; ").replace("：", ": ")
    out = re.sub(r"\s+", " ", out.replace("·", "")).strip()  # BGN's mark between letters read separately
    out = re.sub(r"\s+([.,;:!?])", r"\1", out)  # the danda's space
    from fontTools import unicodedata as fud
    if any(unicodedata.category(c).startswith("L") and fud.script(c) not in ("Latn", "Zyyy", "Zinh") for c in out):
        return ""  # letters ICU couldn't convert
    return out
# texts filed under a language they aren't in (checked by comparing every text with every other, and with
# two language identifiers): left out, so the language's next text, if any, is used
WRONG = {
    "032": "South Azerbaijani: the text is Turkish",
    "ckb": "Central Kurdish: the text is the Northern Kurdish (Kurmanji) one, word for word",
    "kng": "Koongo: the text is the Kituba one, word for word (kng_AO is Koongo)",
    "hsn": "Xiang Chinese: the Mandarin text with two characters changed",
    "cjy": "Jinyu Chinese: the Mandarin text with two characters swapped",
}


def index() -> list[dict]:
    text = fetch(f"{RAW}/index.xml").decode("utf-8")
    return [dict(re.findall(r"([\w:-]+)='([^']*)'", m)) for m in re.findall(r"<udhr ([^>]*)/>", text)]


def article1(f: str) -> str | None:
    root = ET.fromstring(fetch(f"{RAW}/udhr_{f}.xml"))
    for art in root.iter(f"{NS}article"):
        if art.get("number") == "1":
            parts = [" ".join("".join(el.itertext()).split()) for el in art if el.tag != f"{NS}title"]
            return " ".join(p for p in parts if p) or None
    return None


def main(argv=None):
    langs = {l["code"]: l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}
    best: dict[str, tuple] = {}
    for e in index():
        if e.get("stage") != "4" or e.get("iso639-3") in (None, "", "und") or e["f"] in WRONG:
            continue
        code = to_ltdi(e["iso639-3"]) or to_ltdi(e.get("bcp47", ""))
        if code not in langs:
            continue
        scripts = [x.lower() for x in langs[code].get("scripts") or []]
        main_script = (scripts or [""])[0]
        script = e.get("iso15924", "").lower()
        # more than one script: a text for each of them (key[1]); otherwise one text
        key = (code, script if len(scripts) > 1 and script in scripts else "")
        rank = (script != main_script and not (script == "hani" and main_script in ("hans", "hant")),  # its own script first
                e["iso639-3"] != (langs[code].get("iso_639_3") or code),  # the language, not a variety
                "old" in e.get("n", "").lower(),                     # "old orthography"
                e.get("bcp47", "").count("-"),                       # plainest tag
                bool(re.search(r"\(|\d", e.get("n", ""))),           # "(2)", "(008)": a second text
                e["f"])
        if key not in best or rank < best[key][0]:
            best[key] = (rank, e)
    # a text in another script only where there's none in the language's own
    best = {k: v for k, v in best.items() if k[1] or not any(o[0] == k[0] and o[1] for o in best)}
    order = lambda k: (k[0], ([x.lower() for x in langs[k[0]].get("scripts") or []] + [k[1]]).index(k[1]))
    latin_text = {code for (code, _), (_, e) in best.items() if e.get("iso15924") == "Latn"}
    rows = []
    for (code, _), (_, e) in sorted(best.items(), key=lambda kv: order(kv[0])):
        try:
            text = article1(e["f"])
        except Exception as err:  # one unreadable file shouldn't stop the rest
            print(f"  {e['f']}: {err}", file=sys.stderr)
            continue
        if text:
            rows.append({"language": code, "f": e["f"], "bcp47": e.get("bcp47", ""), "script": e.get("iso15924", ""),
                         "dir": e.get("dir", "ltr"), "name": html.unescape(e.get("n", "")), "text": text,
                         # none where the language's own Latin-script text is shown beside it (Serbian, Uzbek)
                         "latin": "" if code in latin_text else transliterate(code, e.get("iso15924", ""), text)})
    with OUT.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, FIELDS)
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {OUT}: Article 1 for {len({r['language'] for r in rows})} languages, {len(rows)} texts")


if __name__ == "__main__":
    sys.exit(main())
