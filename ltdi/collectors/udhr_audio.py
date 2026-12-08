"""Hear the language: Article 1 of the Universal Declaration of Human Rights, read aloud, from Wikimedia Commons.

Wikimedia's Language samples project collects recordings of Article 1 in as many languages as possible on
Commons (Category:Audio recordings of Article 1 of the Universal Declaration of Human Rights, under free
licences; some cut from LibriVox's public-domain readings). The same text the language's page shows as its
writing sample, so a reader hears what they see, with nothing chosen at random.

Each file's language comes from its Commons categories ("German pronunciation", "Audio files in Swahili",
"Welsh language"), else from the code its name starts with ("De-…", "cy-…"), else from a language name in
its name. One recording per language: the shortest that's long enough to be the whole article.

Runs on GitHub Actions (udhr-audio.yml), since Wikimedia's sites aren't reachable from every network:
  python -m ltdi.collectors.udhr_audio   -> data/udhr_audio.csv
"""

from __future__ import annotations

import csv
import html
import json
import re
import shutil
import struct
import subprocess
import sys
import time
import urllib.parse

from .. import DATA
from ..crosswalk import to_ltdi
from ..http import fetch

COMMONS = "https://commons.wikimedia.org/w/api.php"
CATEGORIES = ["Category:Audio recordings of Article 1 of the Universal Declaration of Human Rights",
              "Category:Audiorecordings of Article 1 of the Universal Declaration of Human Rights"]
OUT = DATA / "udhr_audio.csv"
FIELDS = ["language", "file", "mp3", "seconds", "licence", "artist", "how", "page", "peaks"]
MIN_SECONDS, MAX_SECONDS = 6, 25  # Article 1 read aloud: concise formal readings up to 25 seconds


def api(params: dict) -> dict:
    url = COMMONS + "?" + urllib.parse.urlencode(params | {"format": "json", "formatversion": 2})
    return json.loads(fetch(url, cache=False))


def members(cat: str, kind: str) -> list[str]:
    out, cont = [], {}
    while True:
        d = api({"action": "query", "list": "categorymembers", "cmtitle": cat, "cmtype": kind, "cmlimit": 500} | cont)
        out += [m["title"] for m in d.get("query", {}).get("categorymembers", [])]
        if "continue" not in d:
            return out
        cont = d["continue"]


def search(query: str, ns: int) -> list[str]:
    out, cont = [], {}
    while len(out) < 2000:
        d = api({"action": "query", "list": "search", "srsearch": query, "srnamespace": ns, "srlimit": 500} | cont)
        out += [r["title"] for r in d.get("query", {}).get("search", [])]
        if "continue" not in d:
            break
        cont = d["continue"]
    return out


def all_files() -> list[str]:
    """The files in the categories of Article 1 recordings and their subcategories (two levels down), and audio
    files whose names or descriptions say they're Article 1 of the Declaration"""
    cats = CATEGORIES + [c for c in search('"Universal Declaration of Human Rights"', 14)
                         if re.search(r"article 1\b|audio|recording|spoken", c, re.I)]
    print("categories:", cats, flush=True)
    found = [t for t in search('"Universal Declaration of Human Rights" "Article 1" filemime:audio', 6)
             + search('UDHR "Article 1" filemime:audio', 6) + search('"Human Rights" "Article 1" filemime:audio', 6)]
    print(f"{len(found)} audio files found by search", flush=True)
    seen, files, todo = set(), list(found), [(c, 0) for c in cats]
    while todo:
        cat, depth = todo.pop()
        if cat in seen:
            continue
        seen.add(cat)
        files += members(cat, "file")
        if depth < 2:
            todo += [(c, depth + 1) for c in members(cat, "subcat")]
    return sorted(set(files))


