"""Linguistic documentation & foundational building blocks for every language (contextual, not scored).

For the ~2,685 living languages with no recorded technology or ML dataset yet (and for researchers
and communities working on any language), knowing what linguistic documentation already exists
separates languages that already have a full grammar, phoneme inventory, or comparative wordlist
from those where basic documentation has not yet been written.

Sources (all pinned open CLDF datasets + Glottolog 5.4):
  Glottolog 5.4  Most Extensive Description (MED: long grammar, grammar sketch, dictionary,
                 phonology/text, or wordlist/less), CC BY 4.0
  Lexibank 2     Standardised phonetic wordlists (lexibank/lexibank-analysed v2.2.6), CC BY 4.0
  WALS           World Atlas of Language Structures (cldf-datasets/wals v2020.6), CC BY 4.0
  Grambank       195-feature structural grammar database (grambank/grambank v1.0.3), CC BY 4.0
  PHOIBLE        Phoneme inventories (cldf-datasets/phoible v2.0.1), CC BY-SA 3.0

Run:  python -m ltdi.documentation   -> data/documentation.json
"""

from __future__ import annotations

import csv
import io
import json
from collections import defaultdict

from . import DATA
from .glottolog import med as glotto_med
from .http import fetch_text

LEXIBANK_TAG = "v2.2.6"
LEXIBANK_URL = f"https://raw.githubusercontent.com/lexibank/lexibank-analysed/{LEXIBANK_TAG}/cldf/languages.csv"
WALS_TAG = "v2020.6"
WALS_URL = f"https://raw.githubusercontent.com/cldf-datasets/wals/{WALS_TAG}/cldf/languages.csv"
GRAMBANK_TAG = "v1.0.3"
GRAMBANK_URL = f"https://raw.githubusercontent.com/grambank/grambank/{GRAMBANK_TAG}/cldf/languages.csv"
PHOIBLE_TAG = "v2.0.1"
PHOIBLE_URL = f"https://raw.githubusercontent.com/cldf-datasets/phoible/{PHOIBLE_TAG}/cldf/languages.csv"
# their values, for each language's count: WALS features coded, Grambank features answered (not "?"), and the
# phonemes in PHOIBLE's first inventory of the language
WALS_VALUES = WALS_URL.replace("languages.csv", "values.csv")
GRAMBANK_VALUES = GRAMBANK_URL.replace("languages.csv", "values.csv")
PHOIBLE_VALUES = PHOIBLE_URL.replace("languages.csv", "values.csv")


def _counts(url: str, keep=lambda r: True, by=lambda r: r["Language_ID"]) -> dict[str, int]:
    out: dict[str, int] = defaultdict(int)
    for r in _rows(url):
        if keep(r):
            out[by(r)] += 1
    return out


def _phonemes() -> dict[str, int]:
    """{glottocode: phonemes in the language's first PHOIBLE inventory}"""
    per = _counts(PHOIBLE_VALUES, by=lambda r: (r["Language_ID"], int(r["Contribution_ID"])))
    first: dict[str, tuple[int, int]] = {}
    for (lang, inv), n in per.items():
        if lang not in first or inv < first[lang][0]:
            first[lang] = (inv, n)
    return {lang: n for lang, (_, n) in first.items()}
UNIMORPH_COMMIT = "382fc6aea9f4b3c9667feb365446a373d2e4efdf"
UNIMORPH_URL = f"https://raw.githubusercontent.com/unimorph/unimorph.github.io/{UNIMORPH_COMMIT}/_data/languages.yml"

KAIKKI_URL = "https://kaikki.org/dictionary/index.html"
KAIKKI_SKIP = ("All languages", "Proto-", "Old ", "Middle ", "Ancient ", "Classical ", "Translingual")

OUT = DATA / "documentation.json"


def _rows(url: str) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(fetch_text(url))))


