"""Mozilla Data Collective (mozilladatacollective.com): speech datasets that communities and
organisations share there, from its public catalog API (no key needed for the list).

Open speech counts towards open_speech_hours (speech.py reads these records; run mdc first):
  speech_mdc                    read speech under an open licence (CC0, CC BY, CC BY-SA, ...)
  speech_mdc_nc                 read speech free to download under a non-commercial or otherwise
                                restricted licence (CC BY-NC, CC BY-ND, NOODL)
  speech_mdc_spontaneous(_nc)   the same for conversation, interviews, voice notes and video

Datasets sold for a fee or shared under the platform's own or a company's data licence agreement aren't
open data, so they aren't counted; they're listed in data/licensed_speech.csv for each language's page.

Left out: Common Voice (counted from its own release files, common_voice.py) and copies of it; datasets
the Index already counts from their own source (FLEURS, WAXAL, IndicVoices, ...); synthetic speech;
evaluation sets; listings without files; untranscribed field recordings; transcripts made by a model
(pseudo-labels); earlier versions of a dataset shared again; sample sets shared beside the full dataset
they come from; and datasets covering several languages at once. Hours are
read from each dataset's own name and description ("9.8h", "150 Hours", "56 minutes"): a dataset that
doesn't state its hours is listed but adds none. The same OpenSLR corpus shared twice counts once.

Run:  python -m ltdi.collectors mdc   (needs mozilladatacollective.com)
"""

from __future__ import annotations

import csv
import json
import re
from collections import defaultdict

from .. import DATA
from ..crosswalk import to_ltdi
from ..http import fetch_json
from ..records import Record
from ._common import ltdi_codes

API = "https://mozilladatacollective.com/api/datasets?limit=100&page={page}"
SITE = "https://mozilladatacollective.com/datasets"
LICENSED = DATA / "licensed_speech.csv"
COUNTED = DATA / "mdc_datasets.csv"  # each counted dataset, for the database download

OPEN = {"CC0-1.0", "CC-BY-4.0", "CC-BY-3.0", "CC-BY-SA-4.0", "CC-BY-SA-3.0", "Apache-2.0", "MIT", "GPL-3.0",
        "ODbL-1.0", "Unlicense", "PDDL-1.0"}
RESTRICTED = re.compile(r"\bN[CD]\b|-N[CD]\b|NOODL", re.I)  # non-commercial, no-derivatives, NOODL
# locales the catalog gives a code the Index reads differently (checked against each dataset's name)
LOCALE_FIX = {"srk": "skr", "cn": "cmn"}
COUNTED_ELSEWHERE = re.compile(r"\b(FLEURS|NaijaVoices|WAXAL|IndicVoices|Kathbath|Shrutilipi|Vaani|VoxPopuli|"
                               r"Multilingual LibriSpeech|YODAS|WenetSpeech|GigaSpeech|OpenSLR|Omnilingual|African Next Voices|AfriVoices|"
                               r"Maseno)\b", re.I)  # Maseno's Dholuo set is part of AfriVoices-KE
MACHINE = re.compile(r"pseudo[- ]?label|machine[- ]transcri|automatic(?:ally)?[- ]transcri", re.I)  # not human-checked
SPONTANEOUS = re.compile(r"spontaneous|conversation|interview|vlog|voice[- ]notes?|free[- ]form|YouTube|"
                         r"radio|broadcast|podcast|call[- ]cent", re.I)
HOURS = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*\+?\s*(?:hours?|hrs?|h)\b", re.I)
MINUTES = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(?:minutes|mins?)\b", re.I)
PART = re.compile(r"\bPart\s*\d+\s*of\s*(\d+)", re.I)               # 'Somali (68 hours), Part 1 of 3': 68 in all
VERSION = re.compile(r"\s*\((?:V|Version\s*)(\d+)(?:\s*-\s*Part\s*\d+)?\)\s*$")  # 'Khmer ... (Version 3 - Part 2)'
# Shared again in a fuller form, so counted once (the fuller one stays)
SUPERSEDED = re.compile(r"^Thorsten-Voice Dataset 20\d\d\.\d\d$")


def catalog() -> list[dict]:
    items, page = [], 1
    while True:
        got = fetch_json(API.format(page=page))
        items += got.get("items", [])
        if not got.get("items") or len(items) >= got.get("total", 0):
            return items
        page += 1


def hours_of(d: dict) -> float | None:
    """The hours a dataset states, from its name first, then its descriptions."""
    for i, text in enumerate((d.get("name"), d.get("shortDescription"), d.get("longDescription"))):
        if not text:
            continue
        if m := HOURS.search(text):
            part = PART.search(d.get("name") or "")
            return float(m.group(1).replace(",", "")) / (int(part.group(1)) if part and i == 0 else 1)
        if m := MINUTES.search(text):
            return float(m.group(1).replace(",", "")) / 60
    return None


def name_of(d: dict) -> str:
    return re.sub(r"\s*\U0001F6A7\s*", " ", d.get("name") or "").strip()  # the platform's construction-sign marks


def kind_of(d: dict) -> str:
    """open, restricted (free, but not for every use) or licensed (a fee, or a data licence agreement)."""
    lic = d.get("licenseAbbreviation") or ""
    if (d.get("pricing") or {}).get("isPaid") or d.get("isPaid"):
        return "licensed"
    if lic in OPEN:
        return "open"
    return "restricted" if RESTRICTED.search(lic) else "licensed"


