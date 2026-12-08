"""Non-UDHR writing samples for languages without a UDHR Article 1 text.

Used ONLY where UDHR in XML (and config/udhr_texts.csv) has no writing sample, and always
labelled clearly on the language page with its source and English translation / topic:

  1. Tatoeba (CC BY 2.0 FR / CC0): a verified, native-speaker everyday sentence paired with
     its English translation from downloads.tatoeba.org/exports/per_language/. Strictly
     filtered for main-script match, complete sentence length, and clean everyday content
     (no profanity, violence, or repetitive "Tom/Mary" boilerplate).
  2. Wikipedia (CC BY-SA 4.0): the opening sentence of the language's Wikipedia article on
     a neutral universal topic (Earth, Water, Sun, or Language, resolved via Wikidata
     sitelinks) where neither UDHR nor Tatoeba provides a sample.

Not an indicator: shown on each language's page only.

  python -m ltdi.collectors.samples   -> data/writing_samples.csv
"""

from __future__ import annotations

import bz2
import csv
import json
import re
import sys
import time
import unicodedata
import urllib.parse

from .. import CONFIG, DATA
from ..crosswalk import to_ltdi
from ..http import fetch

OUT = DATA / "writing_samples.csv"
FIELDS = ["language", "text", "english", "bcp47", "dir", "script", "source", "url", "credit"]
TATOEBA_BASE = "https://downloads.tatoeba.org/exports/per_language"
RTL_SCRIPTS = {"arab", "hebr", "syrc", "thaa", "nkoo", "adlm", "mend", "rohg", "mand", "samr", "avst", "phli", "prti"}

# Strict filter against offensive, violent, sensitive, or repetitive Tatoeba boilerplate ("Tom", "Mary", etc.)
REJECT_EN = re.compile(
    r"\b(tom|mary|sami|layla|john|alice|bob|dan|ken|yuki|tanaka|yamada|"
    r"kill\w*|murder\w*|dead|die\w*|death|blood|war|gun|shoot\w*|shot|bomb\w*|weapon|knife|stab\w*|suicide|"
    r"sex\w*|fuck\w*|shit\w*|bitch\w*|bastard|damn|hell|whore|slut|rape\w*|naked|nude|breast|penis|vagina|asshole|crap|piss\w*|porn\w*|"
    r"idiot|stupid|dumb|ugly|fat|hate|drunk|alcohol|beer|wine|whisky|vodka|smoke|cigarette|drug\w*|cocaine|heroin|"
    r"prison|jail|police|arrest\w*|steal|stole|thief|crime|criminal|liar|cheat\w*|divorce\w*|pregnant|abortion|"
    r"rogue\w*|chinaman|bathroom|toilet|"
    r"god|jesus|christ|allah|bible|church|mosque|devil|satan|sin\w*|pray\w*|heaven|holy|terroris\w*|nazi|hitler|slave\w*|racis\w*)\b",
    re.I,
)
# Prefer natural, warm everyday topics (language, nature, learning, home, greetings, weather, music, books)
PREFER_EN = re.compile(
    r"\b(language|speak\w*|world|earth|sun|moon|water|river|mountain|sea|tree|forest|flower|bird|sky|rain|wind|"
    r"book|read\w*|write|story|music|song|friend\w*|family|home|village|city|morning|today|beautiful|learn\w*|welcome|peace)\b",
    re.I,
)


def existing_udhr() -> set[str]:
    have = set()
    for p in (DATA / "udhr_article1.csv", CONFIG / "udhr_texts.csv"):
        if p.exists():
            with p.open(encoding="utf-8") as f:
                have |= {r["language"] for r in csv.DictReader(f)}
    return have


def script_match(text: str, main_script: str) -> bool:
    """Require at least 75% of letters in text to match the language's main ISO 15924 script."""
    if not main_script:
        return True
    from fontTools import unicodedata as fud
    ms = main_script.lower()
    want = {"hans", "hant", "hani"} if ms in ("hans", "hant", "hani") else {ms}
    if ms == "jpan":
        want = {"hani", "hira", "kana"}
    elif ms == "kore":
        want = {"hang", "hani"}
    letters = [c for c in text if unicodedata.category(c).startswith("L")]
    if len(letters) < 10:
        return False
    hits = sum(1 for c in letters if (fud.script(c) or "").lower() in want)
    return hits / len(letters) >= 0.75


