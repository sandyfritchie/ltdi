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


def _keys(r: dict) -> tuple[str, str]:
    """A source's row's language: (Glottocode, ISO 639-3 code), either of them empty if it has none."""
    return (r.get("Glottocode") or "").strip(), (r.get("ISO639P3code") or "").strip().lower()


class ByLanguage(dict):
    """A source's entries by Glottocode and by ISO 639-3 code; a language's own Glottocode comes first."""

    def of(self, gc: str, iso: str, default=None):
        return (gc and self.get(("gc", gc))) or (iso and self.get(("iso", iso))) or default

    @classmethod
    def ids(cls, url: str) -> "ByLanguage":
        """Every entry's ID, listed under each language it's for."""
        out = cls()
        for r in _rows(url):
            gc, iso = _keys(r)
            if wid := (r.get("ID") or "").strip():
                for k in (("gc", gc), ("iso", iso)):
                    if k[1]:
                        out.setdefault(k, []).append(wid)
        return out


def _lexibank() -> ByLanguage:
    """[the most concepts in one of its wordlists, datasets]"""
    datasets, out = defaultdict(set), ByLanguage()
    for r in _rows(LEXIBANK_URL):
        gc, iso = _keys(r)
        try:
            concepts = int(float(r.get("Concepts") or 0))
        except ValueError:
            concepts = 0
        for k in (("gc", gc), ("iso", iso)):
            if k[1]:
                datasets[k].add((r.get("Dataset") or "").strip())
                out[k] = [max(concepts, out.get(k, [0])[0]), len(datasets[k])]
    return out


def _grambank_dialects() -> dict[str, list[str]]:
    """Grambank's entries for a dialect, by its language's Glottocode: some languages have no other (Min Nan)."""
    out = defaultdict(list)
    for r in _rows(GRAMBANK_URL):
        gid, level = (r.get("ID") or "").strip(), (r.get("Language_level_ID") or "").strip()
        if gid and level and level != _keys(r)[0]:
            out[level].append(gid)
    return out


def _wiktionary_or_last(living: set[str]) -> dict[str, tuple[str, int]]:
    try:
        return _wiktionary(living)
    except Exception as e:  # kaikki.org unreachable: keep the last build's entries rather than dropping them
        print(f"documentation: kaikki.org not read ({e}); keeping the last build's Wiktionary entries")
        old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
        return {c: tuple(v["wiktionary"]) for c, v in old.items() if "wiktionary" in v}


def build() -> dict[str, dict]:
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    med_by_gc, unimorph = glotto_med(), _unimorph()
    wiktionary = _wiktionary_or_last({l["code"] for l in langs if not l.get("extinct")})
    lexibank, wals, grambank, phoible = _lexibank(), *map(ByLanguage.ids, (WALS_URL, GRAMBANK_URL, PHOIBLE_URL))
    dialects = _grambank_dialects()
    features, answers, phonemes = _counts(WALS_VALUES), _counts(GRAMBANK_VALUES, keep=lambda r: r["Value"] not in ("?", "")), _phonemes()

    out: dict[str, dict] = {}
    for l in langs:
        code, gc, iso = l["code"], (l.get("glottocode") or "").strip(), (l.get("iso_639_3") or "").strip().lower()
        entry: dict = {}
        if m := med_by_gc.get(gc):
            entry["med"] = m["type"]
            entry["med_label"] = m["label"]
            if m["comment"]:
                entry["med_ref"] = m["comment"]
        if lb := lexibank.of(gc, iso):
            entry["lexibank"] = lb
        if ids := wals.of(gc, iso):  # the one with most features: German, not German (Berlin)
            wid = max(ids, key=lambda w: features.get(w, 0))
            entry["wals"] = [wid, features.get(wid, 0)]
        if ids := grambank.of(gc, iso):
            entry["grambank"] = [ids[0], answers.get(ids[0], 0)]
        elif ids := dialects.get(gc):
            gid = max(ids, key=lambda g: answers.get(g, 0))
            entry["grambank"] = [gid, answers.get(gid, 0)]
        if ids := phoible.of(gc, iso):
            entry["phoible"] = [ids[0], phonemes.get(ids[0], 0)]
        if code in unimorph:
            entry["unimorph"] = list(unimorph[code][:2])  # [the repository's code, inflected forms]
        if code in wiktionary:
            entry["wiktionary"] = list(wiktionary[code][:2])  # [kaikki.org's page, senses]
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

