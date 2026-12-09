"""A stable data interface: one JSON file per language, at a fixed address, with a published schema.

    site/api/v1/index.json                 every language: code, name, score, rank, tier, file
    site/api/v1/languages/<code>.json      one language: scores, technologies, values, flags, family,
                                           countries and locales, opportunities
    site/api/v1/services.json              the services and benchmarks checked, by technology
    site/api/v1/indicators.json            each indicator's unit and usual note
    site/api/v1/sources.json               each source a value comes from
    site/api/v1/schema.json                JSON Schema for the language files
    site/api/v1/languages.ndjson.gz        every language file, one per line, gzipped: all of them in one request
    site/api/v1/lookup.json                each ISO 639-3 code, Glottocode and other name to the Index's code

Served by GitHub Pages at https://langtechindex.org/api/v1/..., which allows requests from any site.
The files are generated when the site is published (pages.yml runs python -m ltdi.api), not committed:
they come entirely from the committed data and config, and would add 40 MB to the repository each edition.

Stability: within v1, fields are only added, never renamed or removed, and their meanings don't change.
Values change with each edition (the "edition" field says which); a change of method raises
"methodology_version". Anything that would break a reader goes to /api/v2/, with v1 kept for at least
one edition alongside it. Written by build_site, so it always matches the site."""

from __future__ import annotations

import csv
import gzip
import json
import re
import shutil
from collections import Counter

from . import DATA
from .backbone import absorbed_by

API_VERSION = "1.0"
BASE = "https://langtechindex.org/api/v1"
SITE_URL = "https://langtechindex.org"