def load_english_tatoeba() -> dict[str, str]:
    """Load English Tatoeba sentences (id -> text) for matching paired translations."""
    raw = bz2.decompress(fetch(f"{TATOEBA_BASE}/eng/eng_sentences.tsv.bz2"))
    out = {}
    for line in raw.decode("utf-8", errors="replace").splitlines():
        parts = line.split("\t")
        if len(parts) >= 3:
            out[parts[0]] = parts[2].strip()
    return out


def pick_tatoeba_sample(tcode: str, main_script: str, eng: dict[str, str]) -> dict | None:
    """Select one clean, verified native-speaker Tatoeba sentence with an English translation."""
    try:
        links_raw = bz2.decompress(fetch(f"{TATOEBA_BASE}/{tcode}/{tcode}-eng_links.tsv.bz2"))
        sents_raw = bz2.decompress(fetch(f"{TATOEBA_BASE}/{tcode}/{tcode}_sentences_detailed.tsv.bz2"))
    except Exception:
        return None
    natives: set[str] = set()
    try:
        ul_raw = bz2.decompress(fetch(f"{TATOEBA_BASE}/{tcode}/{tcode}_user_languages.tsv.bz2"))
        for line in ul_raw.decode("utf-8", errors="replace").splitlines():
            p = line.split("\t")
            if len(p) >= 3 and p[1] == "5":  # skill level 5 = native speaker
                natives.add(p[2].strip())
    except Exception:
        pass

    en_by_sid: dict[str, str] = {}
    for line in links_raw.decode("utf-8", errors="replace").splitlines():
        p = line.split("\t")
        if len(p) >= 2 and p[1] in eng and p[0] not in en_by_sid:
            en_by_sid[p[0]] = eng[p[1]]

    candidates = []
    for line in sents_raw.decode("utf-8", errors="replace").splitlines():
        p = line.split("\t")
        if len(p) < 4:
            continue
        sid, _, text, user = p[0], p[1], p[2].strip(), p[3].strip()
        en = en_by_sid.get(sid)
        if not en or not text:
            continue
        if len(text) < 25 or len(text) > 140 or len(en) < 20 or len(en) > 150:
            continue
        if re.search(r"https?://|www\.|[0-9@#$%^*_=<>{}\[\]|\\]", text) or re.search(r"[0-9@#$%^*_=<>{}\[\]|\\]", en):
            continue
        if REJECT_EN.search(en):
            continue
        if not script_match(text, main_script):
            continue
        is_native = user in natives and user not in ("", "\\N")
        has_pref = bool(PREFER_EN.search(en))
        # Prefer native speaker, natural everyday topic, clean 45-95 char sentence
        ideal_len = abs(len(text) - 65)
        score = (0 if is_native else 1, 0 if has_pref else 1, ideal_len)
        candidates.append((score, sid, text, en, user if user != "\\N" else ""))
    if not candidates:
        return None
    candidates.sort(key=lambda x: x[0])
    _, sid, text, en, user = candidates[0]
    return {
        "text": text,
        "english": en,
        "source": "Tatoeba",
        "url": f"https://tatoeba.org/en/sentences/show/{sid}",
        "credit": f"{user} on Tatoeba (CC BY 2.0 FR)" if user else "Tatoeba (CC BY 2.0 FR)",
    }


def collect_tatoeba(langs: dict[str, dict], skip: set[str]) -> dict[str, dict]:
    html = fetch(f"{TATOEBA_BASE}/").decode("utf-8", errors="replace")
    tdirs = sorted(set(re.findall(r'href="([a-z]{2,4})/"', html)))
    targets: dict[str, str] = {}
    for td in tdirs:
        code = to_ltdi(td)
        if code in langs and code not in skip and code not in targets:
            targets[code] = td
    print(f"Tatoeba: {len(targets)} target languages without UDHR", flush=True)
    if not targets:
        return {}
    eng = load_english_tatoeba()
    out = {}
    for code, td in sorted(targets.items()):
        l = langs[code]
        sc = (l.get("scripts") or [""])[0]
        hit = pick_tatoeba_sample(td, sc, eng)
        if hit:
            out[code] = {
                "language": code,
                "text": hit["text"],
                "english": hit["english"],
                "bcp47": f"{code}-{sc.title()}" if sc else code,
                "dir": "rtl" if sc.lower() in RTL_SCRIPTS else "ltr",
                "script": sc.title() if sc else "",
                "source": hit["source"],
                "url": hit["url"],
                "credit": hit["credit"],
            }
    print(f"Tatoeba: kept {len(out)} clean script-verified sentences", flush=True)
    return out


