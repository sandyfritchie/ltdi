"""Build the static site from data/scores.json.

Run:  python -m ltdi.build_site
Writes:
  site/index.html      the page, with the index embedded: every language's summary (scores,
                       coverage, gaps) plus the top opportunities, enough for the ranking, charts
                       and opportunity list
  site/data/lang/*.json  each language's detail (facts with sources, opportunities, reach by
                       country), in SHARDS files of neighbouring codes, loaded when a page opens
  site/artifact.html   the same page as an artifact body

When the per-language files are small in total (EMBED_LIMIT), they are also embedded in the page,
so it works opened straight from disk. Otherwise serve the site folder over HTTP
(python -m http.server -d site) or from GitHub Pages.
"""

from __future__ import annotations

import csv
import hashlib
import json
import math
import re
from pathlib import Path
import shutil
from collections import Counter, defaultdict
from html import escape as html_escape

from . import CONFIG, DATA, ROOT, read_csv

SITE = ROOT / "site"
EMBED_LIMIT = 3_000_000  # bytes of per-language data to embed in the page
HOME_SERVED = ("mt", "speech_input", "llm")  # what Home's opening counts as "some language technology": a commercial service for any
SHARD_SIZE = 50  # languages per detail file (opening a language loads its file: about 20 KB gzipped)


SUMMARY = ("code", "name", "autonym", "iso_639_3", "speakers", "region", "ltdi", "rank", "tied", "tier", "gaps", "endangerment")
PROFILE = ("glottocode", "script_names", "note", "source", "speakers_note", "fact_sources", "endangerment_source")  # shown only on the language's own page


# Macrolanguages whose pages list their member languages (Malagasy's are its regional forms: Bara, Tsimihety…) (each with a page of its own), and whose members'
# pages name them. Not Kurmanji Kurdish or Twi, scored as one member: their ISO macrolanguage's other
# members (Central Kurdish, Fante) aren't varieties of them.
MEMBER_ROWS = {"ar", "qu", "za", "ff", "cr", "oj", "sc", "mg"}
# Languages whose name-only varieties aren't listed: Arabic's (Classical and Siculo-Arabic, both historical)
# would sit oddly beside its member languages
NO_VARIETIES = {"ar"}

def compact_source(l: dict) -> dict | None:
    """Where the speaker count comes from, for the language page; LinguaMeta's address and wording are the page's
    to fill in (most languages have them), so its entry carries only the sources it names"""
    s = l.get("speakers_source")
    if not s or not l.get("speakers"):
        return None
    if s["by"] == "LinguaMeta":
        return {"by": "LinguaMeta", "from": s["note"].removeprefix("The sum of its figures by country, from ").removesuffix("; no dates given")}
    return {k: v for k, v in s.items() if v}