def info(titles: list[str]) -> dict[str, dict]:
    """{file: {"mp3", "seconds", "licence", "artist", "categories"}}. A batch's categories can run over one
    answer, so its continuations are followed and their categories added."""
    out = {}
    for i in range(0, len(titles), 50):
        params = {"action": "query", "titles": "|".join(titles[i:i + 50]), "prop": "videoinfo|imageinfo|categories",
                  "viprop": "derivatives|url|size", "iiprop": "extmetadata|user", "cllimit": "max",
                  "iiextmetadatafilter": "LicenseShortName|Artist"}
        cont: dict = {}
        while True:
            d = api({**params, **cont})
            for p in d["query"]["pages"]:
                cats = [c["title"][9:] for c in p.get("categories", [])]
                if p["title"] in out:  # a continuation: only more categories
                    out[p["title"]]["categories"] += cats
                    continue
                vi = (p.get("videoinfo") or [{}])[0]
                meta = ((p.get("imageinfo") or [{}])[0]).get("extmetadata", {})
                # an MP3 Commons made from it, or its Ogg (smaller than an original FLAC), or the original
                der = vi.get("derivatives", [])
                mp3 = next((x["src"] for x in der if x.get("type", "").startswith("audio/mpeg")), None) \
                    or next((x["src"] for x in der if x.get("type", "").startswith("audio/ogg")), None)
                # the file's author, or, where it names none, whoever uploaded it
                ii = (p.get("imageinfo") or [{}])[0]
                artist = clean_artist(meta.get("Artist", {}).get("value", "")) or ii.get("user", "")
                out[p["title"]] = {"mp3": mp3 or vi.get("url", "").split("?")[0], "seconds": vi.get("duration"),
                                   "licence": meta.get("LicenseShortName", {}).get("value", ""), "artist": artist[:80],
                                   "categories": cats}
            if "continue" not in d:
                break
            cont = d["continue"]
            time.sleep(0.5)
        time.sleep(0.5)
    return out


def namer() -> dict[str, str]:
    """{lower-case English name: code} for the Index's languages, their main names before other names"""
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    out = {}
    for l in langs:
        for n in l.get("alt_names") or []:
            out.setdefault(n.lower(), l["code"])
    for l in langs:
        out[l["name"].lower()] = l["code"]
        out[re.sub(r" \(.*\)$", "", l["name"]).lower()] = l["code"]
    return out


CAT_LANG = [r"^(.+?) pronunciation$", r"^Audio files in (.+)$", r"^Spoken (.+)$", r"^(.+?) language$",
            r"^Article 1 of the Universal Declaration of Human Rights in (.+)$", r"^(.+?) audio files$"]


UDHR_INDEX = "https://raw.githubusercontent.com/eric-muller/udhr/588b3f4b2d0467aff54842a4b926551b69d5a66a/data/udhr/index.xml"
# LibriVox's and the Language samples project's files are named "Universal Declaration of Human Rights - <code> -
# <reader> - Art1": the code is usually the one the UN's human rights office gives the translation (frn French, kkn
# Korean, pql Polish), which UDHR in XML's index records, else an ISO 639 code. A few are settled by hand: wal is
# Walloon (read by the reader of the French and Latin), grc Modern Greek; bra, far, bal and lat can't be told apart
# from other languages with those codes, so are left out.
SPECIAL = {"wal": "wa", "grc": "el", "ori": "or", "cze": "cs", "chi": "zh", "fil": "fil"}
UNSURE = {"bra", "far", "bal", "lat"}
_OHCHR: dict[str, str] = {}


def clean_artist(value: str) -> str:
    """The reader's name from Commons' Artist field: without tags, links or wiki link brackets, several on one line."""
    text = re.sub(r"<[^>]+>", "", html.unescape(value))
    text = re.sub(r"https?://\S+|[\[\]]", " ", text)
    names = [n.strip() for n in re.split(r"\s*\n\s*", text) if n.strip()]
    return " and ".join(names) if len(names) == 2 else ", ".join(names)


def ohchr() -> dict[str, str]:
    if not _OHCHR:
        text = fetch(UDHR_INDEX).decode("utf-8")
        for m in re.findall(r"<udhr ([^>]*)/>", text):
            e = dict(re.findall(r"([\w:-]+)='([^']*)'", m))
            if e.get("ohchr") and e.get("iso639-3") and not e["ohchr"].startswith("http"):
                _OHCHR.setdefault(e["ohchr"], e["iso639-3"])
    return _OHCHR


def from_code(code: str) -> str | None:
    code = code.lower()
    if code in UNSURE:
        return None
    if code in SPECIAL:
        return to_ltdi(SPECIAL[code]) or SPECIAL[code]
    if code in ohchr():
        return to_ltdi(ohchr()[code])
    return to_ltdi(code)


def language(title: str, cats: list[str], names: dict[str, str]) -> tuple[str | None, str]:
    stem = title[5:].rsplit(".", 1)[0]
    m = re.match(r"^Universal Declaration of Human Rights ?- ?([A-Za-z]{2,4})\b", stem)
    if m:
        code = from_code(m.group(1))
        return (code, f"file name code: {m.group(1)}") if code else (None, f"unsure code: {m.group(1)}")
    for c in cats:
        for pat in CAT_LANG:
            m = re.match(pat, c)
            if m and m.group(1).lower() in names:
                return names[m.group(1).lower()], f"category: {c}"
    for pat in (r"^([A-Za-z]{2,3})[-_ ]", r"\(([a-z]{2,3})\)", r"[-_]([A-Za-z]{2,3})$"):
        m = re.search(pat, stem)
        if m and to_ltdi(m.group(1).lower()):
            return to_ltdi(m.group(1).lower()), f"file name code: {m.group(1)}"
    words = re.sub(r"[_\-().,]", " ", stem).lower()
    hits = [n for n in names if len(n) > 3 and re.search(rf"\b{re.escape(n)}\b", words)]
    if hits:
        best = max(hits, key=len)
        return names[best], f"file name: {best}"
    return None, ""