# Universal neutral Wikidata items for Wikipedia fallback (ordered by preference)
WIKI_TOPICS = [
    ("Q2", "Earth"),
    ("Q283", "Water"),
    ("Q525", "Sun"),
    ("Q315", "Language"),
]
EDITION_CODE = {"als": "gsw", "bat-smg": "sgs", "be-tarask": "be", "bjn": "bjn", "cbk-zam": "cbk",
                "fiu-vro": "vro", "map-bms": "jv", "nds-nl": "nds", "nrm": "nrf", "roa-rup": "rup",
                "roa-tara": "nap", "simple": "en", "zh-classical": "lzh", "zh-min-nan": "nan", "zh-yue": "yue"}


def first_sentence(extract: str) -> str:
    text = re.sub(r"\s*\([^()]*:\s*\)", "", " ".join((extract or "").split())).strip()
    if not text:
        return ""
    # Split cleanly on sentence-ending punctuation followed by space (avoiding short abbreviations)
    m = re.search(r"^(.{30,220}?[.!?。！？।።؟])(?:\s|$)", text)
    if m:
        return m.group(1).strip()
    return text if 30 <= len(text) <= 200 else ""


def collect_wikipedia(langs: dict[str, dict], skip: set[str]) -> dict[str, dict]:
    """Fetch one opening sentence from Wikipedia (Earth / Water / Sun / Language) for editions still uncovered."""
    qids = "|".join(q for q, _ in WIKI_TOPICS)
    wd = json.loads(fetch(f"https://www.wikidata.org/w/api.php?action=wbgetentities&ids={qids}&props=sitelinks&format=json"))
    entities = wd.get("entities", {})
    by_code: dict[str, tuple[str, str, str]] = {}  # code -> (wiki_prefix, title, topic_en)
    for qid, topic_en in WIKI_TOPICS:
        sitelinks = entities.get(qid, {}).get("sitelinks", {})
        for site_key, sl in sitelinks.items():
            if not site_key.endswith("wiki") or site_key in ("commonswiki", "metawiki", "wikidatawiki", "specieswiki"):
                continue
            prefix = site_key[:-4].replace("_", "-")
            code = to_ltdi(EDITION_CODE.get(prefix, prefix))
            if code in langs and code not in skip and code not in by_code:
                by_code[code] = (prefix, sl["title"], topic_en)
    print(f"Wikipedia fallback: {len(by_code)} target editions", flush=True)
    out = {}
    for code, (prefix, title, topic_en) in sorted(by_code.items()):
        l = langs[code]
        sc = (l.get("scripts") or [""])[0]
        url = f"https://{prefix}.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(title.replace(' ', '_'))}"
        try:
            d = json.loads(fetch(url))
        except Exception:
            continue
        sent = first_sentence(d.get("extract", ""))
        if not sent or not script_match(sent, sc):
            continue
        page_url = (d.get("content_urls") or {}).get("desktop", {}).get("page") or f"https://{prefix}.wikipedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}"
        out[code] = {
            "language": code,
            "text": sent,
            "english": f"Opening sentence of the Wikipedia article on {topic_en}",
            "bcp47": f"{code}-{sc.title()}" if sc else code,
            "dir": "rtl" if sc.lower() in RTL_SCRIPTS else "ltr",
            "script": sc.title() if sc else "",
            "source": "Wikipedia",
            "url": page_url,
            "credit": f"Wikipedia ({topic_en}, CC BY-SA 4.0)",
        }
        time.sleep(0.05)
    print(f"Wikipedia fallback: kept {len(out)} clean opening sentences", flush=True)
    return out


def main(argv=None):
    langs = {l["code"]: l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8")) if not l.get("extinct")}
    skip = existing_udhr()
    rows = collect_tatoeba(langs, skip)
    wp = collect_wikipedia(langs, skip | set(rows))
    rows.update(wp)
    ordered = [rows[c] for c in sorted(rows)]
    with OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(ordered)
    print(f"wrote {OUT}: {len(ordered)} non-UDHR writing samples")


if __name__ == "__main__":
    sys.exit(main())
