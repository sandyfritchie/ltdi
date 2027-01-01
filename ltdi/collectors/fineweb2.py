"""FineWeb-2: filtered web text, words per language (train split, all scripts).

Also FineWeb-2's published share of each language's documents from Bible-related sites
(bible_ratio), which narrows what the word count means: for 1,266 of its 1,795 subsets most
documents come from Bible sites.

FineWeb-2 files a document under the language GlotLID gives the whole of it, and for some languages much of
what's filed is in another (Hindi under Angika, Persian under Gilaki), so each subset's words count at the
share of its text that GlotLID gives the language line by line (data/fineweb2_lid.csv, from
tools/fineweb2_check.py; in_language below says what counts).

FineWeb-2 covers non-English languages only; English is in FineWeb.

Where MADLAD-400 (Google's audited web corpus, also from Common Crawl) holds more words for a language
than FineWeb-2, its count is used instead (config/madlad_words.csv, counted with tools/text_words.py),
with its auditors' notes on Bible and jw.org text standing in for the Bible share. Where HPLT 3.0 (the
HPLT project's web text from the Internet Archive and Common Crawl, CC0) holds more than either, its
count is used (config/hplt_words.csv, estimated with tools/hplt_words.py); HPLT publishes no Bible
share, so FineWeb-2's (or MADLAD-400's notes) stands in. The three overlap, so they're never added together.
"""

from __future__ import annotations

import csv
import io

from .. import CONFIG, DATA, links
from ..crosswalk import to_ltdi
from ..http import fetch_text
from ..records import Record, write_parts
from . import sum_by_language
from .opus import counts_as
from ._common import ltdi_codes

MADLAD = "https://huggingface.co/datasets/allenai/MADLAD-400"
HPLT = "https://hplt-project.org/datasets/v3.0"
CHECKED = DATA / "fineweb2_lid.csv"
URL = "https://raw.githubusercontent.com/huggingface/fineweb-2/d0defb24f193bb9a5a11b8b14524a03c4858e1b6/fineweb2-language-distribution.csv"


def _share(r: dict, col: str) -> float:
    try:
        return float(r[col])
    except (KeyError, ValueError):
        return 0.0


def madlad() -> dict[str, tuple[float, float, str]]:
    """code -> (words, Bible share, auditors' notes) from config/madlad_words.csv."""
    path = CONFIG / "madlad_words.csv"
    if not path.exists():
        return {}
    out: dict[str, list] = {}
    with path.open(encoding="utf-8") as f:
        for r in csv.DictReader(l for l in f if not l.startswith("#")):
            w, b = float(r["words"]), float(r["bible_share"])
            x = out.setdefault(r["language"], [0.0, 0.0, []])
            x[0] += w
            x[1] += w * b
            x[2].append(r["audit_note"])
    return {c: (w, bw / w if w else 0.0, "; ".join(n for n in notes if n)) for c, (w, bw, notes) in out.items()}


def hplt() -> dict[str, float]:
    """code -> words, from config/hplt_words.csv (a language's scripts summed)."""
    path = CONFIG / "hplt_words.csv"
    if not path.exists():
        return {}
    with path.open(encoding="utf-8") as f:
        return sum_by_language((r["language"], float(r["words"])) for r in csv.DictReader(l for l in f if not l.startswith("#")))


def rows_read() -> list[dict]:
    return [r for r in csv.DictReader(io.StringIO(fetch_text(URL)))
            if r["split"] == "train" and not r["subset"].endswith("_removed") and r["words"] not in ("", "-")
            and to_ltdi(r["subset"])]  # nrm_Latn is left out: it isn't Narom (config/crosswalk.csv)


# Lines in these standards aren't counted as their macrolanguage's other members: Standard Arabic isn't
# Najdi, nor standard Malay Musi, nor standard Albanian Gheg
STANDARDS = {"arb", "zsm", "als"}
# GlotLID can take a small language's text for a close relative's (Kirundi for Kinyarwanda, one Quechua for
# another), so a line in another language counts against a subset only if that language is much larger in
# FineWeb-2, as what ends up misfiled is: this many times the subset's words, and at least a million. Tested on
# translations of the Universal Declaration of Human Rights, which should (and nearly all do) count in full
LARGER, AT_LEAST = 5, 1e6


def in_language(subset: str, label: str, words: dict[str, float]) -> bool:
    """Whether a line GlotLID labels `label` counts as the language of `subset` (words: each subset's words)."""
    iso, code = label.split("_")[0], to_ltdi(subset)
    if iso in ("zxx", "und"):  # not language: code, addresses, noise
        return False
    if to_ltdi(iso) == code or (iso not in STANDARDS and counts_as(code, label)):
        return True
    return iso != "eng" and words.get(label, 0.0) < max(LARGER * words[subset], AT_LEAST)


def shares(words: dict[str, float]) -> dict[str, float]:
    """subset -> the share of its text in its language, where checked."""
    if not CHECKED.exists():
        return {}
    out = {}
    with CHECKED.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["subset"] not in words:
                continue
            found = [x.rsplit(":", 1) for x in r["labels"].split()]
            # only the largest labels are kept; what's left over is given the benefit of the doubt
            other = sum(float(n) for lab, n in found if not in_language(r["subset"], lab, words))
            out[r["subset"]] = round(1 - other / float(r["characters_checked"]), 3)
    return out


