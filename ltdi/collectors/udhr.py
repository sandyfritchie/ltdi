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
                    "dv": "Maldivian-Latin/BGN", "hy": "Armenian-Latin/BGN",
                    "ka": "Georgian-Latin/BGN"}  # Ethiopic (Amharic, Tigrinya) in ICU's one scheme: BGN's Amharic lacks Tigrinya's letters
TRANSLIT_SKIP = {"Latn", "Arab", "Hebr", "Syrc", "Thai", "Laoo", "Khmr", "Mymr", "Jpan"}


# Gurmukhi: addak (ੱ) doubles the consonant after it (an aspirate as its plain consonant and itself), and
# tippi (ੰ) is a nasal like bindi (ਂ); ICU drops both
GURMUKHI_PLAIN = dict(zip("ਖਘਛਝਠਢਥਧਫਭ", "ਕਗਚਜਟਡਤਦਪਬ"))


def gurmukhi(text: str) -> str:
    text = re.sub("\u0a71(.)", lambda m: GURMUKHI_PLAIN.get(m.group(1), m.group(1)) + "\u0a4d" + m.group(1), text)
    return text.replace("\u0a70", "\u0a02")


# Modern Greek in ELOT 743 (type 2, as on Greek passports and road signs): without accents, αυ/ευ as av/ev
# before a vowel or voiced consonant and af/ef otherwise, μπ/ντ as b/d at the start of a word
GREEK = dict(zip("αβγδεζηθικλμνξοπρσςτυφχψω", ["a", "v", "g", "d", "e", "z", "i", "th", "i", "k", "l", "m", "n", "x", "o", "p",
                                                  "r", "s", "s", "t", "y", "f", "ch", "ps", "o"]))
GREEK_VOICED = set("αεηιουωβγδζλμνρ")


def greek(text: str) -> str:
    import unicodedata
    def word(w: str) -> str:
        up = w[:1].isupper()
        base = "".join(c for c in unicodedata.normalize("NFD", w.lower()) if not unicodedata.combining(c))
        out, i = [], 0
        while i < len(base):
            two, nxt = base[i:i + 2], base[i + 2:i + 3]
            if two in ("αυ", "ευ", "ηυ"):
                out.append(GREEK[two[0]] + ("v" if nxt and nxt in GREEK_VOICED else "f")); i += 2; continue
            if two == "ου":
                out.append("ou"); i += 2; continue
            if two in ("μπ", "ντ") and i == 0:
                out.append("b" if two == "μπ" else "d"); i += 2; continue
            if two in ("γγ", "γκ", "γξ", "γχ"):
                out.append("n" + ("g" if two == "γγ" else GREEK[two[1]] if two != "γκ" else "k") if two != "γκ" or i else "g")
                i += 2; continue
            out.append(GREEK.get(base[i], base[i])); i += 1
        s = "".join(out)
        return s[:1].upper() + s[1:] if up else s
    return re.sub(r"[\u0370-\u03ff\u1f00-\u1fff]+", lambda m: word(m.group(0)), text)


# Korean in the Revised Romanization: a final consonant before a vowel starts the next syllable, ㄴ and ㄹ
# meeting are ll, and stops before ㄴ or ㅁ are nasal
KO_INITIAL = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"]
KO_VOWEL = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu",
            "eu", "ui", "i"]
KO_FINAL = ["", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "l", "l", "l", "p", "l", "m", "p", "p", "t", "t", "ng",
            "t", "t", "k", "t", "p", "t"]
# a final that moves on before a vowel, as the initial it is (index into KO_INITIAL; None: it doesn't)
KO_CARRY = [None, 0, 1, None, 2, None, None, 3, 5, None, None, None, None, None, None, None, 6, 7, None, 9, 10, None,
            12, 14, 15, 16, 17, None]


