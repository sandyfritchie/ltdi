"""Non-UDHR spoken audio samples from Wikitongues oral history recordings on Wikimedia Commons.

Used ONLY where Wikimedia Commons has no Article 1 UDHR recording (data/udhr_audio.csv).
Every recording comes directly from Wikimedia Commons' own file server (upload.wikimedia.org)
under a free licence (CC BY, CC BY-SA, CC0, or Public Domain), matching udhr_audio.py's rules.
Lingua Libre is deliberately excluded.

  python -m ltdi.collectors.wikitongues_audio   -> data/wikitongues_audio.csv
"""

from __future__ import annotations

import csv
import json
import re
import sys
import time
import urllib.parse

from .. import DATA
from .udhr_audio import api, clean_artist, free, namer, peaks

OUT = DATA / "wikitongues_audio.csv"
FIELDS = ["language", "file", "mp3", "seconds", "licence", "artist", "source", "page", "peaks"]
MIN_SECONDS, MAX_SECONDS = 15, 600


def subcats(cat: str) -> list[str]:
    out, cont = [], {}
    while True:
        d = api({"action": "query", "list": "categorymembers", "cmtitle": cat, "cmtype": "subcat", "cmlimit": 500} | cont)
        out += [m["title"] for m in d.get("query", {}).get("categorymembers", [])]
        if "continue" not in d:
            return out
        cont = d["continue"]


def cat_files(cat: str) -> list[str]:
    out, cont = [], {}
    while True:
        d = api({"action": "query", "list": "categorymembers", "cmtitle": cat, "cmtype": "file", "cmlimit": 500} | cont)
        out += [m["title"] for m in d.get("query", {}).get("categorymembers", [])]
        if "continue" not in d:
            return out
        cont = d["continue"]


def is_single_language(title: str) -> bool:
    """Reject multilingual videos like 'Pau speaking French, Lithuanian, Italian...' or 'Louis speaking French & English'."""
    stem = title[5:].rsplit(".", 1)[0]
    m = re.search(r"\bspeaking\s+(.+)$", stem, re.I)
    if not m:
        return True
    langs_part = m.group(1)
    return not bool(re.search(r",|\s+&\s+|\s+and\s+", langs_part, re.I))


def fetch_media_info(titles: list[str]) -> dict[str, dict]:
    out = {}
    for i in range(0, len(titles), 50):
        params = {
            "action": "query",
            "titles": "|".join(titles[i:i + 50]),
            "prop": "videoinfo|imageinfo",
            "viprop": "derivatives|url|size",
            "iiprop": "extmetadata|user",
            "iiextmetadatafilter": "LicenseShortName|Artist",
        }
        d = api(params)
        for p in d.get("query", {}).get("pages", []):
            vi = (p.get("videoinfo") or [{}])[0]
            ii = (p.get("imageinfo") or [{}])[0]
            meta = ii.get("extmetadata", {})
            der = vi.get("derivatives", [])
            # Prefer Commons audio-only or smallest VP9/WebM transcoded stream for fast playback in <audio>
            media = (
                next((x["src"] for x in der if (x.get("type") or "").startswith("audio/mpeg")), None)
                or next((x["src"] for x in der if (x.get("type") or "").startswith("audio/ogg")), None)
                or next((x["src"] for x in sorted(der, key=lambda x: x.get("bandwidth") or 10**9)
                         if "webm" in (x.get("type") or "")), None)
                or vi.get("url", "").split("?")[0]
            )
            artist = clean_artist(meta.get("Artist", {}).get("value", "")) or ii.get("user", "")
            out[p["title"]] = {
                "mp3": (media or "").split("?")[0],
                "seconds": vi.get("duration"),
                "licence": meta.get("LicenseShortName", {}).get("value", ""),
                "artist": artist[:80],
            }
        time.sleep(0.3)
    return out


def speaker_name(title: str, artist: str) -> str:
    m = re.match(r"^File:WIKITONGUES[-–— ]+(.+?)\s+speaking\b", title, re.I)
    if m:
        who = m.group(1).strip(" -–—_")
        if who and len(who) <= 60:
            return who
    return artist


def main(argv=None):
    langs = {l["code"]: l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8")) if not l.get("extinct")}
    udhr_have = {r["language"] for r in csv.DictReader((DATA / "udhr_audio.csv").open(encoding="utf-8"))} if (DATA / "udhr_audio.csv").exists() else set()
    names = namer()

    top = subcats("Category:Wikitongues_videos_by_language")
    all_cats = list(top)
    for c in top:
        if "languages" in c.lower() and "sign language" not in c.lower():
            all_cats += subcats(c)

    cat_by_code: dict[str, list[str]] = {}
    for c in sorted(set(all_cats)):
        m = re.match(r"^Category:Wikitongues videos in (.+)$", c)
        if not m:
            continue
        lname = m.group(1).strip().lower()
        code = names.get(lname)
        if code in langs and code not in udhr_have:
            cat_by_code.setdefault(code, []).append(c)

    print(f"Wikitongues: {len(cat_by_code)} ranked languages without UDHR audio", flush=True)
    file_to_code: dict[str, str] = {}
    for code, cats in sorted(cat_by_code.items()):
        for c in cats:
            for t in cat_files(c):
                if not (t.lower().endswith((".webm", ".ogv", ".ogg", ".oga", ".mp3", ".opus")) and is_single_language(t)):
                    continue
                target = code
                m_sp = re.search(r"\bspeaking\s+([^.(]+)", t[5:].rsplit(".", 1)[0], re.I)
                if m_sp:
                    spoken = m_sp.group(1).strip().lower()
                    if target == "pnb" and "powadhi" in spoken:
                        continue  # Powadhi is Eastern Punjabi (pa), not Western/Shahmukhi Punjabi (pnb)
                    specific = names.get(spoken)
                    if specific in langs:
                        target = specific
                if target in udhr_have:
                    continue
                file_to_code.setdefault(t, target)
        time.sleep(0.1)

    meta = fetch_media_info(sorted(file_to_code))
    by_code: dict[str, list[dict]] = {}
    for t, code in file_to_code.items():
        m = meta.get(t, {})
        secs = m.get("seconds")
        url = m.get("mp3") or ""
        if not url.startswith("https://upload.wikimedia.org/") or not secs or not MIN_SECONDS <= secs <= MAX_SECONDS:
            continue
        if not free(m.get("licence", "")):
            continue
        artist = speaker_name(t, m.get("artist", "")).strip(' "')
        if artist.lower().startswith("wikitongues"):
            artist = "Wikitongues"
        by_code.setdefault(code, []).append({
            "language": code,
            "file": t[5:],
            "mp3": url,
            "seconds": round(float(secs), 1),
            "licence": m.get("licence", ""),
            "artist": artist,
            "source": "Wikitongues",
            "page": "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(t.replace(" ", "_")),
            "peaks": "",
        })

    # Pick the recording closest to ~90 seconds (long enough to hear natural speech, short enough to stream quickly)
    rows = [min(v, key=lambda r: abs(r["seconds"] - 90)) for _, v in sorted(by_code.items())]
    for r in rows:
        r["peaks"] = peaks(r["mp3"])
    with OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {OUT}: Wikitongues oral history recordings for {len(rows)} languages")


if __name__ == "__main__":
    sys.exit(main())