def version_of(name: str) -> int:
    v = VERSION.search(name)
    return int(v.group(1)) if v else 1


def left_out(d: dict, latest: dict[str, int]) -> bool:
    """Whether a listing is one the module docstring leaves out, by its name, maker and size."""
    org = (d.get("organization") or {}).get("name") or ""
    name, text = name_of(d), text_of(d)
    return (d.get("task") not in ("ASR", "TTS") or org == "Mozilla Common Voice" or name.startswith("Common Voice")
            or bool(re.search(r"\bsynthe(?:tic|ic|sized)\b", text, re.I)) or bool(COUNTED_ELSEWHERE.search(f"{text} {org}"))
            or (d.get("sizeBytes") or 0) < 5e6
            or version_of(name) < latest[VERSION.sub("", name)] or bool(SUPERSEDED.match(name))
            or bool(re.search(r"\bAudio$", name))  # field recordings; their transcribed part is shared as its own dataset
            or bool(MACHINE.search(text)))  # transcripts made by a model, as with other sources' machine-labelled hours


def text_of(d: dict) -> str:
    return " ".join(filter(None, [d.get("name"), d.get("shortDescription")]))


def language_of(d: dict) -> str | None:
    """The one language a dataset is in; None for several, or one the Index doesn't have."""
    locs = [p.strip() for p in re.split(r"[,;]", d.get("locale") or "") if p.strip()]
    return to_ltdi(LOCALE_FIX.get(locs[0], locs[0])) if len(locs) == 1 else None


def drop_samples(counted: list[dict]) -> list[dict]:
    """Without the sample sets shared beside the full dataset they come from ('TWB Voice Hausa TTS Sample Set'
    beside 'TWB Voice 1.0 - Hausa'), which has them in it."""
    is_sample = lambda d: re.search(r"\bsample\b", d["label"], re.I)
    stem = lambda d: " ".join((re.sub(r"\bsample\b", "", d["label"], flags=re.I) if is_sample(d) else d["label"]).split()[:2]).lower()
    return [d for d in counted if not is_sample(d) or not any(
        o["language"] == d["language"] and o["key"] != d["key"] and o["exact"] > d["exact"]
        and " ".join(o["label"].split()[:2]).lower() == stem(d) for o in counted)]


def _write(path, fields: list[str], rows: list[dict], by: tuple[str, ...]) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n", extrasaction="ignore")
        w.writeheader()
        w.writerows(sorted(rows, key=lambda r: tuple(r[k] for k in by)))


def collect() -> list[Record]:
    codes, items = set(ltdi_codes()), catalog()
    latest: dict[str, int] = defaultdict(int)  # of a dataset shared in versions, only the latest counts
    for d in items:
        base = VERSION.sub("", name_of(d))
        latest[base] = max(latest[base], version_of(name_of(d)))
    counted: dict[tuple, dict] = {}  # (language, indicator, dataset) -> what's counted for it
    licensed = []
    for d in items:
        code = None if left_out(d, latest) else language_of(d)
        if code not in codes:
            continue
        name, text, org, lic = name_of(d), text_of(d), (d.get("organization") or {}).get("name") or "", d.get("licenseAbbreviation") or ""
        h, kind, url = hours_of(d), kind_of(d), d.get("datasetUrl") or f"{SITE}/{d['id']}"
        if kind == "licensed":
            licensed.append({"language": code, "name": name, "steward": org,
                             "task": "speech recognition" if d.get("task") == "ASR" else "text-to-speech",
                             "hours": "" if h is None else round(h, 1), "licence": lic,
                             "paid": "yes" if (d.get("pricing") or {}).get("isPaid") else "no", "url": url})
            continue
        if not h or re.search(r"evaluation|test set|benchmark", text, re.I):
            continue
        ind = "speech_mdc" + ("_spontaneous" if SPONTANEOUS.search(text) else "") + ("_nc" if kind == "restricted" else "")
        slr = re.search(r"OpenSLR\s*(\d+)", text, re.I)
        key = f"openslr{slr.group(1)}" if slr else d["id"]
        if h > counted.get((code, ind, key), {"exact": 0})["exact"]:
            counted[code, ind, key] = {
                "language": code, "indicator": ind, "key": key, "name": name, "steward": org, "hours": round(h, 1), "exact": h, "licence": lic,
                "url": url, "label": f"{name}{f' ({org})' if org else ''} {h:,.1f} h, {d.get('licenseAbbreviation')}"}

    kept = drop_samples(list(counted.values()))
    _write(LICENSED, ["language", "name", "steward", "task", "hours", "licence", "paid", "url"], licensed, ("language", "name"))
    _write(COUNTED, ["language", "indicator", "name", "steward", "hours", "licence", "url"], kept, ("language", "indicator", "name"))
    by: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for d in kept:
        by[d["language"], d["indicator"]].append(d)
    return [Record(code, ind, round(sum(d["exact"] for d in ds), 1), "hours", "Mozilla Data Collective", SITE, method="listing",
                   note="; ".join(d["label"] for d in sorted(ds, key=lambda d: -d["exact"])))
            for (code, ind), ds in sorted(by.items())]


if __name__ == "__main__":
    print(json.dumps([r.__dict__ for r in collect()][:5], indent=1, default=str))