def korean(text: str) -> str:
    def word(w: str) -> str:
        syl = [divmod(divmod(ord(c) - 0xAC00, 28)[0], 21) + (divmod(ord(c) - 0xAC00, 28)[1],) for c in w]
        out = []
        for i, (l, v, t) in enumerate(syl):
            ini = KO_INITIAL[l]
            if i:
                pt = syl[i - 1][2]
                if l == 11 and KO_CARRY[pt] is not None:  # ㅇ: the last final carries over
                    ini = KO_INITIAL[KO_CARRY[pt]] if KO_CARRY[pt] != 5 else "r"
                elif l == 5 and KO_FINAL[pt] in ("l", "n"):
                    ini = "l"
            fin = KO_FINAL[t]
            if i + 1 < len(syl):
                nl = syl[i + 1][0]
                if nl == 11 and KO_CARRY[t] is not None:
                    fin = ""
                elif nl == 11 and t == 27:  # ㅎ before a vowel is silent
                    fin = ""
                elif nl in (2, 6) and fin in ("k", "t", "p"):
                    fin = {"k": "ng", "t": "n", "p": "m"}[fin]
                elif nl == 5 and fin == "n":
                    fin = "l"
            out.append(ini + KO_VOWEL[v] + fin)
        return "".join(out)
    return re.sub(r"[\uac00-\ud7a3]+", lambda m: word(m.group(0)), text)


def transliterate(language: str, script: str, text: str) -> str:
    if script in TRANSLIT_SKIP or (script in ("Hans", "Hant", "Hani") and language != "cmn"):
        return ""
    import unicodedata
    import icu
    text = unicodedata.normalize("NFC", text).replace("\u200c", "").replace("\u200d", "")  # ോ as one sign: ō, not ēā
    if script == "Guru":
        text = gurmukhi(text)
    if script == "Grek" and language == "el":
        return greek(text)
    if script == "Kore" or (script == "Hang" and language == "ko"):
        return korean(text)
    t = icu.Transliterator.createInstance(TRANSLIT_BY_LANG.get(language, "Any-Latin"))
    if script == "Ethi":  # Ethiopic word space and full stop
        text = text.replace("፡፡", ".").replace("፡", " ").replace("።", ".").replace("፣", ",")
    out = t.transliterate(text).replace("，", ", ").replace("。", ". ").replace("；", "; ").replace("：", ": ")
    out = re.sub(r"\s+", " ", out.replace("·", "")).strip()  # BGN's mark between letters read separately
    out = re.sub(r"\s+([.,;:!?])", r"\1", out)  # the danda's space
    if script == "Mlym":  # ICU reads ോ and ൊ as their two parts
        out = out.replace("ēā", "ō").replace("eā", "o")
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
    "pcd": "Picard: the text is Walloon (of Liège)",
    "tzm": "Central Atlas Tamazight: the text is Kabyle",
}
# and texts filed under a neighbour's code: the language each is in
MOVED = {"nbl": "nde",  # Ndebele of Zimbabwe, not South Ndebele
         "krl": "olo"}  # Livvi (Olonets Karelian), not Karelian


# Typos in the source texts, corrected against the translations OHCHR publishes: Thai's text keeps an editor's
# bracketed correction beside the word; Kazakh's has к for қ in құқықтары ("rights")
TYPOS = {"tha": [("เกียรติศักด[เกียรติศักดิ์]", "เกียรติศักดิ์")], "kaz": [("кұқықтары", "құқықтары")]}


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
        if e["f"] in MOVED:
            e = e | {"iso639-3": MOVED[e["f"]], "bcp47": MOVED[e["f"]]}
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
        for wrong, right in TYPOS.get(e["f"], []):
            text = (text or "").replace(wrong, right)
        if text:
            rows.append({"language": code, "f": e["f"], "bcp47": e.get("bcp47", ""), "script": e.get("iso15924", ""),
                         "dir": e.get("dir", "ltr"), "name": html.unescape(e.get("n", "")), "text": text,
                         # none where the language's own Latin-script text is shown beside it (Serbian, Uzbek)
                         "latin": "" if code in latin_text else transliterate(code, e.get("iso15924", ""), text)})
    with OUT.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {OUT}: Article 1 for {len({r['language'] for r in rows})} languages, {len(rows)} texts")


if __name__ == "__main__":
    sys.exit(main())