# The reader, where Commons' Artist field credits more than the person reading Article 1: the Italian file credits
# both LibriVox readers of the whole Declaration, but its name (dan) gives Daniele; the Tatar file credits the
# recorder as well as the reciter its description names.
READERS = {"Universal Declaration of Human Rights - ita - dan - Art1.ogg": "Daniele",
           "Article 1 in Tatar.flac": "Bulat Şəymi"}
# Files in a different form of the language: Dobhashi, the Persian- and Arabic-heavy literary Bengali of the past.
SKIP = {"UDHR-DBS-BN.ogg"}


def librivox_art1(name: str) -> bool:
    """A LibriVox reader's cut of Article 1: "Universal Declaration of Human Rights - spn - krs - Art1.ogg"."""
    return name.startswith("Universal Declaration of Human Rights") and bool(re.search(r"\bArt(icle)? ?1\b", name, re.I))


BARS = 72  # the waveform's bars on the page


def peaks(url: str) -> str:
    """The recording's loudness in BARS slices (each its RMS, as a share of the loudest), one base-36 digit
    each ("1" quiet to "z" loudest), for the page's waveform; "" without ffmpeg or if it can't be decoded."""
    if not shutil.which("ffmpeg"):
        return ""
    try:
        pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-ac", "1", "-ar", "4000", "-f", "s16le", "pipe:1"],
                             input=fetch(url), capture_output=True, check=True, timeout=120).stdout
    except (subprocess.SubprocessError, OSError, RuntimeError) as e:  # RuntimeError: a failed download (http.FetchError)
        print(f"  no waveform for {url}: {e}", flush=True)
        return ""
    samples = struct.unpack(f"<{len(pcm) // 2}h", pcm[:len(pcm) // 2 * 2])
    if len(samples) < BARS:
        return ""
    step = len(samples) / BARS
    rms = []
    for i in range(BARS):
        chunk = samples[int(i * step):int((i + 1) * step)]
        rms.append((sum(x * x for x in chunk) / len(chunk)) ** 0.5)
    top = max(rms) or 1
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    return "".join(digits[max(1, round(v / top * 35))] for v in rms)


# Only recordings under a free licence: public domain, CC0, CC BY or CC BY-SA (any version)
FREE = re.compile(r"^(public domain|pd\b.*|cc0.*|cc[ -]by(-sa)?[ -][0-9.]+.*)$", re.I)


def free(licence: str) -> bool:
    return bool(FREE.match((licence or "").strip()))


def main(argv=None):
    files = all_files()
    print(f"{len(files)} files", flush=True)
    meta, names = info(files), namer()
    by_lang: dict[str, list[dict]] = {}
    for t in files:
        m = meta.get(t, {})
        code, how = language(t, m.get("categories", []), names)
        secs = m.get("seconds")
        print(f"  {t} -> {code or '?'} ({how or 'no language found'}; {secs and round(secs)}s; {m.get('licence')})", flush=True)
        if t[5:] in SKIP:
            continue
        # only Commons' own file server, as the page plays it directly
        if not code or not (m.get("mp3") or "").startswith("https://upload.wikimedia.org/") or not secs or not MIN_SECONDS <= secs <= MAX_SECONDS or not free(m.get("licence", "")):
            continue
        by_lang.setdefault(code, []).append({"language": code, "file": t[5:], "mp3": m["mp3"], "seconds": round(secs, 1),
                                             "licence": m.get("licence", ""), "artist": READERS.get(t[5:], m.get("artist", "")), "how": how,
                                             "page": "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(t.replace(" ", "_"))})
    # LibriVox's cuts of Article 1 first (read for its UDHR project, in the public domain), then the shortest
    rows = [min(v, key=lambda r: (not librivox_art1(r["file"]), r["seconds"])) for _, v in sorted(by_lang.items())]
    for r in rows:
        r["peaks"] = peaks(r["mp3"])
    with OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {OUT}: Article 1 read aloud for {len(rows)} languages")


if __name__ == "__main__":
    sys.exit(main())