def _unimorph() -> dict[str, tuple[str, int]]:
    """{ltdi_code: (repo_iso, inflected_forms)} from unimorph.github.io/_data/languages.yml."""
    import re
    from .crosswalk import to_ltdi
    text = fetch_text(UNIMORPH_URL)
    out: dict[str, tuple[str, int]] = {}
    for block in re.split(r"(?m)^-\s+", text)[1:]:
        iso_m = re.search(r"^\s*iso:\s*([a-z]{2,3})\s*$", block, re.M)
        forms_m = re.search(r"^\s*forms:\s*(\d+)\s*$", block, re.M)
        if not iso_m:
            continue
        iso = iso_m.group(1).lower()
        forms = int(forms_m.group(1)) if forms_m else 0
        c = to_ltdi(iso)
        if c and (c not in out or forms > out[c][1]):
            out[c] = (iso, forms)
    return out


def _wiktionary(living: set[str]) -> dict[str, tuple[str, int]]:
    """{ltdi_code: (kaikki_slug, senses)} from kaikki.org Wiktionary extracts (>=500 senses)."""
    import html
    import re
    import urllib.parse
    from .names import resolve
    text = fetch_text(KAIKKI_URL)
    out: dict[str, tuple[str, int]] = {}
    for href, raw_name, senses_s in re.findall(
        r'<li><a href="([^/"]+)/index\.html">([^<]+?)\s*\((\d[\d,]*)\s+senses?\)</a></li>', text
    ):
        name = html.unescape(raw_name).strip()
        if any(name.startswith(p) for p in KAIKKI_SKIP):
            continue
        senses = int(senses_s.replace(",", ""))
        if senses < 500:
            continue
        c = resolve(name)
        if not c or c not in living:
            continue
        slug = urllib.parse.unquote(href)
        if c not in out or senses > out[c][1]:
            out[c] = (slug, senses)
    return out