# Left out of a language's country list: places with no permanent population, and CLDR's
# pseudo-regions (LinguaMeta lists them without speaker counts)
# Region filter: one letter per UN M49 region (config/m49_regions.csv, in its order), as the page reads them
from . import regions as M49  # noqa: E402
REGION_CODE = {r["name"]: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"[i] for i, r in enumerate(M49.table())}
from .backbone import NOT_PLACES  # noqa: E402  (kept here for the modules that import it from build_site)
# Hugging Face repositories that need their own loading script, which the datasets library no longer runs
NO_LOAD = {"sil-ai/bloom-speech"}
QUALITY_LABELLED = ("mt", "speech_input", "ocr", "llm")  # the technologies with quality labels (quality.labels), in "ql"'s order
PARTS = {"ic", "ea", "dg", "cq"}  # CLDR codes for parts of other countries: in CLDR's official lists only


def first_language_counts(counts: dict[str, dict[str, float]], l1: dict[str, float], pop: dict[str, float]) -> dict[str, dict[str, int]]:
    """{language: {country: people whose first language it is}} for the languages Wikipedia gives a first-language
    total for (l1), whose speakers by country (counts) take in people who speak it as a second language. The total is
    shared among the countries by how many speak it there and, squared, by what share of the people there do, and
    by how many of them the languages without second-language counts leave: so most of English's goes to the
    United States and the United Kingdom, not to India or Nigeria. Never more in a country than its speakers there.
    An estimate, for the totals of people (site/src/js/opportunities.js, peopleIn)."""
    left = {c: float(p) for c, p in pop.items()}
    for code, cs in counts.items():
        if code not in l1:
            for c, n in cs.items():
                if c in left:
                    left[c] -= n
    out = {}
    for code, total in l1.items():
        cs = {c: n for c, n in counts.get(code, {}).items() if n}
        if not cs:
            continue
        weight = {c: max(min(n, left.get(c, n)), 0.05 * n) * min(1.0, n / pop[c] if pop.get(c) else 0.1) ** 2 for c, n in cs.items()}
        got, open_, rest = {}, set(cs), min(total, sum(cs.values()))
        while open_ and rest > 1:  # where a country's share is more than its speakers, the rest goes to the others
            w = sum(weight[c] for c in sorted(open_))  # sorted, so every build adds in the same order
            full = {c for c in open_ if rest * weight[c] / w >= cs[c]}
            if not full:
                got |= {c: rest * weight[c] / w for c in open_}
                break
            got |= {c: cs[c] for c in full}
            rest -= sum(cs[c] for c in sorted(full))
            open_ -= full
        out[code] = {c: round(got[c]) for c in cs if round(got.get(c, 0))}
    return out


def search_names(l: dict) -> list[str]:
    """Names the search box finds a language by besides its own, its autonyms and its recorded other names: those
    providers' lists use (config/language_names.csv, leaving out ones with a bracket, comma or slash) and names in
    other scripts or spellings (config/search_names.csv)."""
    if not _SEARCH_NAMES:
        for path in (CONFIG / "search_names.csv", CONFIG / "language_names.csv"):
            for r in read_csv(path, comments=True):
                if not re.search(r"[(,/|]", r["name"]):
                    _SEARCH_NAMES[r["ltdi"]].append(r["name"])
    known = {n.lower() for n in [l["name"], *(l.get("autonym") or "").split(" · "), *(l.get("alt_names") or [])]}
    return [n for n in dict.fromkeys(_SEARCH_NAMES.get(l["code"], ())) if n.lower() not in known]


_SEARCH_NAMES: dict[str, list[str]] = defaultdict(list)


def add_census(scores: dict) -> None:
    """Census counts (data/census_languages.csv, ltdi.collectors.census_languages) for languages
    LinguaMeta doesn't list in a country, or lists there without a count: Tagalog, Chinese or
    Vietnamese in the United States, say. For the site's country breakdowns only (filters, speakers
    in a country, each country's opportunities), so LinguaMeta's figures, world totals and scores stay
    as they are. Each language records the censuses it took figures from ("census": [[country,
    source, url], ...]), for its page."""
    path = DATA / "census_languages.csv"
    if not path.exists():
        return
    # and counts from censuses outside the collector's sources (Kosovo's, Taiwan's...), added by hand
    extra = CONFIG / "census_extra.csv"
    rows = read_csv(path)
    if extra.exists():
        rows += read_csv(extra)
    from .demand import official
    by = {l["code"]: l for l in scores["languages"]}
    names = {c["code"]: c["name"] for l in scores["languages"] for c in l["countries"]}
    off, touched = official(), set()
    for r in rows:
        l = by.get(r["language"])
        if not l or l.get("extinct") or r["country"] in NOT_PLACES:
            continue
        n = int(r["speakers"])
        if l.get("speakers"):
            n = min(n, l["speakers"])  # never more in one country than LinguaMeta's world total
        c = next((c for c in l["countries"] if c["code"] == r["country"]), None)
        if c and c.get("speakers"):
            continue
        if not c:  # a country LinguaMeta doesn't list it in: spoken there by immigrant or diaspora communities,
            # unless it's official there (CLDR), as Portuguese in Mozambique or Hungarian in Serbia
            c = {"code": r["country"], "name": names.get(r["country"]) or _country_name(r["country"]),
                 **({} if r["country"] in off.get(l["code"], {}) else {"census_only": True})}
            l["countries"].append(c)
        c["speakers"] = n
        l.setdefault("census", []).append([c["name"], r["source"], r["url"], n])
        touched.add(l["code"])
    for code in touched:  # most speakers first, as LinguaMeta's lists are
        by[code]["countries"].sort(key=lambda c: -(c.get("speakers") or 0))
        by[code]["census"] = [c[:3] for c in sorted(by[code]["census"], key=lambda c: -c[3])]


def udhr_samples() -> dict[str, list[list[str]]]:
    """{language: [[text, BCP 47 tag, direction, the text's name, its file, script, the script's name, a Latin
    transliteration or ""], ...]}: Article 1
    of the Universal Declaration of Human Rights (data/udhr_article1.csv, ltdi.collectors.udhr), shown on its page;
    one for each of its scripts there's a text in, in the order of its scripts."""
    from .backbone import script_names
    path = DATA / "udhr_article1.csv"
    if not path.exists():
        return {}
    names = {k.lower(): v for k, v in script_names().items()}
    out: dict[str, list[list[str]]] = {}
    for r in read_csv(path):
        out.setdefault(r["language"], []).append([r["text"], r["bcp47"], r["dir"], r["name"], r["f"], r["script"],
                                                  names.get(r["script"].lower(), r["script"]), r.get("latin") or ""])
    # Texts from elsewhere for languages with a recording of Article 1 that UDHR in XML has no text for
    extra = CONFIG / "udhr_texts.csv"
    for r in read_csv(extra) if extra.exists() else []:
        if r["language"] not in out:
            out[r["language"]] = [[r["text"], r["bcp47"], r["dir"], r["name"], r["url"], r["script"],
                                   names.get(r["script"].lower(), r["script"]), r["latin"], r["source"]]]
    # Non-UDHR writing samples (Tatoeba / Wikipedia) for languages with neither UDHR text nor UDHR audio
    # (never pair a non-UDHR writing sample with a UDHR Article 1 recording)
    has_udhr_audio = set(udhr_audio())
    non_udhr = DATA / "writing_samples.csv"
    for r in read_csv(non_udhr) if non_udhr.exists() else []:
        if r["language"] not in out and r["language"] not in has_udhr_audio and r.get("text"):
            out[r["language"]] = [[r["text"], r["bcp47"], r["dir"], r["credit"], r["url"], r["script"],
                                   names.get(r["script"].lower(), r["script"]), "", r["source"], r["english"]]]
    return out


def udhr_audio() -> dict[str, dict]:
    """{language: {"mp3", "artist", "page", "licence", "seconds", "peaks"}}: Article 1 of the Universal Declaration
    of Human Rights read aloud on Wikimedia Commons (data/udhr_audio.csv, ltdi.collectors.udhr_audio), capped at 25s."""
    path = DATA / "udhr_audio.csv"
    if not path.exists():
        return {}
    out: dict[str, dict] = {}
    for r in read_csv(path):
        secs = float(r["seconds"] or 0)
        if r["mp3"] and 0 < secs <= 25:
            out[r["language"]] = {"mp3": r["mp3"], "artist": r["artist"], "page": r["page"], "licence": r["licence"],
                                  "seconds": secs, "peaks": r.get("peaks") or ""}
    return out


def _has(f: dict | None) -> bool:
    """Whether a fact says the language has it."""
    v = (f or {}).get("value")
    if v is None or isinstance(v, str):
        return bool(v)
    return v < 100 if f.get("unit") == "% WER" else v > 0


def coverage(scores: dict) -> dict:
    """How many of the ranked languages each source covers, for the About page: a value missing from
    a language's page usually means its source doesn't cover the language.

    {"n": ranked languages, "meta": [[label, count], ...], "data": [[label, count], ...],
     "tech": [[technology label, any service, [[service, provider, role, count, entries], ...]], ...],
     "quality": {technology: [listed, measured]}}"""
    ranked = [l for l in scores["languages"] if not l.get("extinct")]
    facts = {l["code"]: scores["facts"].get(l["code"], {}) for l in ranked}
    count = Counter(ind for fs in facts.values() for ind, f in fs.items() if _has(f))
    dims = scores["config"]["dimensions"]
    svc = {x["id"]: x for x in scores["services"]}
    return {"n": len(ranked), "meta": _profile_coverage(ranked, count), "assumed_areas": len(_read("areas.json", {}).get("assumed", [])),
            "data": [[i["label"], count[k]] for k, i in dims["data"]["indicators"].items()],
            "tech": _service_coverage(ranked, facts, count, dims["tech"]["technologies"], svc),
            "quality": _quality_coverage(facts, dims["tech"]["technologies"], svc)}


def _service_ids(t: dict) -> list[str]:
    return [*t.get("consumer", []), *t.get("open", []), *(t.get("regional") or [])]


def _service_coverage(ranked: list[dict], facts: dict, count: Counter, techs: dict, svc: dict) -> list:
    """Each technology's services. entries: how many entries the service's own list has, where known
    (data/list_entries.json), since a list often has several for one language (English (India), English (UK)),
    so it's 0 where unknown."""
    entries = _read("list_entries.json", {})
    tech = []
    for key, t in techs.items():
        if "indicator" in t:  # locale data: CLDR's coverage, and SIL's locales where CLDR has none
            also = (t.get("also") or {}).get("indicator")
            rows = [["Unicode CLDR", "", "quality", count[t["indicator"]], 0]]
            if also:
                rows.append(["SIL Locale Data Repository (SLDR)", "SIL", "quality", count[also], 0])
            tech.append([t["label"], sum(1 for fs in facts.values() if _has(fs.get(t["indicator"])) or _has(fs.get(also))), rows])
            continue
        regional = t.get("regional") or []
        rows = [[svc[i]["name"], svc[i]["provider"], "regional" if i in regional else svc[i]["role"], count[i], entries.get(i, 0)]
                for i in _service_ids(t) if i in svc]
        rows += [[svc[i]["name"] if i in svc else i, svc.get(i, {}).get("provider", ""), "quality", count[i], 0]
                 for i in (t.get("measured") or {})]
        # any service: as the Charts count it, from each language's level
        anyc = sum(1 for l in ranked if l["levels"].get(key, "none") != "none")
        tech.append([t["label"], anyc, sorted(rows, key=lambda r: -r[3])])
    return tech


def _profile_coverage(ranked: list[dict], count: Counter) -> list:
    codes = {l["code"] for l in ranked}
    having = lambda k: sum(1 for l in ranked if l.get(k))
    within = lambda have: len(codes & set(have))
    census = read_csv(DATA / "census_languages.csv") if (DATA / "census_languages.csv").exists() else []
    return [
        ["Speaker count (LinguaMeta, fallback Wikipedia)", having("speakers")],
        ["Script (LinguaMeta, fallback QQ)", having("script_names")],
        ["Autonym (LinguaMeta, CLDR, SLDR, Wikidata, Wikipedia)", having("autonym")],
        ["Unicode script encoding (not scored)", count["script_encoded"]],
        ["Endangerment level (LinguaMeta, fallback Glottolog)", having("endangerment")],
        ["Map location (LinguaMeta, fallback Glottolog)", within(p[0] for p in _read("world_languages.json", []))],
        ["Area on the map (Glottography)", within(_read("areas.json", {"paths": {}})["paths"])],
        ["Linguistic documentation (Glottolog, Lexibank, WALS, Grambank, PHOIBLE, UniMorph, Wiktionary; not scored)",
         within(_read("documentation.json", {}))],
        ["Census diaspora speakers (UNSD, US, UK, Brazil, Australia, Canada)", within(r["language"] for r in census)],
        ["Writing sample (UDHR in XML, Wikisource, Tatoeba, Wikipedia)", within(udhr_samples())],
        ["UDHR Article 1 recording (Wikimedia Commons)", within(udhr_audio())],
    ]


def _quality_coverage(facts: dict, techs: dict, svc: dict) -> dict[str, list[int]]:
    """How many languages have a technology listed, against how many have an independent measure of its quality
    (any age; a published result from someone other than the provider, LTDI's own evaluations included), for the
    About page's caveats."""
    from .quality import evaluations
    evaluated: dict[str, set] = defaultdict(set)
    for r in evaluations():
        evaluated[r["technology"]].add(r["language"])
    out = {}
    for key, t in techs.items():
        if "indicator" in t:
            continue
        ids = _service_ids(t)
        measures = [svc[i]["quality"] for i in ids if i in svc and svc[i].get("quality") and svc[i].get("quality_by") == "independent"]
        measures += [i for i in (t.get("measured") or {}) if svc.get(i, {}).get("quality_by") == "independent"]
        out[key] = [sum(1 for fs in facts.values() if any(_has(fs.get(i)) for i in ids)),
                    sum(1 for c, fs in facts.items() if c in evaluated[key] or any((fs.get(i) or {}).get("value") is not None for i in measures))]
    return out


def _country_name(code: str) -> str:
    if code == "xk":  # not in ISO 3166, so not in pycountry
        return "Kosovo"
    try:
        import pycountry
    except ImportError:
        return code.upper()
    c = pycountry.countries.get(alpha_2=code.upper())
    return getattr(c, "common_name", None) or (c.name if c else code.upper())


def opp_item(o: dict) -> dict:
    """An opportunity as the Opportunities page lists it, with b (gap x need x weight), u (users: all
    speakers, now, in five years) and m (momentum): the page works out its priorities from them, and
    ranks it by reach in chosen countries the same way."""
    return {k: o[k] for k in ("key", "short", "fact", "size")} | {
        "b": round(o["gap"] * o["need"] * o["weight"], 4),
        "u": [o["users"]["speakers"], o["users"]["now"], o["users"]["5y"]], "m": o["momentum"]}


def usual_opportunity_fields(details: dict) -> dict:
    """Each opportunity's fields as most languages have them, sent once per rule: {key: {field: value}}.
    Each language's opportunity then keeps only what differs (core.js: need puts the rest back). A field
    is taken out only where every language's opportunity of that rule has it, so a missing field stays
    missing; "checked" the same as "evidence" (most often) is written "=" first."""
    by: dict[str, list[dict]] = defaultdict(list)
    for d in details.values():
        for o in d["opportunities"]:
            if o.get("checked") is not None and o.get("checked") == o.get("evidence"):
                o["checked"] = "="
            by[o["key"]].append(o)
    usual: dict[str, dict] = {}
    for key, opps in by.items():
        for f in sorted(set().union(*opps) - {"key"}):  # sorted: the same file on every run
            if not all(f in o for o in opps):
                continue
            text, n = Counter(_dump(o[f]) for o in opps).most_common(1)[0]
            if n < 2:
                continue
            usual.setdefault(key, {})[f] = json.loads(text)
            for o in opps:
                if _dump(o[f]) == text:
                    del o[f]
    return usual


def table_opps(top: list[dict]) -> dict:
    """The opportunities list as a table: each repeated text (rule, short title, fact, size) once in its
    own list and named by its place there, and a row per opportunity, [key, short, fact, size, b, u now...,
    m, lang] (core.js: topOpps reads it back), a third the size of an object per opportunity."""
    cols = {"keys": "key", "shorts": "short", "facts": "fact", "sizes": "size"}
    lists: dict[str, dict] = {c: {} for c in cols}
    rows = [[lists[c].setdefault(o[f], len(lists[c])) for c, f in cols.items()] + [o["b"], *o["u"], o["m"], o["lang"]]
            for o in top]
    return {**{c: list(v) for c, v in lists.items()}, "rows": rows}


def country_opportunities(scores: dict) -> dict:
    """{"by_country": {country: [[language, speakers there], ...]}}: with countries chosen, the page
    ranks every opportunity of the languages spoken there by reach there, its potential users scaled to
    the language's speakers in those countries (LinguaMeta's per-country figures)."""
    by_country: dict[str, list] = {}
    for l in scores["languages"]:
        sp = l.get("speakers") or 0
        if not sp or l.get("extinct") or not l["opportunities"]:
            continue
        cs = [(c["code"], c.get("speakers")) for c in l["countries"] if c["code"] not in NOT_PLACES]
        if len(cs) == 1 and not cs[0][1]:
            cs = [(cs[0][0], sp)]  # one country, no breakdown: all its speakers are there
        for c, n in cs:
            if n:
                by_country.setdefault(c, []).append([l["code"], n])
    return {"by_country": dict(sorted(by_country.items()))}


def country_online() -> dict[str, float]:
    """{country: latest share of people using the internet} (data/countries.csv, World Bank), so the
    page can count speakers online in the countries a filter chooses, as the connectivity collector
    does for each language."""
    path = DATA / "countries.csv"
    if not path.exists():
        return {}
    latest: dict[str, tuple[int, float]] = {}
    for r in read_csv(path):
        if r["indicator"] == "internet" and r["value"]:
            y = int(r["year"] or 0)
            if r["country"] not in latest or y > latest[r["country"]][0]:
                latest[r["country"]] = (y, round(float(r["value"]) / 100, 3))
    return {c: v for c, (_, v) in latest.items()}


def country_pop() -> dict[str, int]:
    """{country: latest population} (data/countries.csv, World Bank), so the home page counts people
    rather than speakers: no more in a country than live there."""
    path = DATA / "countries.csv"
    latest: dict[str, tuple[int, int]] = {}
    if path.exists():
        for r in read_csv(path):
            if r["indicator"] == "population" and r["value"]:
                y = int(r["year"] or 0)
                if r["country"] not in latest or y > latest[r["country"]][0]:
                    latest[r["country"]] = (y, int(float(r["value"])))
    return {c: v for c, (_, v) in latest.items()}


def country_online_5y() -> tuple[dict[str, float], dict[str, float]]:
    """({country: share using the internet five years on, as projected by the connectivity collector},
    {country: population growth over those five years}), so Plan counts the people a language would
    reach in five years in the countries a filter chooses, as the collector does for each language."""
    path = DATA / "countries.csv"
    online, growth = {}, {}
    if path.exists():
        for r in read_csv(path):
            if r["indicator"] == "internet_5y" and r["value"]:
                online[r["country"]] = round(float(r["value"]) / 100, 3)
            elif r["indicator"] == "pop_growth" and r["value"]:
                growth[r["country"]] = round((1 + float(r["value"]) / 100) ** 5, 3)
    return online, growth


def quality_info() -> dict:
    """For the About page: the bands (config/quality_bands.csv, as [technology, measure, higher is better, good, low,
    languages]) and LTDI's evaluations: when they ran (first and last day), how many services and results."""
    from .quality import evaluations
    bands = [[r["technology"], r["measure"], r["higher_is_better"] == "yes", float(r["good"]), float(r["low"]), r["languages"]] for r in read_csv(CONFIG / "quality_bands.csv")]
    ev = evaluations()
    dates = sorted(r["run_date"] for r in ev if r["run_date"])
    return {"bands": bands, "runs": [dates[0], dates[-1]] if dates else [], "services": len({r["service"] for r in ev}),
            "results": len(ev), "languages": len({r["language"] for r in ev})}


def quality_table() -> dict:
    """Every quality result (quality.all_results), compactly, for the Quality tab: one row per language, service and
    test set, with its band (g, f or l; "" for a measure without bands). Language models' rows carry the model's
    maker last, and a year for a date. The results files and models are listed once, in "urls" and "models", and
    named by their place there."""
    from .quality import all_results
    urls: list[str] = []
    models: list[str] = []
    rows = []
    for r in all_results():
        for x, xs in ((r["source_url"], urls), (r["model"], models)):
            if x not in xs:
                xs.append(x)
        llm = r["technology"] == "llm"
        rows.append([r["language"], r["technology"], "" if llm else r["service"], models.index(r["model"]), r["test_set"], r["measure"],
                     r["value"], r["margin_95"], r["measure_2"], r["value_2"], r["margin_95_2"], r["items"], r["item_unit"], r["run_date"],
                     urls.index(r["source_url"]), r["quality"][:1].lower(), r["provider"] if llm else ""])
    return {"urls": urls, "models": models, "rows": rows}


def _dump(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


class _Site:
    """What the index and the languages' files both draw on, read once. eng: engineering flags
    (ltdi.engineering), families: Glottolog groups above each language (ltdi.families), both computed in
    main and shared with the API."""

    def __init__(self, scores: dict, eng: dict, families: tuple[dict, set]):
        from .demand import official
        from .export import relatives
        from .records import read_parts
        from .varieties import read as read_varieties
        self.scores, self.eng = scores, eng
        self.families, self.isolates = families
        self.service_no = {sv["id"]: i for i, sv in enumerate(scores["services"])}
        self.techs = list(scores["config"]["dimensions"]["tech"]["technologies"])
        self.official = official()  # CLDR: official status by country (ltdi.demand)
        self.node_id: dict[str, int] = {}
        for p in self.families.values():
            for g in p:
                self.node_id.setdefault(g, len(self.node_id))
        # each country's M49 regions, most specific first (LinguaMeta's country table: ltdi/regions.py)
        self.country_region = {c: M49.country_regions(c) for c in M49.country_leaf()}
        self.rank_range = {}
        if (DATA / "sensitivity.csv").exists():
            self.rank_range = {r["code"]: [int(r["rank_p5"]), int(r["rank_p95"])] for r in read_csv(DATA / "sensitivity.csv")}
        self.licensed, self.hf = _licensed_speech(), _load_configs()
        # close better-scored relatives writing the same script (export.relatives), for builders
        self.kin = relatives(scores["languages"])
        self.varieties = {c: v for c, v in read_varieties().items() if c not in NO_VARIETIES}
        # a macrolanguage's member languages with pages of their own, linked from its page, and it from theirs
        by_code = {l["code"]: l for l in scores["languages"]}
        self.members = {c: [m for m in (by_code[c].get("members") or []) if m in by_code] for c in MEMBER_ROWS if c in by_code}
        self.macro_of = {m: c for c, ms in self.members.items() for m in ms}
        # what each measure is made of (data/records/parts/), for the data tiles: [part, value, page, note], largest first
        self.parts = {c: {i: [[r["part"], float(r["value"]) if r["value"] else None, r["url"], r["note"]] for r in rs]
                          for i, rs in by.items()} for c, by in read_parts().items()}
        # a fact's source is sent as its place in one list, and its unit once for each indicator
        self.sources: dict[tuple, int] = {}
        self.units: dict[str, str] = {}

    def encode(self, code: str, inds: dict) -> dict:
        """A language's facts as [value, source's number, note if any]."""
        out = {}
        for ind, f in inds.items():
            url = re.sub(rf"(?<=[=:&/#]){re.escape(code)}(?=$|[/&#?.])", "{lang}", f["url"])
            key = (f["source"], url, f["retrieved"], f["method"])
            out[ind] = [f["value"], self.sources.setdefault(key, len(self.sources))] + ([f["note"]] if f["note"] else [])
            self.units[ind] = f["unit"]
        return out


def _licensed_speech() -> dict[str, list]:
    """Speech datasets shared under a data licence or for a fee, not counted as open (collectors/mdc.py), and
    corpora from other distributors (config/licensed_speech.csv; ltdi/licensed.py)."""
    from .licensed import FIELDS, rows
    out: dict[str, list] = defaultdict(list)
    for r in rows():
        out[r["language"]].append([r[k] for k in FIELDS])
    return out


def _load_configs() -> dict[str, list]:
    """For builders: Hugging Face load_dataset() configs by indicator (data/dataset_access.csv)."""
    out: dict[str, list] = defaultdict(list)
    for r in read_csv(DATA / "dataset_access.csv"):
        repo = r["repository"].removeprefix("huggingface:")
        if repo != r["repository"] and repo not in NO_LOAD:
            for cfg in r["subset"].split() or [""]:
                out[r["language"]].append([r["indicator"], repo, cfg])
    return out


def _hoist(scores: dict) -> tuple[dict, dict[str, set]]:
    """The opportunity rules, with the fields that are the same in every opportunity from a rule moved to it;
    and which fields those are, for each rule."""
    rules = {k: dict(v) for k, v in scores["rules"].items()}
    by_rule: dict[str, list[dict]] = {}
    for l in scores["languages"]:
        for o in l["opportunities"]:
            by_rule.setdefault(o["key"], []).append(o)
    hoisted = {}
    for key, opps in by_rule.items():
        same = {f: v for f, v in opps[0].items()
                if f not in ("key", "id", "kit") and all(o.get(f) == v for o in opps)}
        rules.setdefault(key, {}).update(same)
        hoisted[key] = set(same)
    return rules, hoisted


def _language_detail(l: dict, ctx: _Site, hoisted: dict[str, set]) -> dict:
    """A language's own file: everything its page shows beyond the index."""
    facts = ctx.encode(l["code"], ctx.scores["facts"].get(l["code"], {}))
    opps = [{k: v for k, v in o.items() if k not in ("teams", "missing", "starter", "id", *hoisted[o["key"]])}
            | {"kit": [[k["indicator"], k["size"]] for k in o["kit"]]} for o in l["opportunities"]]
    return {"dimensions": l["dimensions"], "facts": facts, "opportunities": opps,
                          **({"licensed": ctx.licensed[l["code"]]} if l["code"] in ctx.licensed else {}),
                          **({"hf": ctx.hf[l["code"]]} if l["code"] in ctx.hf else {}),
                          **({"kin": ctx.kin[l["code"]]} if l["code"] in ctx.kin else {}),
                          **({"pt": ctx.parts[l["code"]]} if l["code"] in ctx.parts else {}),
                          # how good each service is, where measured (quality.shown)
                          **({"qm": l["measured"]} if l["measured"] else {}),
                          **({"mem": ctx.members[l["code"]]} if ctx.members.get(l["code"]) else {}),
                          **({"mac": ctx.macro_of[l["code"]]} if l["code"] in ctx.macro_of else {}),
                          # once each: a name can come from two of the languages scored as one (Asante, in Twi and Akan)
                          **({"vn": ";".join(dict.fromkeys(r["name"] for r in ctx.varieties[l["code"]]))} if l["code"] in ctx.varieties else {}),
                          "reach_by_country": l["reach_by_country"],
                          # where it's mainly spoken: not the countries only a census adds (immigrant and
                          # diaspora communities, and Esperanto's speakers in the US)
                          "countries": [c["name"] for c in l["countries"] if c["code"] not in NOT_PLACES
                                        and not c.get("census_only")],
                          **{k: l.get(k) for k in PROFILE}, "speakers_source": compact_source(l)}


def _index_row(l: dict, ctx: _Site) -> dict:
    """A language's row in the index: what the pages that show many languages need, and search."""
    return {k: l.get(k) for k in SUMMARY} | ({"autonym": " · ".join(n for _, n in l["autonyms"])} if l.get("autonyms") else {}) | {
        "scores": {k: d["score"] for k, d in l["dimensions"].items()},
        # unfloored dimension scores, shown where the floor lifts a dimension (and used for the rank)
        "raw": {k: d["raw"] for k, d in l["dimensions"].items() if d["raw"] < d["score"]} or None,
        # where the rank falls in 90% of re-scorings with other reasonable choices (ltdi.sensitivity)
        **({"rr": ctx.rank_range[l["code"]]} if l["code"] in ctx.rank_range else {}),
        "levels": "".join(l["levels"][t][0] for t in ctx.techs),  # f(ull) p(art) o(pen) n(one), in config order
        # why each technology is underrepresented: a(vailability), d(ata), q(uality), or w(ell served)
        "under": "".join((l.get("under") or {}).get(t, "a" if l["levels"][t] != "full" else "w") for t in ctx.techs),
        # its quality label for each technology that has them: g(ood), f(air), l(ow), n(ot measured), - (not offered)
        **({"ql": "".join({"na": "x"}.get(q, q[0]) for q in (l["quality"].get(t, "-") for t in QUALITY_LABELLED))} if l["quality"] else {}),
        **({"tested": l["tested"]} if l["tested"] else {}),  # not listed, but shown to work (score.coverage)
        "offers": [ctx.service_no[i] for i in l["offers"]],
        "opportunity_count": len(l["opportunities"]),
        "alt": "|".join(l.get("alt_names") or []),  # other names, for search
        **({"sn": "|".join(sn)} if (sn := search_names(l)) else {}),  # and names only the search knows
        # how many varieties it has (ltdi.varieties: ROLV and Glottolog), for Plan and the shortlist; their
        # names are in its own file, for its page, and in data/varnames.json, for search
        **({"nv": len({r["name"] for r in ctx.varieties[l["code"]]})} if l["code"] in ctx.varieties else {}),
        # its countries, with LinguaMeta's speakers in each where known ("us:319000000 gb:64000000 jm"),
        # for the country and region filters and the speakers counted in them
        "cc": " ".join(c["code"] + (f":{c['speakers']}" if c.get("speakers") else "")
                       for c in l["countries"] if c["code"] not in NOT_PLACES),
        # of those, the ones only a census adds (immigrant and diaspora communities), which the planner's
        # country codes leave out
        **({"im": im} if (im := " ".join(c["code"] for c in l["countries"] if c.get("census_only"))) else {}),
        # its scripts (ISO 15924), main one first, and the countries that use others ("tw=Hant rs=Cyrl,Latn"),
        # for locale codes in the planner
        **({"sc": " ".join(x.title() for x in l["scripts"])} if l.get("scripts") else {}),
        **({"csc": cs} if (cs := " ".join(f"{c['code']}={','.join(x.title() for x in c['scripts'])}" for c in l["countries"]
                                          if c.get("scripts") and c["scripts"] != l["scripts"][:1] and c["code"] not in NOT_PLACES)) else {}),
        # engineering flags, one letter each (FLAG_LETTER)
        **({"fx": "".join(FLAG_LETTER[f] for f in ctx.eng[l["code"]]["flags"])} if l["code"] in ctx.eng else {}),
        # countries where it's official (CLDR): "ng", or "in:r" (regionally), "us:d" (in practice)
        # (not CLDR's codes for parts of other countries, the Canary Islands, Ceuta & Melilla, Diego Garcia
        # and Sark, nor uninhabited places)
        **({"of": " ".join(c + ("" if st == "o" else ":" + st) for c, st in sorted(ctx.official[l["code"]].items())
                           if c not in NOT_PLACES | PARTS)}
           if l["code"] in ctx.official else {}),
        # its family and the groups below it, as indexes into "gnodes" (base 36); "giso" for isolates
        **({"gp": " ".join(_b36(ctx.node_id[g]) for g in ctx.families[l["code"]])} if l["code"] in ctx.families else {}),
        **({"giso": 1} if l["code"] in ctx.isolates else {}),
        # its home sub-region: its main country's most specific M49 region (Charts' "From the region")
        **({"hr": REGION_CODE[h[0]]} if (h := next((ctx.country_region[c["code"]] for c in l["countries"] if ctx.country_region.get(c["code"])), None)) else {}),
        # every region it's spoken in (its home region and every region its countries are in), for the region filter
        "rg": "".join(sorted({REGION_CODE[r] for r in [M49.top(l.get("region")), *(r for c in l["countries"] for r in ctx.country_region.get(c["code"], []))]
                              if r in REGION_CODE})),
        **({"extinct": 1} if l.get("extinct") else {}),
        "online": round(l["speakers"] * reach["value"]) if l.get("speakers") and (
            reach := ctx.scores["facts"].get(l["code"], {}).get("reach_voice_share")) else None,
        **planner_fields(l, ctx.scores["facts"].get(l["code"], {}), ctx.scores["resources"]),
    }


def _share_facts(details: dict[str, dict]) -> dict[str, str]:
    """A fact most languages share (usually "not offered") is sent once; each language keeps only its own
    facts, and lists the shared ones it lacks. Returns the shared facts, as JSON."""
    count: dict[str, Counter] = {}
    for d in details.values():
        for ind, f in d["facts"].items():
            count.setdefault(ind, Counter())[_dump(f)] += 1
    defaults = {}
    for ind, c in count.items():
        f, n = c.most_common(1)[0]
        if n > len(details) / 2:
            defaults[ind] = f
    for d in details.values():
        lacks = [ind for ind in defaults if ind not in d["facts"]]
        d["facts"] = {ind: f for ind, f in d["facts"].items() if _dump(f) != defaults.get(ind)}
        if lacks:
            d["lacks"] = lacks
    return defaults


def _compact_history(hist: dict | None) -> dict | None:
    """One string per language and series: 1, 0, or . (no data) for each period. Most languages share one
    string per series (never offered): that one once, in "base", and only the languages that differ from it."""
    if not hist:
        return hist
    values = {s: {c: "".join(".01"[v[p] + 1] if p in v else "." for p in hist["periods"])
                  for c, v in by.items()} for s, by in hist["values"].items()}
    base = {s: Counter(by.values()).most_common(1)[0][0] for s, by in values.items() if by}
    return {**hist, "base": base, "values": {s: {c: v for c, v in by.items() if v != base.get(s)}
                                             for s, by in values.items()}}


def _places(ctx: _Site) -> dict:
    """The index's tables about countries and regions."""
    from .demand import country_literacy
    # each country's most widely spoken language (not counting census-only immigrant languages), for literacy
    most = {}
    for l in ctx.scores["languages"]:
        for c in l["countries"]:
            if c.get("speakers") and not c.get("census_only") and c["speakers"] > most.get(c["code"], (0, ""))[0]:
                most[c["code"]] = (c["speakers"], l["code"])
    online_5y, growth_5y = country_online_5y()
    return {"country_regions": {c: REGION_CODE[rs[0]] for c, rs in ctx.country_region.items() if rs and rs[0] in REGION_CODE},
            # the regions in order: [letter, name, parent's letter, M49's own name, other names for search]
            "regions": [[REGION_CODE[r["name"]], r["name"], REGION_CODE[M49.by_code()[r["parent"]]["name"]] if r["parent"] else "",
                         r["m49_name"], r["aliases"]] for r in M49.table()],
            "country_online": country_online(), "country_pop": country_pop(),
            "country_online_5y": online_5y, "country_growth_5y": growth_5y,
            "country_literacy": country_literacy(), "country_top": {c: code for c, (_, code) in most.items()}}


def _writing(ctx: _Site) -> dict:
    """The index's tables about families, scripts and engineering flags."""
    from .engineering import FLAGS, script_flags
    # each script's name, for the script filter ("Latn": "Latin")
    names = dict(sorted({sc.title(): n for l in ctx.scores["languages"]
                         for sc, n in zip(l.get("scripts") or [], l.get("script_names") or [])}.items()))
    return {"script_names": names, "flags": {FLAG_LETTER[k]: [k, v] for k, v in FLAGS.items()},
            "script_flags": {sc.title(): "".join(FLAG_LETTER[f] for f in fs) for sc, fs in sorted(script_flags().items()) if sc.title() in names}}


def _figures(scores: dict) -> dict[str, str]:
    """Each service's counted figures ("yo:l39.5 ja:g2.1c"): language, band (g, f or l), and the figure, c for one
    in characters; for the pages that show many languages at once (a language's own page has more: "qm")."""
    figures: dict[str, list] = defaultdict(list)
    for l in scores["languages"]:
        for i, (band, value, unit, *_) in l["measured"].items():
            figures[i].append(f"{l['code']}:{band[0]}{value:g}{'c' if 'CER' in unit else ''}")
    return {i: " ".join(v) for i, v in sorted(figures.items())}


def split(scores: dict, eng: dict, families: tuple[dict, set],
          gnames: dict[str, str]) -> tuple[dict, dict[str, dict]]:
    """Index for the whole site, and detail per language (_Site for eng and families; gnames: Glottolog's
    names for its groups). Facts keep their source as an index into a shared table; opportunities drop what
    their rule or the resource catalogue already says."""
    from .backbone import absorbed_by
    ctx = _Site(scores, eng, families)
    rules, hoisted = _hoist(scores)
    details = {l["code"]: _language_detail(l, ctx, hoisted) for l in scores["languages"]}
    langs = [_index_row(l, ctx) for l in scores["languages"]]
    defaults = _share_facts(details)
    opp_usual = usual_opportunity_fields(details)
    for i, code in enumerate(sorted(details)):
        details[code]["shard"] = i // SHARD_SIZE
    for l in langs:
        l["shard"] = details[l["code"]].pop("shard")
    top = sorted(((o["priority_5y"], opp_item(o) | {"lang": l["code"]}) for l in scores["languages"] for o in l["opportunities"]),
                 key=lambda t: (-t[0], t[1]["lang"], t[1]["key"]))
    codes = {l["code"] for l in langs}
    return {k: scores[k] for k in ("edition", "labels", "config", "services", "resources", "opportunity_types", "teams")} | {
        "rules": rules, "quality_info": quality_info(), **_places(ctx),
        "gnodes": [[g, gnames.get(g, g)] for g in sorted(ctx.node_id, key=ctx.node_id.get)], **_writing(ctx),
        "speech_kind": {i: SPEECH_KINDS.index(k) for i, k in SPEECH_KIND.items()},
        # codes of languages scored under another (North Azerbaijani azj under Azerbaijani az), so their addresses open it
        "absorbed": {m: u for m, u in sorted(absorbed_by().items()) if m not in codes},
        "figures": _figures(scores), "opp_usual": opp_usual, "history": _compact_history(scores.get("history")), "languages": langs,
        "top_opportunities": [o for _, o in top],
        "country_names": {c["code"]: c["name"] for l in scores["languages"] for c in l["countries"] if c["code"] not in NOT_PLACES},
        "units": ctx.units, "fact_defaults": {ind: json.loads(f) for ind, f in defaults.items()},
        "sources": [list(k) for k in sorted(ctx.sources, key=ctx.sources.get)]}, details


def compact(index: dict) -> None:
    """Shorter forms for the per-language fields every language carries, decoded once when the page
    loads (the loop that prepares ALL in site/src/js/core.js), so the page's code sees the usual fields:

      gaps {"llm": "open", ...}           -> "gx": one character per technology in GAP_ORDER:
                                             n (nothing), o (open tools only), - (no gap)
      scores {"data": .61, "tech": .56}   -> "s": [.61, .56] in DIM_ORDER
      raw {"data": 0.0}                   -> "rw": [0.0, null] in DIM_ORDER
      endangerment "not_endangered"       -> "en": index into ENDANGERMENT
      opportunity_count 11                -> "oc": 11
      region "Africa"                     -> its M49 statistical region's letter (REGION_CODE)
      shard                               -> left out: the page works it out (SHARD_SIZE, as "shard_size")"""
    techs = list(index["config"]["dimensions"]["tech"]["technologies"])
    dims = list(index["config"]["dimensions"])
    levels = sorted({l.get("endangerment") for l in index["languages"] if l.get("endangerment")})
    from .quality import all_results
    nq = len({r["language"] for r in all_results()})  # languages with any quality result, for Home
    # Home's opening: the share of the world whose first language has a commercial service for translation,
    # speech-to-text or a language model. First-language speakers where Wikipedia separates them, otherwise the
    # language's speakers; against the world's population (data/countries.csv, as People)
    with open(DATA / "wikipedia_l2.csv", newline="", encoding="utf-8") as f:
        l1 = {r["code"]: float(r["l1"]) for r in csv.DictReader(f) if r["l1"]}
    served = [l for l in index["languages"] if l.get("rank") is not None and any(t not in (l.get("gaps") or {}) for t in HOME_SERVED)]
    world = sum(index.get("country_pop", {}).values()) or None
    l1_share = min(1.0, sum(l1.get(l["code"], l.get("speakers") or 0) for l in served) / world) if world else None
    index |= {"quality_order": list(QUALITY_LABELLED), "gap_order": techs, "dim_order": dims, "endangerment_levels": levels, "quality_n": nq,
              "served_l1_share": l1_share and round(l1_share, 3), "served_n": len(served)}
    counts = {l["code"]: {c: float(n) for c, _, n in (x.partition(":") for x in l.get("cc", "").split()) if n} for l in index["languages"] if l.get("rank") is not None}
    firsts = first_language_counts(counts, {c: n for c, n in l1.items() if c in counts}, index.get("country_pop", {}))
    for l in index["languages"]:
        if l["code"] in l1:  # its first-language speakers, and an estimate of them by country, for totals of people
            l["l1"] = round(l1[l["code"]])
            if firsts.get(l["code"]):
                l["l1c"] = " ".join(f"{c}:{n}" for c, n in firsts[l["code"]].items())
    code = {"none": "n", "open": "o"}
    for l in index["languages"]:
        gaps = l.pop("gaps", None) or {}
        if gaps:
            l["gx"] = "".join(code.get(gaps.get(t), "-") for t in techs)
        sc = l.pop("scores")
        l["s"] = [sc.get(k) for k in dims]
        if (raw := l.pop("raw", None)):
            l["rw"] = [raw.get(k) for k in dims]
        if (e := l.pop("endangerment", None)):
            l["en"] = levels.index(e)
        l["oc"] = l.pop("opportunity_count", 0)
        if M49.top(l.get("region")) in REGION_CODE:
            l["region"] = REGION_CODE[M49.top(l["region"])]
        l.pop("shard", None)
        # read apart by the page (class Language in core.js), which has levels and under for the decoded ones
        l["lv"] = l.pop("levels")
        if "under" in l:
            l["un"] = l.pop("under")
    index["shard_size"] = SHARD_SIZE
    # how many living languages each country, family, script and region has, for the filters
    living = [l for l in index["languages"] if not l.get("extinct")]
    fam_n: dict[str, list] = {}
    for l in living:
        if l.get("gp"):
            n = fam_n.setdefault(str(int(l["gp"].split()[0], 36)), [0, 0])
            n[0] += 1
            n[1] += l.get("speakers") or 0
    index |= {"living_n": len(living), "country_n": dict(sorted(Counter(c.partition(":")[0] for l in living for c in l.get("cc", "").split()).items())),
              "family_n": dict(sorted(fam_n.items(), key=lambda kv: int(kv[0]))),
              "script_n": dict(sorted(Counter(s for l in living for s in l.get("sc", "").split()).items())),
              "region_n": dict(sorted(Counter(r for l in living for r in {*l.get("rg", ""), l["region"]} if r).items()))}
    index["languages"] = tabulate(index["languages"])


HOME_LEDE = "The Language Technology Development Index tracks how well technology supports each language, and how much data exists to build more."


def home_opening(index: dict) -> dict:
    """Home's opening: the statement, and beside it one sentence a line, its figures from this edition. In the page
    itself, so it shows before the app loads (pages.home_hero), and in the index, for the app (home.js)."""
    bold = lambda x: f"<b>{x}</b>"
    down = lambda n, to: math.floor(n / to) * to
    world = f"{sum(index['country_pop'].values()) / 1e9:.1f}".removesuffix(".0")
    # the share of people is by first language, rounded down to 5%: some languages' counts include second-language
    # speakers; the other languages are of the 7,000+ in use, as the opening line says
    share, served = down((index["served_l1_share"] or 0) * 100 + 1e-9, 5), index["served_n"]
    around, others, living = math.floor(served / 10 + 0.5) * 10, down(7000 - served, 100), index["living_n"]
    return {"lede": HOME_LEDE, "story": [
        f"Over {bold('7,000')} languages are in use by the world’s {bold(world + ' billion')} people.",
        f"Around {bold(f'{share}%')} of people have access to some language technologies, like automatic translation, voice transcription or generative AI.",
        f"But they speak only {bold(f'{served / 70:.0f}%')} of the world’s languages, around {bold(f'{around:,}')}.",
        f"For the other {bold(f'{others:,}+')}, support is patchy, uneven or simply non-existent.",
        f"We track technology support and data availability for {bold(f'{living:,}')} languages."]}


def tabulate(langs: list[dict]) -> dict:
    """The languages by column, about half the size of a list of objects and much quicker to read, put back
    together by core.js (ALL):
      all   {field: [every language's value]}, for the fields every language has
      some  the same with null where a language has none, for the fields many have
      few   {field: [[places in the list, each as the step from the one before], [values]]}, for the rest"""
    fields = list(dict.fromkeys(k for l in langs for k in l))
    out = {"n": len(langs), "all": {}, "some": {}, "few": {}}
    for k in fields:
        at = [i for i, l in enumerate(langs) if k in l]
        if len(at) == len(langs):
            out["all"][k] = [l[k] for l in langs]
        elif len(at) > len(langs) / 4 and all(langs[i][k] is not None for i in at):
            out["some"][k] = [l.get(k) for l in langs]
        else:
            out["few"][k] = [[i - j for i, j in zip(at, [0, *at])], [langs[i][k] for i in at]]
    iso = out["all"]["iso_639_3"]  # 1 where it's the language's code
    out["all"]["iso_639_3"] = [1 if x == c else x for x, c in zip(iso, out["all"]["code"])]
    return out


def what_label(scores: dict):
    """Names what each organisations.csv id stands for, as the API lists it."""
    svc = {s["id"]: s for s in scores["services"]}
    techs = scores["config"]["dimensions"]["tech"]["technologies"]
    res = {r["indicator"]: r["name"] for r in read_csv(CONFIG / "resources.csv")}
    bench = {"bench_global_mmlu": "Global-MMLU", "bench_mmmlu": "MMMLU", "bench_include": "INCLUDE", "bench_xnli": "XNLI",
             "bench_mgsm": "MGSM", "bench_irokobench": "IrokoBench", "llm_afrobench_gpt4o": "AfroBench results",
             "llm_afrobench_gemini": "AfroBench results", "llm_afrobench_tasks_gpt4o": "AfroBench results",
             "llm_afrobench_tasks_gemini": "AfroBench results", "bench_global_piqa": "Global PIQA",
             "bench_mmlu_prox": "MMLU-ProX", "bench_bouquet": "BOUQuET", "bench_ntrex": "NTREX-128",
             "bench_wmt24pp": "WMT24++", "bench_milu": "MILU", "bench_alm_bench": "ALM-bench", "llm_bouquet": "BOUQuET results",
             "ud_treebank_words": "Universal Dependencies treebank", "wikipedia_articles": "Wikipedia"}

    def label(i: str) -> str:
        if i in bench:
            return bench[i]
        if i in res:
            return res[i]
        s = svc.get(i)
        if s and s["role"] == "regional":
            return techs[s["technology"]]["label"]
        return s["name"] if s else i
    return label


def _b36(n: int) -> str:
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    while True:
        n, r = divmod(n, 36)
        out = digits[r] + out
        if not n:
            return out


FLAG_LETTER = {"rtl": "r", "shaping": "s", "nospace": "w", "ime": "i", "scripts": "m", "lookalike": "l"}
PLAN_QUALITY = ("asr_whisper_fleurs_wer", "mt_nllb_flores_chrf", "mt_google_flores_chrf")
# Ingredients the readiness checklists need that aren't services (services come from "offers"), one letter each
READY_FLAGS = {"f": ("speech_fleurs", 0), "c": ("cv_validated_hours", 0), "F": ("flores_plus", 0), "b": ("eval_benchmarks", 0),
               "u": ("script_encoded", 0), "l": ("cldr_coverage", 0), "n": ("font_noto", 0), "d": ("ud_treebank_words", 0),
               "w": ("wordlist_corpuscrawler", 0),
               "B": ("belebele", 0)}


# What kind of speech each open dataset holds, for the Plan tab: read aloud; spontaneous (people speaking in
# their own words: answers, descriptions, conversation); broadcast and video (radio, YouTube with its
# uploaders' subtitles); and benchmarks, small sets built for measuring models, kept apart since a test set
# should stay out of training.
SPEECH_KINDS = ("read", "spontaneous", "broadcast", "benchmark")
SPEECH_KIND = {
    "cv_validated_hours": "read", "speech_kathbath": "read", "speech_naijavoices": "read",
    "speech_multilingual_librispeech": "read",
    "cv_spontaneous_hours": "spontaneous", "speech_waxal": "spontaneous", "speech_indicvoices": "spontaneous",
    "speech_vaani": "spontaneous", "speech_spring_inx": "spontaneous", "speech_respin": "read", "speech_mdc_spontaneous": "spontaneous", "speech_mdc_spontaneous_nc": "spontaneous",
    "speech_mdc": "read", "speech_mdc_nc": "read",
    "speech_swivuriso_african_next_voices": "spontaneous", "speech_afrivoices_ke_african_next_voices": "spontaneous",
    "speech_afrivoices_ke_scripted": "read", "speech_african_next_voices_bambara": "spontaneous",
    "speech_omnilingual_asr_corpus": "spontaneous", "speech_waxal_tts": "read",
    "speech_bloom_library": "read", "speech_bloom_library_non_commercial": "read",
    "speech_openslr_read_speech": "read", "speech_openslr_read_speech_non_commercial": "read",
    "speech_openslr_broadcast": "broadcast", "speech_openslr_spontaneous": "spontaneous",
    "speech_openslr_spontaneous_non_commercial": "spontaneous", "speech_nchlt_speech": "read",
    "speech_wazobiaspeech_african_voices_nigeria": "spontaneous", "speech_wazobiaspeech_scripted_african_voices_nigeria": "read",
    "speech_afrivoice_digital_umuganda": "spontaneous", "speech_afrivoice_scripted_digital_umuganda": "read",
    "speech_shrutilipi": "broadcast", "speech_yodas": "broadcast", "speech_voxpopuli": "broadcast",
    "speech_parlamentparla": "broadcast", "speech_parlaspeech_4_0": "broadcast",
    "speech_worldspeech": "broadcast", "speech_eurospeech": "broadcast",
    "speech_aishell_1": "read", "speech_aishell_3": "read", "speech_zeroth_korean": "read",
    "speech_ksc2": "read", "speech_bembaspeech": "read", "speech_jsut": "read",
    "speech_fleurs": "benchmark",
}


def speech_by_kind(facts: dict, resources: dict, commercial: bool = False) -> list[float]:
    """Open transcribed hours by kind (SPEECH_KINDS order); commercial: only datasets whose licence
    permits commercial use."""
    out = [0.0] * len(SPEECH_KINDS)
    for i, f in facts.items():
        if i.startswith("speech_") or i in ("cv_validated_hours", "cv_spontaneous_hours"):
            if i not in SPEECH_KIND:
                raise KeyError(f"{i}: add its kind of speech to SPEECH_KIND in build_site.py")
            if not commercial or resources.get(i, {}).get("commercial") == "yes":
                out[SPEECH_KINDS.index(SPEECH_KIND[i])] += f["value"] or 0
    return [round(h, 1) for h in out]


def usable_hours(facts: dict, resources: dict) -> float:
    """Open transcribed speech whose licence permits commercial use (resources.csv: commercial = yes),
    leaving out test sets (FLEURS), as open_speech_hours does."""
    return math.fsum(f["value"] for i, f in facts.items()  # fsum: the same result on every Python version
                     if (i.startswith("speech_") or i in ("cv_validated_hours", "cv_spontaneous_hours"))
                     and SPEECH_KIND.get(i) != "benchmark" and resources.get(i, {}).get("commercial") == "yes")


def planner_fields(l: dict, facts: dict, resources: dict) -> dict:
    """What the Plan tab needs for each language, compactly: people online in five years; open speech hours, all and commercially usable; web text and
    parallel sentences; the open models' published quality; and, for a spoken variety, the standard
    its speakers write ("wi")."""
    v = lambda i: facts[i]["value"] if i in facts else None
    sp, g = l.get("speakers") or 0, v("speaker_growth_5y") or 1.0
    out = {}
    if sp and v("reach_voice_share_5y") is not None:
        out["o5"] = round(sp * g * v("reach_voice_share_5y"))
    if v("reach_voice_share_5y") is not None:
        out["o5s"] = round(v("reach_voice_share_5y"), 3)  # the share of its speakers that is, for the Plan table
    if v("open_speech_hours"):
        out["sh"] = round(v("open_speech_hours"), 1)
        # never more than the total, which counts a clip shared by two datasets once
        out["shc"] = round(min(usable_hours(facts, resources), v("open_speech_hours")), 1)
        out["sk"] = speech_by_kind(facts, resources)  # [read, spontaneous, broadcast, benchmark]
        skc = speech_by_kind(facts, resources, commercial=True)
        if sum(skc[:3]) < sum(out["sk"][:3]) - 0.05:  # some training data isn't licensed for commercial use
            out["skc"] = skc
        # each dataset's hours, for the Plan table's hover text
        out["sd"] = {i: round(f["value"], 1) for i, f in facts.items() if i in SPEECH_KIND and (f["value"] or 0) >= 0.05}
    if v("web_text_words"):
        out["ww"] = round(v("web_text_words"))
    if v("parallel_sentences"):
        out["ps"] = round(v("parallel_sentences"))
    q = {i: v(i) for i in PLAN_QUALITY if v(i) is not None and not (i.endswith("_wer") and v(i) >= 100)}
    if q:
        out["qv"] = q
    if l.get("written_in") and not l.get("shares_written"):
        out["wi"] = l["written_in"]
    for key, i in (("wv", "wikipedia_pageviews"), ("hm", "hf_models"), ("hd", "hf_model_downloads")):
        if v(i):
            out[key] = round(v(i))
    rk = "".join(k for k, (i, above) in READY_FLAGS.items() if (v(i) or 0) > above)
    if rk:
        out["rk"] = rk
    return out


def static_summary(scores: dict) -> str:
    """What the page says before (or without) JavaScript: the top 20 and where to download the scores,
    for search engines, link previews and plain fetchers."""
    tiers = {k: t for k, t, *_ in scores["config"]["tiers"]["cutoffs"]} | {k: t for k, t, *_ in scores["config"]["tiers"]["stages"]}
    ranked = [l for l in scores["languages"] if l.get("rank")]
    rows = "".join(f"<tr><td>{l['rank']}</td><td>{html_escape(l['name'])}</td><td>{l['ltdi']:.3f}</td><td>{tiers.get(l['tier'], '')}</td></tr>"
                   for l in ranked[:20])
    ed = scores["edition"]
    return (f'<noscript><div class="static"><p>The Language Technology Development Index scores {len(ranked):,} living languages '
            f"on technology support and open data. Enable JavaScript to explore the site, or download edition {ed} scores as a "
            f'<a href="data/ltdi-{ed}.csv">CSV file</a> (CC BY-SA 4.0); all code and data are on '
            f'<a href="https://github.com/sandyfritchie/ltdi">GitHub</a>.</p>'
            f"<table><thead><tr><th>Rank</th><th>Language</th><th>LTDI</th><th>Tier</th></tr></thead><tbody>{rows}</tbody></table></div></noscript>")


IMPORT = re.compile(r"^import (?:\{[^}]*\} from )?'(\./[\w-]+\.js)';\n", re.M)


def join_modules(entry: Path) -> str:
    """The app's ES modules (site/src/js) as one script, for the preview's inline script and the site's
    app.js: the modules the entry imports, in its order, each without its import lines and with its
    exports made plain declarations, so they share one scope as the sections of one script. Modules
    import only from the entry's list, and each runs after those it needs at load time (the entry's order);
    tests/js/modules.mjs checks the imports and exports as a browser would."""
    order = [m.group(1) for m in IMPORT.finditer(entry.read_text(encoding="utf-8"))]
    parts = []
    for name in order:
        text = (entry.parent / name).read_text(encoding="utf-8")
        text = re.sub(r"^export (?=(?:async )?function |const |let |class )", "", IMPORT.sub("", text), flags=re.M)
        assert not re.search(r"^\s*(?:import|export)\b", text, re.M), f"{name}: an import or export the joiner doesn't handle"
        parts.append(text.removesuffix("\n"))
    return "\n".join(parts)


def template() -> str:
    """The page's source, site/src/page.html, with each <!--#include path--> line replaced by that file
    from site/src (styles.css), and <!--#modules js/main.js--> by the app's modules joined (join_modules)."""
    src = SITE / "src"
    out = []
    for line in (src / "page.html").read_text(encoding="utf-8").split("\n"):
        m = re.fullmatch(r"<!--#(include|modules) (\S+)-->", line)
        if not m:
            out.append(line)
        elif m.group(1) == "modules":
            out.append(join_modules(src / m.group(2)))
        else:
            out.append((src / m.group(2)).read_text(encoding="utf-8").removesuffix("\n"))
    return "\n".join(out)


def _read(name: str, default=None):
    """A data/ file's JSON, or the default where it hasn't been built."""
    return json.loads((DATA / name).read_text(encoding="utf-8")) if (DATA / name).exists() else default


class _DataFiles:
    """The files the page fetches (site/data/), and a hash of them all. Facts name their source by its place in
    the index's table, which moves between builds, so a file from one build read with the index of another links
    to the wrong page: the page asks for its own build's (core.js: DATA.v)."""

    def __init__(self):
        self.build = hashlib.sha256()

    def write(self, name: str, obj) -> int:
        body = _dump(obj).encode()
        self.build.update(body)
        (SITE / "data" / name).write_bytes(body)
        return len(body)

    @property
    def version(self) -> str:
        return self.build.hexdigest()[:10]


def add_page_extras(details: dict[str, dict]) -> None:
    """What only a language's own page shows: its writing samples, recording and documentation."""
    for key, by in (("samples", udhr_samples()), ("hear", udhr_audio()), ("doc", _read("documentation.json", {}))):
        for code, v in by.items():
            if code in details:
                details[code][key] = v


def write_language_files(files: _DataFiles, index: dict, details: dict[str, dict]) -> tuple[int, int]:
    """data/lang/<n>.json, SHARD_SIZE languages in each: (how many files, their total size)."""
    out = SITE / "data" / "lang"
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    shards: dict[int, dict] = {}
    for l in index["languages"]:
        shards.setdefault(l["shard"], {})[l["code"]] = details[l["code"]]
    return len(shards), sum(files.write(f"lang/{n}.json", group) for n, group in shards.items())


def write_borders() -> None:
    """Detailed borders and coasts, fetched when the map is first zoomed to chosen countries; and the same,
    simplified for the small map on a language's page (at most 420px across an eighth of the world: a tenth of
    a map unit is about a third of a pixel there), a third the size."""
    b = _read("borders.json")
    if b:
        from .geo import simplify_path
        shutil.copyfile(DATA / "borders.json", SITE / "data" / "borders.json")
        mini = {"countries": {k: simplify_path(v, 0.1) for k, v in b["countries"].items()}, "other": simplify_path(b["other"], 0.1)}
        (SITE / "data" / "borders_mini.json").write_text(_dump(mini), encoding="utf-8")


def copy_edition(edition: str) -> None:
    """The edition's scores, for download (written by ltdi.score: data/editions/)."""
    for name in (f"{edition}.csv", f"{edition}.json", f"{edition}-services.csv"):
        src = DATA / "editions" / name
        if src.exists():
            shutil.copyfile(src, SITE / "data" / f"ltdi-{name}")


def off_the_map(index: dict) -> list[str]:
    """Languages with neither an area nor a point on the map: their pages leave out the small map, so the
    space it takes is known before the map's own file (data/map.json) arrives."""
    on_map = {p[0] for p in _read("world_languages.json")} | set(_read("areas.json", {}).get("paths", {}))
    # nor Esperanto, whose point is where its first congress met: it has no home country
    return sorted(l["code"] for l in index["languages"] if l["code"] not in on_map or l["code"] == "eo")


def map_data() -> str:
    """The map's outlines, points and areas, as they are in data/."""
    if not (DATA / "basemap.json").exists() or not (DATA / "world_languages.json").exists():
        return "null"
    text = lambda name: (DATA / name).read_text(encoding="utf-8") if (DATA / name).exists() else "null"
    return f'{{"basemap":{text("basemap.json")},"points":{text("world_languages.json")},"areas":{text("areas.json")}}}'


def write_pages(scores: dict, index: dict, embed: str) -> tuple[str, str, str]:
    """The site's pages: (the home page, data/index.js, data/map.json) as written. The preview (artifact.html)
    keeps everything inline. The public site splits it into cached files (app.css, app.js, data/index.js) and
    small pages that load them: the home page here, a page per language at publish time (ltdi.pages)."""
    from .pages import dataset_jsonld, home_hero, write_app, write_language_pages
    inline = lambda text: text.replace("</", "<\\/")
    geo, data = map_data(), _dump(index)
    page = (template().replace("<!--__STATIC__-->", static_summary(scores)).replace("<!--__HOME__-->", home_hero(index["home"]))
            .replace("/*__DATA__*/", inline(data)).replace("/*__LANGS__*/", inline(embed)).replace("/*__MAP__*/", inline(geo)))
    (SITE / "artifact.html").write_text(page, encoding="utf-8")
    # the map's outlines, areas and points are a third of the data and only the map and language pages draw
    # them, so the public site loads them on their own (data/map.json), after the first view is drawn
    (SITE / "data" / "map.json").write_text(geo, encoding="utf-8")
    map_url = f"/data/map.json?v={hashlib.sha256(geo.encode()).hexdigest()[:10]}"
    # as a JSON string parsed at run time, which browsers read much faster than the same object as script
    # (in single quotes: the JSON's own double quotes then need no escaping)
    quoted = "'" + data.replace("\\", "\\\\").replace("'", "\\'") + "'"
    data_js = ("window.LTDI_DATA=JSON.parse(" + quoted + ");\nwindow.LTDI_MAP_URL=" + json.dumps(map_url) + ";\nwindow.LTDI_LANGS=" + embed + ";\n")
    html = write_app(page, data_js, dataset_jsonld(scores["edition"], sum(1 for l in scores["languages"] if l.get("rank"))))
    write_language_pages()
    return html, data_js, geo


def main() -> None:
    from .api import write_api
    from .changes import all_events, write_feed
    from .engineering import all_flags
    from .families import paths as family_paths
    from .glottolog import names as glottolog_names
    scores = _read("scores.json")
    add_census(scores)
    eng, families, gnames = all_flags(scores["languages"]), family_paths(scores["languages"]), glottolog_names()
    index, details = split(scores, eng, families, gnames)
    index["coverage"] = coverage(scores)
    for name in ("sensitivity", "validation"):  # validation: against Joshi et al.'s classes and SIL's DLS levels (tools/validate.py)
        if (found := _read(f"{name}.json")) is not None:
            index[name] = found
    add_page_extras(details)

    files = _DataFiles()
    shards, total = write_language_files(files, index, details)
    write_borders()
    # each language's variety names, fetched for search when three letters are first typed
    files.write("varnames.json", {c: d["vn"] for c, d in sorted(details.items()) if d.get("vn")})
    # each country's own top opportunities, fetched when the country filter is first used
    files.write("country_opportunities.json", country_opportunities(scores))
    # for the Charts, Opportunities and Quality pages, fetched when each opens
    files.write("history.json", index.pop("history", None))
    files.write("top_opportunities.json", table_opps(index.pop("top_opportunities", [])))
    files.write("quality.json", quality_table())
    index["v"] = files.version

    # what changed, and when, as an Atom feed (ltdi.changes)
    write_feed(SITE, all_events(scores["edition"], scores.get("history")), {l["code"]: l["name"] for l in scores["languages"]})
    # one JSON file per language, with a schema, for other people's tools (ltdi.api)
    write_api(SITE, scores, eng, families, gnames)
    copy_edition(scores["edition"])

    if (DATA / "world_languages.json").exists():
        index["nomap"] = off_the_map(index)
    compact(index)
    index["home"] = home_opening(index)
    embed = _dump(details) if total <= EMBED_LIMIT else "null"
    html, data_js, geo = write_pages(scores, index, embed)
    mb = lambda text: len(text.encode()) / 1e6
    print(f"wrote site/index.html ({mb(html) * 1e3:.0f} KB, data/index.js {mb(data_js):.2f} MB, data/map.json {mb(geo):.2f} MB; index {mb(_dump(index)):.2f} MB, "
          f"{len(details)} languages in {shards} files, {total / 1e6:.2f} MB, {'embedded' if embed != 'null' else 'loaded on demand'})")


if __name__ == "__main__":
    main()