def _dump(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def write_api(site, scores: dict, flags: dict, families: tuple[dict, set], gnames: dict[str, str]) -> int:
    """Write site/api/v1; returns the number of language files."""
    out = site / "api" / "v1"
    shutil.rmtree(out, ignore_errors=True)
    (out / "languages").mkdir(parents=True)
    cfg = scores["config"]
    meta = {"api_version": API_VERSION, "edition": scores["edition"],
            "methodology_version": cfg["meta"].get("methodology_version"), "schema": f"{BASE}/schema.json"}
    about = {"licence": "CC BY-SA 4.0", "documentation": f"{SITE_URL}/about",
             "cite": f"Ritchie, Sandy ({scores['edition'][:4]}). Language Technology Development Index (LTDI), edition {scores['edition']}. {SITE_URL}",
             "stability": "Within v1, fields are only added, never renamed or removed, and their meanings don't change. "
                          "Values change with each edition; a change of method raises methodology_version. "
                          "Breaking changes go to /api/v2/, with v1 kept alongside it for at least one edition."}
    techs = cfg["dimensions"]["tech"]["technologies"]
    tier_label = {k: t for k, t, *_ in cfg["tiers"]["cutoffs"]} | {k: t for k, t, *_ in cfg["tiers"]["stages"]}
    rr = {}
    if (DATA / "sensitivity.csv").exists():
        rr = {r["code"]: [int(r["rank_p5"]), int(r["rank_p95"])] for r in csv.DictReader((DATA / "sensitivity.csv").open(encoding="utf-8"))}
    fam, isolates = families
    from .build_site import NOT_PLACES, PARTS, what_label
    from .demand import STATUS_LABEL, country_literacy, language_literacy, official
    from .organisations import for_language
    off, lit, clit, label = official(), language_literacy(), country_literacy(), what_label(scores)
    from .build_site import udhr_audio, udhr_samples
    from .export import _csv_rows, relatives
    from . import CONFIG
    samples, audio, rel = udhr_samples(), udhr_audio(), relatives(scores["languages"])
    stype = {r["script"]: r["type"] for r in _csv_rows(CONFIG / "script_types.csv")}
    beh = {r["script"]: r for r in _csv_rows(CONFIG / "script_behaviours.csv")}
    langs_meta = {l["code"]: l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}
    locale_ids = [i for t in techs.values() if "indicator" in t for i in (t["indicator"], (t.get("also") or {}).get("indicator")) if i]
    svc_tech: dict[str, set[str]] = {}
    for s in scores["services"]:
        svc_tech.setdefault(s["technology"], set()).add(s["id"])

    # shared tables: sources (url may hold {lang}), and each indicator's unit and most common note
    sources: dict[tuple, int] = {}
    notes: dict[str, Counter] = {}
    units: dict[str, str] = {}
    for fs in scores["facts"].values():
        for i, f in fs.items():
            units[i] = f["unit"]
            notes.setdefault(i, Counter())[f["note"] or ""] += 1
    usual = {i: c.most_common(1)[0][0] for i, c in notes.items()}

    def fact(code: str, f: dict, i: str) -> dict:
        url = re.sub(rf"(?<=[=:&/#]){re.escape(code)}(?=$|[/&#?.])", "{lang}", f["url"])  # yo.wikipedia.org too
        sid = sources.setdefault((f["source"], url, f["retrieved"], f["method"]), len(sources))
        return {"value": f["value"], "source": sid, **({"note": f["note"]} if f["note"] and f["note"] != usual[i] else {})}

    from .varieties import read as read_varieties
    varieties = read_varieties()
    index, docs = [], []
    for l in scores["languages"]:
        code = l["code"]
        fs = scores["facts"].get(code, {})
        p = fam.get(code, [])
        doc = {
            **meta,
            "code": code, "name": l["name"], "autonym": l.get("autonym"), "iso_639_3": l.get("iso_639_3"),
            "glottocode": l.get("glottocode"), "alt_names": l.get("alt_names") or [],
            "speakers": l.get("speakers"), "speakers_source": l.get("speakers_source") if l.get("speakers") else None,
            "extinct": bool(l.get("extinct")), "endangerment": l.get("endangerment") or None,
            "family": ({"isolate": True} if code in isolates else
                       {"isolate": False, "path": [{"glottocode": g, "name": gnames.get(g, g)} for g in p]} if p else None),
            "scripts": l.get("scripts") or [],
            # each script with its type and what it needs from fonts and text engines (SIL's Writing Systems
            # Technical Resources), main script first
            "script_details": [{"script": sc, "type": stype.get(sc) or None,
                                "behaviours": [b for b in (beh.get(sc, {}).get("behaviour") or "").split(";") if b],
                                "word_spaces": beh.get(sc, {}).get("word_spaces") or None} for sc in l.get("scripts") or []],
            "autonyms": [{"script": sc, "name": n} for sc, n in (langs_meta.get(code, {}).get("autonyms") or
                                                                 ([[(l.get("scripts") or [""])[0], l["autonym"]]] if l.get("autonym") else []))],
            "writing_samples": [{"text": sm[0], "tag": sm[1], "script": sm[5], "romanisation": sm[7] or None,
                                 "source": sm[8] if len(sm) > 8 else "UDHR in XML"} for sm in samples.get(code, [])],
            **({"recording": {"url": audio[code]["mp3"], "seconds": audio[code]["seconds"], "licence": audio[code]["licence"],
                              "reader": audio[code]["artist"] or None, "page": audio[code]["page"]}} if code in audio else {}),
            "better_supported_relatives": rel.get(code, []),
            # its dialects and regional varieties (ltdi.varieties: GRN's Registry of Language Varieties and Glottolog)
            "varieties": [{"name": v["name"], "country": v["country"] or None, "location": v["location"] or None,
                           "other_names": [n for n in v["other_names"].split("; ") if n], "rolv_code": v["rolv_code"] or None,
                           "language_tag": v["language_tag"] or None, "glottocode": v["glottocode"] or None}
                          for v in varieties.get(code, [])],
            # places people live: not CLDR's pseudo-locales (XA) or uninhabited territories (Antarctica, say),
            # and, for locales, not its codes for parts of other countries (the Canary Islands, say)
            "countries": [{"code": c["code"], "speakers": c.get("speakers"), "scripts": c.get("scripts") or [],
                           "census_only": bool(c.get("census_only"))} for c in l["countries"] if c["code"] not in NOT_PLACES],
            "locales": [f"{code}-{s.title()}-{c['code'].upper()}" for c in l["countries"]
                        if not c.get("census_only") and c["code"] not in NOT_PLACES | PARTS
                        for s in (c.get("scripts") or (l.get("scripts") or [])[:1])],
            # countries only, as in countries and locales: no uninhabited territories or parts of a country
            "official_in": {c: STATUS_LABEL[st] for c, st in sorted(off.get(code, {}).items()) if c not in NOT_PLACES | PARTS},
            "literacy": {c["code"]: {"adults": clit.get(c["code"]), **({"in_language": lit[code][c["code"]]} if c["code"] in lit.get(code, {}) else {})}
                         for c in l["countries"] if not c.get("census_only") and c["code"] in clit and c["code"] not in NOT_PLACES | PARTS},
            "organisations": for_language(set(l["offers"]), fs, label),
            "engineering_flags": flags.get(code, {}).get("flags", []),
            **({"lookalike_letters": flags[code]["lookalikes"]} if "lookalikes" in flags.get(code, {}) else {}),
            "score": {"ltdi": l["ltdi"], "rank": l.get("rank"), "tied_with": l.get("tied") or 0,
                      "rank_range_90": rr.get(code), "tier": tier_label.get(l["tier"], l["tier"]),
                      "dimensions": {k: {"score": d["score"], "unfloored": d["raw"]} for k, d in l["dimensions"].items()}},
            "technologies": {t: {"level": l["levels"].get(t), **({"gap": l["gaps"][t]} if l["gaps"].get(t) else {}),
                                 # locale data: CLDR's and SIL's, where the language has them
                                 "offered_by": [s for s in l["offers"] if s in svc_tech.get(t, set())] if "indicator" not in techs[t]
                                 else [i for i in locale_ids if (fs.get(i) or {}).get("value")]} for t in techs},
            "values": {i: fact(code, f, i) for i, f in fs.items() if not (f["unit"] == "bool" and not f["value"])},
            "opportunities": [{"key": o["key"], "type": o["type"], "technology": o["technology"], "title": o["title"],
                               "why": o.get("why") or o.get("detail"), "priority_now": o.get("priority_now"),
                               "priority_5y": o.get("priority_5y"), "id": o["id"], "size": o.get("size"),
                               "page": f"{SITE_URL}/#opp-{o['id']}",
                               "steps": [{"step": s[0], "detail": s[1]} for s in o.get("steps") or []],
                               "still_needed": o.get("missing"),
                               "starter_kit": [{"indicator": k["indicator"], "name": k["name"], "what": k.get("what"),
                                                "amount": k.get("size"), "licence": k.get("licence"),
                                                "commercial_use": k.get("commercial"), "link": k.get("link")}
                                               for k in o.get("kit") or []]}
                              for o in l["opportunities"]],
            "links": {"page": f"{SITE_URL}/language/{code}", "linguameta": l.get("source")},
        }
        (out / "languages" / f"{code}.json").write_text(_dump(doc), encoding="utf-8")
        docs.append(_dump(doc))
        index.append({"code": code, "name": l["name"], "iso_639_3": l.get("iso_639_3"), "ltdi": l["ltdi"],
                      "rank": l.get("rank"), "tier": tier_label.get(l["tier"], l["tier"]), "file": f"languages/{code}.json"})

    (out / "index.json").write_text(_dump({**meta, **about, "count": len(index), "languages": index}), encoding="utf-8")
    (out / "services.json").write_text(_dump({**meta, "technologies": {t: techs[t]["label"] for t in techs}, "services": [
        {k: v for k, v in s.items() if v not in ("", None)} for s in scores["services"]]}), encoding="utf-8")
    (out / "indicators.json").write_text(_dump({**meta, "indicators": {
        i: {"unit": units[i], **({"note": usual[i]} if usual[i] else {})} for i in sorted(units)}}), encoding="utf-8")
    (out / "sources.json").write_text(_dump({**meta, "note": "A source's url may contain {lang}: replace it with the language's code. "
        "A value drawn from several pages has each in urls; url then holds them all, separated by spaces.",
        "sources": [{"id": i, "name": k[0], "url": k[1], **({"urls": k[1].split()} if " " in (k[1] or "") else {}),
                     "retrieved": k[2], "method": k[3]} for k, i in sources.items()]}),
        encoding="utf-8")
    # all the language files in one (mtime 0: the same bytes for the same data)
    with gzip.GzipFile(out / "languages.ndjson.gz", "wb", mtime=0) as z:
        z.write(("\n".join(docs) + "\n").encode("utf-8"))
    # from other identifiers to the Index's code; a name several languages share isn't listed
    langs = scores["languages"]
    alt: dict[str, set[str]] = {}
    for l in langs:
        for n in {l["name"], *(l.get("alt_names") or [])}:
            alt.setdefault(n.casefold(), set()).add(l["code"])
    (out / "lookup.json").write_text(_dump({**meta,
        # and the codes scored under another (azj -> az, swh -> sw, arb -> ar)
        "iso_639_3": {**{m: c for m, c in absorbed_by().items() if any(l["code"] == c for l in langs)},
                      **{l["iso_639_3"]: l["code"] for l in langs if l.get("iso_639_3")}},
        "glottocode": {l["glottocode"]: l["code"] for l in langs if l.get("glottocode")},
        "name": {n: next(iter(c)) for n, c in sorted(alt.items()) if len(c) == 1}}), encoding="utf-8")
    (out / "schema.json").write_text(json.dumps(SCHEMA, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return len(index)


_num = {"type": ["number", "null"]}
_str = {"type": ["string", "null"]}
SCHEMA = {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": f"{BASE}/schema.json",
    "title": "LTDI language file, API v1",
    "description": "One language in the Language Technology Development Index. Within v1, fields are only added, "
                   "never renamed or removed. Values change with each edition; methodology_version changes with the method.",
    "type": "object",
    "required": ["api_version", "edition", "methodology_version", "code", "name", "score", "technologies", "values"],
    "properties": {
        "api_version": {"type": "string"}, "edition": {"type": "string", "description": "YYYY-MM"},
        "methodology_version": _str, "schema": {"type": "string"},
        "code": {"type": "string", "description": "The Index's code: ISO 639-1 where there is one, otherwise ISO 639-3"},
        "name": {"type": "string"}, "autonym": _str, "iso_639_3": _str, "glottocode": _str,
        "alt_names": {"type": "array", "items": {"type": "string"}},
        "speakers": _num,
        "speakers_source": {"type": ["object", "null"], "description": "Where the speaker count comes from",
                            "properties": {"by": {"type": "string", "description": "LinguaMeta, Wikipedia or Correction"},
                                           "url": {"type": "string"}, "date": {"type": "string", "description": "The figure's date, as its source gives it"},
                                           "note": {"type": "string"}}},
        "extinct": {"type": "boolean"},
        "endangerment": {**_str, "description": "UNESCO scale, from LinguaMeta or Glottolog"},
        "family": {"type": ["object", "null"], "description": "Glottolog's classification: the groups above the language, family first",
                   "properties": {"isolate": {"type": "boolean"},
                                  "path": {"type": "array", "items": {"type": "object", "properties": {
                                      "glottocode": {"type": "string"}, "name": {"type": "string"}}}}}},
        "scripts": {"type": "array", "items": {"type": "string"}, "description": "ISO 15924, lower case, main script first"},
        "script_details": {"type": "array", "description": "Each script with its type (abugida, abjad...), what it needs from fonts "
                           "and text engines, and how it separates words, from SIL's Writing Systems Technical Resources",
                           "items": {"type": "object", "properties": {"script": {"type": "string"}, "type": _str,
                                     "behaviours": {"type": "array", "items": {"type": "string"}}, "word_spaces": _str}}},
        "autonyms": {"type": "array", "description": "Its name for itself in each script it has one in, main script first",
                     "items": {"type": "object", "properties": {"script": {"type": "string"}, "name": {"type": "string"}}}},
        "writing_samples": {"type": "array", "description": "Article 1 of the Universal Declaration of Human Rights, one per script",
                            "items": {"type": "object", "properties": {"text": {"type": "string"}, "tag": {"type": "string"},
                                      "script": {"type": "string"}, "romanisation": _str, "source": {"type": "string"}}}},
        "recording": {"type": "object", "description": "Article 1 read aloud, from Wikimedia Commons",
                      "properties": {"url": {"type": "string"}, "seconds": _num, "licence": {"type": "string"},
                                     "reader": _str, "page": {"type": "string"}}},
        "better_supported_relatives": {"type": "array", "items": {"type": "string"},
                                       "description": "Up to three better-scored languages written in the same main script, from its own Glottolog group or the one above it"},
        "varieties": {"type": "array", "description": "Its dialects and regional varieties, from GRN's Registry of Language Varieties and Glottolog, as one list",
                      "items": {"type": "object", "properties": {"name": {"type": "string"},
                                "country": {**_str, "description": "ISO 3166-1 alpha-2, lower case, where it's mainly spoken"},
                                "location": _str, "other_names": {"type": "array", "items": {"type": "string"}},
                                "rolv_code": _str, "language_tag": {**_str, "description": "BCP 47"}, "glottocode": _str}}},
        "countries": {"type": "array", "items": {"type": "object", "properties": {
            "code": {"type": "string", "description": "ISO 3166-1 alpha-2, lower case"}, "speakers": _num,
            "scripts": {"type": "array", "items": {"type": "string"}},
            "census_only": {"type": "boolean", "description": "Spoken there by immigrant or diaspora communities, from a census"}}}},
        "locales": {"type": "array", "items": {"type": "string"}, "description": "language-Script-REGION for each country and script in use, leaving out census-only countries"},
        "official_in": {"type": "object", "additionalProperties": {"enum": ["official", "official in practice", "official in a region"]},
                        "description": "Countries where it's official, from Unicode CLDR's territory data"},
        "literacy": {"type": "object", "description": "Adult literacy (%) in each country it's spoken in, and in the language itself where CLDR records it",
                     "additionalProperties": {"type": "object", "properties": {"adults": _num, "in_language": _num}}},
        "organisations": {"type": "array", "description": "Organisations behind its datasets, open models, benchmarks and regional services",
                          "items": {"type": "object", "properties": {"organisation": {"type": "string"}, "kind": {"type": "string"},
                                                                     "url": {"type": "string"}, "what": {"type": "array", "items": {"type": "string"}}}}},
        "engineering_flags": {"type": "array", "items": {"enum": ["rtl", "shaping", "nospace", "ime", "scripts", "lookalike"]}},
        "lookalike_letters": {"type": "array", "items": {"type": "array", "items": {"type": "string"}, "minItems": 2, "maxItems": 2},
                              "description": "[letter used, letter it stands in for]"},
        "score": {"type": "object", "properties": {
            "ltdi": {"type": "number"}, "rank": {"type": ["integer", "null"]}, "tied_with": {"type": "integer"},
            "rank_range_90": {"type": ["array", "null"], "items": {"type": "integer"}},
            "tier": {"type": "string"}, "dimensions": {"type": "object"},
            "through_written_standard": {"type": "object", "description": "No longer given: spoken varieties are scored on their own resources"}}},
        "technologies": {"type": "object", "additionalProperties": {"type": "object", "properties": {
            "level": {"enum": ["full", "part", "open", "none", None], "description": "full: offered widely; part: by some services; open: open tools only; none"},
            "gap": {"enum": ["none", "open"], "description": "Present where no commercial service offers it: none (nothing) or open (open tools only)"},
            "offered_by": {"type": "array", "items": {"type": "string"}}}}},
        "values": {"type": "object", "description": "Recorded values by indicator (indicators.json); offered-or-not values appear only when offered",
                   "additionalProperties": {"type": "object", "required": ["value", "source"], "properties": {
                       "value": {}, "source": {"type": "integer", "description": "id in sources.json"}, "note": {"type": "string"}}}},
        "opportunities": {"type": "array", "description": "What could be built or collected next, as on the site's Opportunities tab",
            "items": {"type": "object", "properties": {
                "key": {"type": "string", "description": "The kind of opportunity (the same key across languages)"},
                "id": {"type": "string"}, "page": {"type": "string", "description": "Its page on the site"},
                "type": {"type": "string"}, "technology": {"type": "string"}, "title": {"type": "string"}, "why": _str,
                "priority_now": _num, "priority_5y": _num,
                "size": {**_str, "description": "Effort from what's openly available: S, M, L or XL"},
                "steps": {"type": "array", "items": {"type": "object", "properties": {"step": {"type": "string"}, "detail": {"type": "string"}}}},
                "still_needed": _str,
                "starter_kit": {"type": "array", "description": "Open data and models to start from",
                    "items": {"type": "object", "properties": {
                        "indicator": {"type": "string"}, "name": {"type": "string"}, "what": _str,
                        "amount": {**_str, "description": "How much there is for this language"},
                        "licence": _str, "commercial_use": {**_str, "description": "yes, no or varies"}, "link": _str}}}}}},
        "links": {"type": "object", "properties": {"page": {"type": "string"}, "linguameta": _str}},
    },
}


def main() -> None:
    """Write site/api/v1 from data/scores.json (run python -m ltdi.score first)."""
    from .build_site import SITE, add_census
    from .engineering import all_flags
    from .families import paths
    from .glottolog import names
    scores = json.loads((DATA / "scores.json").read_text(encoding="utf-8"))
    add_census(scores)
    n = write_api(SITE, scores, all_flags(scores["languages"]), paths(scores["languages"]), names())
    print(f"wrote {n:,} language files to site/api/v1")


if __name__ == "__main__":
    main()