def build() -> dict[str, dict]:
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    living = {l["code"] for l in langs if not l.get("extinct")}
    med_by_gc = glotto_med()
    unimorph = _unimorph()
    try:
        wiktionary = _wiktionary(living)
    except Exception as e:  # kaikki.org unreachable: keep the last build's entries rather than dropping them
        print(f"documentation: kaikki.org not read ({e}); keeping the last build's Wiktionary entries")
        old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
        wiktionary = {c: tuple(v["wiktionary"]) for c, v in old.items() if "wiktionary" in v}

    # Lexibank 2: max concept count & dataset count per glottocode / ISO
    lb_gc: dict[str, tuple[int, int]] = {}  # gc -> (max_concepts, n_datasets)
    lb_iso: dict[str, tuple[int, int]] = {}
    lb_ds_gc: dict[str, set[str]] = defaultdict(set)
    lb_ds_iso: dict[str, set[str]] = defaultdict(set)
    for r in _rows(LEXIBANK_URL):
        gc = (r.get("Glottocode") or "").strip()
        iso = (r.get("ISO639P3code") or "").strip().lower()
        ds = (r.get("Dataset") or "").strip()
        try:
            concepts = int(float(r.get("Concepts") or 0))
        except ValueError:
            concepts = 0
        if gc:
            lb_ds_gc[gc].add(ds)
            lb_gc[gc] = (max(concepts, lb_gc.get(gc, (0, 0))[0]), len(lb_ds_gc[gc]))
        if iso:
            lb_ds_iso[iso].add(ds)
            lb_iso[iso] = (max(concepts, lb_iso.get(iso, (0, 0))[0]), len(lb_ds_iso[iso]))

    # WALS: wals_codes per glottocode / ISO; the one with most features is used (German, not German (Berlin))
    wals_gc: dict[str, list[str]] = defaultdict(list)
    wals_iso: dict[str, list[str]] = defaultdict(list)
    for r in _rows(WALS_URL):
        wid = (r.get("ID") or "").strip()
        gc = (r.get("Glottocode") or "").strip()
        iso = (r.get("ISO639P3code") or "").strip().lower()
        if wid and gc:
            wals_gc[gc].append(wid)
        if wid and iso:
            wals_iso[iso].append(wid)

    # Grambank: ID per glottocode / ISO
    gb_gc: dict[str, str] = {}
    gb_iso: dict[str, str] = {}
    gb_lvl: dict[str, list[str]] = defaultdict(list)  # a language Grambank codes only through a dialect (Min Nan)
    for r in _rows(GRAMBANK_URL):
        gid = (r.get("ID") or "").strip()
        gc = (r.get("Glottocode") or "").strip()
        iso = (r.get("ISO639P3code") or "").strip().lower()
        if gid and gc:
            gb_gc.setdefault(gc, gid)
        if gid and (lvl := (r.get("Language_level_ID") or "").strip()) and lvl != gc:
            gb_lvl[lvl].append(gid)
        if gid and iso:
            gb_iso.setdefault(iso, gid)

    # PHOIBLE: ID per glottocode / ISO
    ph_gc: dict[str, str] = {}
    ph_iso: dict[str, str] = {}
    for r in _rows(PHOIBLE_URL):
        pid = (r.get("ID") or "").strip()
        gc = (r.get("Glottocode") or "").strip()
        iso = (r.get("ISO639P3code") or "").strip().lower()
        if pid and gc:
            ph_gc.setdefault(gc, pid)
        if pid and iso:
            ph_iso.setdefault(iso, pid)

    wals_n = _counts(WALS_VALUES)
    gb_n = _counts(GRAMBANK_VALUES, keep=lambda r: r["Value"] not in ("?", ""))
    ph_n = _phonemes()

    out: dict[str, dict] = {}
    for l in langs:
        code = l["code"]
        gc = (l.get("glottocode") or "").strip()
        iso = (l.get("iso_639_3") or "").strip().lower()
        entry: dict = {}
        if gc and gc in med_by_gc:
            m = med_by_gc[gc]
            entry["med"] = m["type"]
            entry["med_label"] = m["label"]
            if m["comment"]:
                entry["med_ref"] = m["comment"]
        if lb := (lb_gc.get(gc) or lb_iso.get(iso)):
            entry["lexibank"] = [lb[0], lb[1]]  # [max concepts, datasets]
        if wid := max(wals_gc.get(gc) or wals_iso.get(iso) or [""], key=lambda w: wals_n.get(w, 0)):
            entry["wals"] = [wid, wals_n.get(wid, 0)]  # [code, features]
        if gid := (gb_gc.get(gc) or gb_iso.get(iso) or max(gb_lvl.get(gc) or [""], key=lambda g: gb_n.get(g, 0))):
            entry["grambank"] = [gid, gb_n.get(gid, 0)]  # [id, features answered]
        if pid := (ph_gc.get(gc) or ph_iso.get(iso)):
            entry["phoible"] = [pid, ph_n.get(pid, 0)]  # [id, phonemes]
        if code in unimorph:
            entry["unimorph"] = [unimorph[code][0], unimorph[code][1]]
        if code in wiktionary:
            entry["wiktionary"] = [wiktionary[code][0], wiktionary[code][1]]
        if entry:
            out[code] = entry
    return out


def main() -> None:
    out = build()
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    ranked = {l["code"] for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8")) if not l.get("extinct")}
    r_out = {c: v for c, v in out.items() if c in ranked}
    print(f"wrote {OUT}: {len(out)} languages ({len(r_out)} ranked: "
          f"MED={sum('med' in v for v in r_out.values())}, "
          f"Lexibank={sum('lexibank' in v for v in r_out.values())}, "
          f"WALS={sum('wals' in v for v in r_out.values())}, "
          f"Grambank={sum('grambank' in v for v in r_out.values())}, "
          f"PHOIBLE={sum('phoible' in v for v in r_out.values())}, "
          f"UniMorph={sum('unimorph' in v for v in r_out.values())}, "
          f"Wiktionary={sum('wiktionary' in v for v in r_out.values())})")


if __name__ == "__main__":
    main()