def subsets() -> list[str]:
    """The subsets counted, for tools/fineweb2_check.py: those with any words that could score."""
    return [r["subset"] for r in rows_read() if float(r["words"]) >= 1e4]


def collect() -> list[Record]:
    rows = rows_read()
    share = shares({r["subset"]: float(r["words"]) for r in rows})
    for r in rows:
        r["filed"] = float(r["words"])
        r["words"] = r["filed"] * share.get(r["subset"], 1.0)
    words = sum_by_language((r["code"], float(r["words"])) for r in rows)
    # FineWeb-2's own share of each subset's documents from Bible- and Wikipedia-related sites,
    # averaged over a language's subsets by their words
    bible = sum_by_language((r["code"], float(r["words"]) * _share(r, "bible_ratio")) for r in rows)
    wiki = sum_by_language((r["code"], float(r["words"]) * _share(r, "wiki_ratio")) for r in rows)
    # each language's largest subset, for the link to its data
    subset: dict[str, tuple[float, str]] = {}
    for r in rows:
        c = to_ltdi(r["code"])
        if c and float(r["words"]) > subset.get(c, (0.0, ""))[0]:
            subset[c] = (float(r["words"]), r["subset"])
    # all that FineWeb-2 files under each language, before the discount for text in others
    gross = sum_by_language((r["code"], r["filed"]) for r in rows)

    def filed(code: str) -> str:
        part = words[code] / gross[code] if gross.get(code) else 1.0
        return "Train split, all scripts summed" + (
            f"; {part:.0%} of a sample of its text is in the language, so {words[code]:,.0f} of {gross[code]:,.0f} words are counted"
            if part < 0.95 else "")

    mad = madlad()
    hp = hplt()
    # each source's own count, for the language page: the largest is the one counted
    write_parts("fineweb2", [r for code in ltdi_codes() if code != "en" for r in (
        *([(code, "web_text_words", "FineWeb-2", round(words[code]), "words", links.fineweb2(subset[code][1]) if code in subset else URL, filed(code))] if words.get(code) else []),
        *([(code, "web_text_words", "MADLAD-400 (clean)", round(mad[code][0]), "words", links.madlad(links.madlad_label(code)) if links.madlad_label(code) else MADLAD, "Clean subset")] if mad.get(code, (0,))[0] else []),
        *([(code, "web_text_words", "HPLT 3.0", round(hp[code]), "words", HPLT, "Estimated from its characters")] if hp.get(code) else []))])
    out = []
    for code in ltdi_codes():
        if code == "en":
            out.append(Record(
                "en", "web_text_words", 1e12, "words", "FineWeb", URL, method="manual",
                note="English is not in FineWeb-2; FineWeb (English) holds ~15T tokens. "
                     "Recorded at a nominal 1T words, above the goalpost maximum.",
            ))
            continue
        if hp.get(code, 0.0) > max(words.get(code, 0.0), mad.get(code, (0.0,))[0]):
            others = f"FineWeb-2's {words.get(code, 0.0):,.0f} words" + (f" and MADLAD-400's {mad[code][0]:,.0f}" if code in mad else "")
            out.append(Record(code, "web_text_words", round(hp[code]), "words", "HPLT 3.0", HPLT, method="estimate",
                              note=f"HPLT 3.0 holds more than {others}, so it's used instead; its words are estimated from "
                                   f"its characters, the words per character of up to 100 documents from each quality bin, "
                                   f"and the share of them GlotLID identifies as the language"))
            if words.get(code):  # HPLT publishes no Bible share: FineWeb-2's stands in, so Bible-heavy text still counts for less
                b = bible.get(code, 0.0) / words[code]
                out.append(Record(code, "web_text_bible_share", round(b, 3), "share", "FineWeb-2", URL,
                                  note="FineWeb-2's share of the documents from Bible-related sites, standing in for HPLT 3.0's, "
                                       "which isn't published"))
            elif code in mad:
                out.append(Record(code, "web_text_bible_share", round(mad[code][1], 3), "share", "MADLAD-400 (clean)", MADLAD,
                                  note="From the MADLAD-400 auditors' notes, standing in for HPLT 3.0's, which isn't published"))
            continue
        if code in mad and mad[code][0] > words.get(code, 0.0):
            w, b, notes = mad[code]
            out.append(Record(code, "web_text_words", w, "words", "MADLAD-400 (clean)", MADLAD,
                              note=f"MADLAD-400 holds more than FineWeb-2's {words.get(code, 0.0):,.0f} words, so it's used instead"))
            out.append(Record(code, "web_text_bible_share", round(b, 3), "share", "MADLAD-400 (clean)", MADLAD,
                              note=f"From the MADLAD-400 auditors' notes on a sample: {notes}" if notes else "From the MADLAD-400 auditors' notes"))
            continue
        out.append(Record(code, "web_text_words", round(words.get(code, 0.0)), "words", "FineWeb-2", URL,
                          note=filed(code)))
        if words.get(code):
            b, w = bible.get(code, 0.0) / words[code], wiki.get(code, 0.0) / words[code]
            out.append(Record(code, "web_text_bible_share", round(b, 3), "share", "FineWeb-2", URL,
                              note=f"FineWeb-2's share of the documents from Bible-related sites; "
                                   f"{w:.0%} are from Wikipedia-related sites"))
    return out
