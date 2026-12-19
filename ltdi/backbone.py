"""Language backbone: core metadata for every language in LinguaMeta.

Run:  python -m ltdi.backbone
Writes data/languages.json: every individual language in LinguaMeta, plus the
macrolanguages config/macrolanguages.csv scores as one unit (minus the members
they absorb), with names, regions and notes from config/language_overrides.csv.
Reads LinguaMeta from a sparse git clone in .cache (see geo.linguameta_dir).
"""

from __future__ import annotations

import csv
import json
import re

from . import CONFIG, DATA
from .http import fetch_json

# ISO 3166 codes with no settled population, and CLDR's codes for groups of places
NOT_PLACES = {"aq", "bv", "gs", "hm", "tf", "um", "xa", "xb", "zz"}

LINGUAMETA = "https://raw.githubusercontent.com/google-research/url-nlp/main/linguameta/data"  # linked from pages
LINGUAMETA_COMMIT = "452a21ad3dae5668c06ceeac21ff073e1e40f9be"  # what is read (geo.linguameta_dir clones the same)
LINGUAMETA_RAW = f"https://raw.githubusercontent.com/google-research/url-nlp/{LINGUAMETA_COMMIT}/linguameta/data"
CLDR_TERRITORIES = ("https://raw.githubusercontent.com/unicode-org/cldr-json/7d2b9cb11cec08f4d333ad73209deb3df0711c3b/cldr-json/"
                    "cldr-localenames-full/main/en/territories.json")
# Short country names for display: CLDR's English names, with these overrides
SHORT_NAMES = {"HK": "Hong Kong", "MO": "Macao", "MM": "Myanmar", "PS": "Palestine",
               "CD": "DR Congo", "CG": "Republic of the Congo"}

# UN M49 region codes used in LinguaMeta's locales.json
REGIONS = {"002": "Africa", "019": "Americas", "142": "Asia", "150": "Europe", "009": "Oceania"}
SOUTH_ASIA = "034"  # M49 Southern Asia


def region_group(region: str | None, subregion: str | None) -> str | None:
    """A language's home region: the M49 statistical region of its main country (its sub-regions are worked out
    from its countries when the site is built: ltdi/regions.py)."""
    return region


def overrides() -> dict[str, dict]:
    with (CONFIG / "language_overrides.csv").open(encoding="utf-8") as f:
        return {r["code"]: r for r in csv.DictReader(f)}


def macrolanguages() -> dict[str, dict]:
    with (CONFIG / "macrolanguages.csv").open(encoding="utf-8") as f:
        return {r["macro"]: r for r in csv.DictReader(f)}


def absorbed_by() -> dict[str, str]:
    """Member -> the language it is scored under: macrolanguage members (config/macrolanguages.csv)
    and other merges (the absorbs column of config/language_overrides.csv)."""
    out = {}
    for rows in (macrolanguages(), overrides()):
        for unit, r in rows.items():
            for member in (r.get("absorbs") or "").split():
                out[member] = unit
    return out


def scope(records: dict[str, dict]) -> list[str]:
    """Which LinguaMeta entries are scored: individual languages, except members absorbed by a
    macrolanguage scored as a unit or merged into another language; plus those macrolanguages.
    A macrolanguage with an ISO 639-1 code is a unit unless config says "members"; other
    macrolanguages are represented by members."""
    macros = macrolanguages()
    units, absorbed = set(), set(absorbed_by()) - set(macros)
    for code, d in records.items():
        if d.get("language_scope", {}).get("scope") != "MACROLANGUAGE":
            continue
        unit = macros.get(code, {}).get("unit") or ("macro" if len(code) == 2 else "members")
        if unit == "macro":
            units.add(code)
            absorbed |= set((macros.get(code, {}).get("absorbs") or "").split())
    return sorted(c for c, d in records.items()
                  if (d.get("language_scope", {}).get("scope") == "LANGUAGE" and c not in absorbed) or c in units)


def _locales() -> dict[str, dict]:
    data = fetch_json(f"{LINGUAMETA_RAW}/locales.json")
    out = {}
    for entry in data.get("locale_map", []):
        loc = entry.get("locale", {})
        out[loc.get("locale_code")] = {
            "name": loc.get("locale_name"),
            "region": REGIONS.get(entry.get("region"), entry.get("region")),
            "region_code": entry.get("region"),
            "subregion": entry.get("subregion"),
        }
    return out


COUNTRY: dict[str, str] = {}
SCRIPT: dict[str, str] = {}


def country_names() -> dict[str, str]:
    """ISO 3166 code (lower case) -> short English name: CLDR's, with SHORT_NAMES overrides."""
    t = fetch_json(CLDR_TERRITORIES)["main"]["en"]["localeDisplayNames"]["territories"]
    return {k.lower(): SHORT_NAMES.get(k, v) for k, v in t.items() if len(k) == 2 and "-alt-" not in k}


# shorter names where LinguaMeta's are long
SCRIPT_SHORT = {"cans": "Canadian Syllabics", "tfng": "Tifinagh", "lana": "Tai Tham"}


def sil_scripts() -> dict[str, list[str]]:
    """config/sil_scripts.csv: scripts SIL lists as in use for a language where it has a locale, added after its own."""
    out: dict[str, list[str]] = {}
    path = CONFIG / "sil_scripts.csv"
    if path.exists():
        with path.open(encoding="utf-8") as f:
            for r in csv.DictReader(x for x in f if not x.startswith("#")):
                out.setdefault(r["code"], []).append(r["script"])
    return out


def autonyms() -> dict[str, dict]:
    """config/autonyms.csv: endonyms in the language's main script, each with its source (CLDR or Wikipedia),
    where LinguaMeta's is in another script or a romanisation."""
    path = CONFIG / "autonyms.csv"
    if not path.exists():
        return {}
    with path.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(x for x in f if not x.startswith("#")))
    out = {r["code"]: r for r in rows if not r.get("script")}
    for r in rows:  # names in its other scripts
        if r.get("script"):
            out.setdefault(r["code"], {"code": r["code"], "autonym": None}).setdefault("others", {})[r["script"]] = r
    return out


def script_names() -> dict[str, str]:
    """ISO 15924 code -> full name from LinguaMeta, e.g. latn -> Latin, hans -> Han (Simplified)."""
    data = fetch_json(f"{LINGUAMETA_RAW}/scripts.json")["script_map"]
    return {e["script"]["name"]: SCRIPT_SHORT.get(e["script"]["name"]) or e["script"]["full_name"].replace(" variant)", ")")
            for e in data}


# LinguaMeta's English names capitalise the letter after an apostrophe (Q'Anjob'Al, Mi'Kmaq, Brooke'S
# Point Palawano), as automatic title-casing does; these names have it right
APOSTROPHE_CAPITAL_OK = {"N'Ko"}


def fix_apostrophes(name: str) -> str:
    if name in APOSTROPHE_CAPITAL_OK:
        return name
    return re.sub(r"(?<=[A-Za-z]['’])[A-Z]", lambda m: m.group().lower(), name)


WIKI = "https://en.wikipedia.org/wiki/"
# Where LinguaMeta's figures by country come from, as its speaker_data names them
SPEAKER_SOURCE = {"WIKIPEDIA": "Wikipedia", "CLDR": "CLDR", "GOOGLE_RESEARCH": "Google Research"}


def load_language(code: str, locales: dict[str, dict], d: dict) -> dict:

    def name_in(lang: str) -> str | None:
        fix = fix_apostrophes if lang == "en" else (lambda x: x)
        for n in d.get("name_data", []):
            if n.get("bcp_47_code") == lang and n.get("is_canonical"):
                return fix(n["name"])
        for n in d.get("name_data", []):
            if n.get("bcp_47_code") == lang:
                return fix(n["name"])
        return None

    scripts: dict[str, bool] = {}
    countries: dict[str, int | None] = {}
    sources: set[str] = set()
    in_country: dict[str, set[str]] = {}  # the scripts it's written in in each country, for locale codes
    for lsl in d.get("language_script_locale", []):
        s = lsl.get("script", {})
        sc = s.get("iso_15924_code")
        used = sc and sc != "xxxx" and (s.get("is_canonical") or s.get("is_in_widespread_use"))
        if used:
            scripts[sc] = scripts.get(sc, False) or bool(s.get("is_canonical"))
        loc = lsl.get("locale", {}).get("iso_3166_code")
        if loc and loc != "xxxx" and len(loc) == 2:
            n = lsl.get("speaker_data", {}).get("number_of_speakers")
            if n:
                sources.add(SPEAKER_SOURCE.get(lsl["speaker_data"].get("source"), lsl["speaker_data"].get("source") or ""))
            countries[loc] = max(countries.get(loc) or 0, n or 0) or None
            if used:
                in_country.setdefault(loc, set()).add(sc)

    order = sorted(scripts, key=lambda s: (not scripts[s], s))
    top = sorted(countries.items(), key=lambda kv: -(kv[1] or 0))
    return {
        "code": code,
        "name": name_in("en"),
        "autonym": name_in(code),
        "iso_639_3": d.get("iso_639_3_code"),
        "glottocode": d.get("glottocode"),
        "scope": d.get("language_scope", {}).get("scope"),
        "speakers": d.get("total_population"),
        "members": d.get("individual_language_bcp_47_codes", []),
        "scripts": sorted(scripts, key=lambda s: (not scripts[s], s)),
        "script_names": [SCRIPT.get(sc, sc.title()) for sc in sorted(scripts, key=lambda s: (not scripts[s], s))],
        "countries": [
            {"code": c, "name": COUNTRY.get(c) or locales.get(c, {}).get("name", c), "speakers": n,
             **({"scripts": [sc for sc in order if sc in in_country[c]]} if in_country.get(c) else {})}
            for c, n in top
        ],
        "region": next(
            (region_group(locales[c]["region"], locales[c]["subregion"])
             for c, _ in top if locales.get(c, {}).get("region")),
            None,
        ),
        "source": f"{LINGUAMETA}/{code}.json",
        "speakers_source": {"by": "LinguaMeta", "url": f"{LINGUAMETA}/{code}.json", "date": "",
                            "note": f"The sum of its figures by country, from {' and '.join(sorted(sources - {''}))}; no dates given"}
        if d.get("total_population") else None,
    }


def apply_overrides(lang: dict, row: dict, locales: dict[str, dict]) -> None:
    """Corrections from config/language_overrides.csv, where LinguaMeta's data misleads:
      speakers   a total, or "-" for no count (also clears the per-country counts); a total without
                 countries scales LinguaMeta's per-country counts to match
      countries  space-separated, each "cc" or "cc:speakers"; replaces the country list, and the
                 total too when speakers is empty. Items written "+cc:speakers" instead add those
                 countries to LinguaMeta's list (or set their count there), adding to the total;
                 "+cc" adds a country without a count
      scripts    space-separated ISO 15924 codes, main script first
      region     the region group, where the largest-country rule misleads
      autonym    the language's name for itself
      why        the reason for a correction and its source (for maintainers: not shown)"""
    if row.get("countries", "").startswith("+"):
        for item in row["countries"].split():
            cc, _, n = item.lstrip("+").partition(":")
            c = next((c for c in lang["countries"] if c["code"] == cc), None)
            if not c:
                c = {"code": cc, "name": COUNTRY.get(cc) or locales.get(cc, {}).get("name", cc), "speakers": None}
                lang["countries"].append(c)
            if n:  # "+cc" alone lists the country without a count
                lang["speakers"] = (lang["speakers"] or 0) + int(n) - (c["speakers"] or 0)
                c["speakers"] = int(n)
        lang["countries"].sort(key=lambda c: -(c["speakers"] or 0))
    elif row.get("countries"):
        lang["countries"] = []
        for item in row["countries"].split():
            cc, _, n = item.partition(":")
            lang["countries"].append({"code": cc, "name": COUNTRY.get(cc) or locales.get(cc, {}).get("name", cc),
                                      "speakers": int(n) if n else None})
        if not row.get("speakers"):
            lang["speakers"] = sum(c["speakers"] or 0 for c in lang["countries"]) or None
        lang["region"] = next((region_group(locales[c["code"]]["region"], locales[c["code"]]["subregion"])
                               for c in lang["countries"] if locales.get(c["code"], {}).get("region")), lang["region"])
    if row.get("speakers") not in (None, "", "-") or re.search(r":\d", row.get("countries") or ""):
        # a corrected figure: where it comes from is in the row's reason
        lang["speakers_source"] = {"by": "Correction", "url": "", "date": "", "note": row.get("why") or ""}
    if row.get("speakers") == "-":
        lang["speakers"] = None
        for c in lang["countries"]:
            c["speakers"] = None
        lang["speakers_source"] = None
    elif row.get("speakers"):
        old, lang["speakers"] = lang["speakers"], int(row["speakers"])
        if not row.get("countries") and old:  # a corrected total: scale the per-country counts to match
            for c in lang["countries"]:
                if c["speakers"]:
                    c["speakers"] = round(c["speakers"] * lang["speakers"] / old)
    if row.get("scripts"):
        lang["scripts"] = row["scripts"].split()
        lang["script_names"] = [SCRIPT.get(sc, sc.title()) for sc in lang["scripts"]]
    if row.get("region"):
        lang["region"] = row["region"]
    if row.get("autonym") == "-":
        lang["autonym"] = None
    elif row.get("autonym"):
        lang["autonym"] = row["autonym"]


def add_wikipedia_count(lang: dict, row: dict) -> None:
    """A speaker count from Wikipedia (ltdi.wikipedia_speakers) where LinguaMeta has none. With one
    country it is that country's count; with several, reach is weighted by population instead."""
    lang["speakers"] = int(row["speakers"])
    if len(lang["countries"]) == 1:
        lang["countries"][0]["speakers"] = lang["speakers"]
    lang["speakers_source"] = {"by": "Wikipedia", "url": WIKI + row["article"].replace(" ", "_"),
                               "date": row["date"] if row["date"] != "no date" else "",
                               "note": f"{row['article']} article; LinguaMeta gives no figure"}
    when = f", {row['date']}" if row["date"] else ""
    src = f"Speaker count from Wikipedia's {row['article']} article ({lang['speakers']:,}{when})."
    lang["speakers_note"] = src  # shown on hover over the count


def add_second_language(lang: dict, row: dict) -> None:
    """Total speakers, first and second language, from Wikipedia (ltdi.wikipedia_speakers --l2), where larger
    than LinguaMeta's count, which is often first-language only (Hausa, Lingala). Per-country counts are kept."""
    total = int(row["total"])
    if total <= (lang["speakers"] or 0):
        return
    old = lang["speakers"]
    lang["speakers"] = total
    lang["speakers_source"] = {"by": "Wikipedia", "url": WIKI + row["article"].replace(" ", "_"),
                               "date": row.get("date") if row.get("date") != "no date" else "",
                               "note": f"{row['article']} article: first- and second-language speakers"
                                       + (f", larger than the {old:,} otherwise used" if old else "")}
    src = f"Speaker count, first and second language, from Wikipedia's {row['article']} article ({total:,})."
    lang["speakers_note"] = src  # shown on hover over the count


def held_scripts() -> set[str]:
    path = CONFIG / "qq_scripts_held.csv"
    if not path.exists():
        return set()
    with path.open(encoding="utf-8") as f:
        return {r["code"] for r in csv.DictReader(line for line in f if not line.startswith("#"))}


def add_qq(lang: dict, row: dict, hold: bool = False) -> None:
    """Metadata from QQ (ltdi.qq): its scripts, used only where LinguaMeta gives the language none,
    plus Joshi et al.'s resource class and whether Universal Dependencies has a treebank."""
    if not lang["scripts"] and row["scripts"] and not hold:
        lang["scripts"] = row["scripts"].split()
        lang["script_names"] = [SCRIPT.get(sc, sc.title()) for sc in lang["scripts"]]
        lang["script_source"] = "qq"
    lang["joshi"] = int(row["joshi"]) if row["joshi"] != "" else None
    lang["ud"] = row["ud"] == "1"


# LinguaMeta's endangerment levels (UNESCO's scale, from its linguameta.tsv) -> LTDI's keys
ENDANGERMENT = {"Not endangered": "not_endangered", "Vulnerable": "vulnerable",
                "Definitely endangered": "definitely_endangered", "Severely endangered": "severely_endangered",
                "Critically endangered": "critically_endangered", "Extinct": "extinct"}


def endangerment() -> dict[str, str]:
    from .geo import linguameta_dir

    with (linguameta_dir().parent / "linguameta.tsv").open(encoding="utf-8") as f:
        return {r["bcp_47_code"]: ENDANGERMENT.get(r["endangerment_status"], "")
                for r in csv.DictReader(f, delimiter="\t")}


def endangerment_overrides() -> dict[str, str]:
    path = CONFIG / "endangerment_overrides.csv"
    if not path.exists():
        return {}
    with path.open(encoding="utf-8") as f:
        return {r["code"]: r["level"] for r in csv.DictReader(line for line in f if not line.startswith("#"))}


def add_endangerment(lang: dict, level: str) -> None:
    """A language is extinct when its level says so and no speaker count says otherwise."""
    lang["extinct"] = level == "extinct" and not lang["speakers"]
    lang["endangerment"] = level or None


def recorded_speakers(level: str, glotto: tuple[str, str] | None, lang: dict) -> tuple[str, str | None]:
    """The level for a language listed as extinct that has speakers recorded: Glottolog's own level
    if it isn't extinct (Senhaja de Srair: vulnerable); none for a second-language-only language
    (N'Ko), where "extinct" means no first-language speakers; otherwise "revitalizing" (Cornish,
    Manx, Wampanoag: listed as extinct, dormant or awakening, with speakers today)."""
    from .glottolog import suspect

    comment = glotto[1] if glotto else ""
    if "second language only" in comment.lower():
        return "", None
    if glotto and glotto[0] != "extinct" and not suspect(comment, lang.get("iso_639_3"), lang["name"]):
        return glotto[0], "glottolog"
    return "revitalizing", None


def alt_names(code: str, name: str, recs: dict[str, dict], absorbed: list[str]) -> list[str]:
    """Other English names to search by: LinguaMeta's for the language itself, for the languages it
    absorbs (Tagalog under Filipino), and for the macrolanguage it belongs to (Buriat for each
    Buriat language), so a reader using another spelling or a broader name still finds it."""
    out: dict[str, str] = {}
    sources = [code, *absorbed]
    macro = recs.get(code, {}).get("macrolanguage_bcp_47_code")
    if macro and macro not in sources:
        sources.append(macro)
    for c in sources:
        for n in recs.get(c, {}).get("name_data", []):
            if n.get("bcp_47_code") == "en" and n["name"].lower() != name.lower():
                out.setdefault(n["name"].lower(), fix_apostrophes(n["name"]))
    return list(out.values())


def records() -> dict[str, dict]:
    from .geo import linguameta_dir
    out = {}
    for path in sorted(linguameta_dir().glob("*.json")):
        if path.name in ("locales.json", "scripts.json"):
            continue
        d = json.loads(path.read_text(encoding="utf-8"))
        out[d.get("bcp_47_code") or path.stem] = d
    # a few languages LinguaMeta leaves out (classical: Latin, Sanskrit), in its format; its own wins
    for path in sorted((CONFIG / "linguameta_extra").glob("*.json")):
        d = json.loads(path.read_text(encoding="utf-8"))
        out.setdefault(d["bcp_47_code"], d)
    return out


def main() -> None:
    locales = _locales()
    COUNTRY.update(country_names())
    SCRIPT.update(script_names())
    recs, over, macros, endonyms, more_scripts = records(), overrides(), macrolanguages(), autonyms(), sil_scripts()
    wiki = {}
    if (DATA / "wikipedia_speakers.csv").exists():
        with (DATA / "wikipedia_speakers.csv").open(encoding="utf-8") as f:
            wiki = {r["code"]: r for r in csv.DictReader(f)}
    l2 = {}
    if (DATA / "wikipedia_l2.csv").exists():
        with (DATA / "wikipedia_l2.csv").open(encoding="utf-8") as f:
            l2 = {r["code"]: r for r in csv.DictReader(f)}
    qq = {}
    if (DATA / "qq.csv").exists():
        with (DATA / "qq.csv").open(encoding="utf-8") as f:
            qq = {r["code"]: r for r in csv.DictReader(f)}
    held = held_scripts()
    reviewed = endangerment_overrides()
    levels = endangerment() | reviewed
    from .glottolog import aes, classification, countries as glotto_countries, iso_to_glottocode, suspect
    glotto = aes()
    g_countries = glotto_countries()
    iso_gc = iso_to_glottocode()
    members: dict[str, list[str]] = {}
    for m, unit in absorbed_by().items():
        members.setdefault(unit, []).append(m)
    langs = []
    for code in scope(recs):
        lang = load_language(code, locales, recs[code])
        row = over.get(code, {})
        # where the countries and scripts came from, for the language page's Sources (in the order they're added)
        src = {"countries": ["linguameta"] if lang["countries"] else [], "scripts": ["linguameta"] if lang["scripts"] else []}
        for k in ("countries", "scripts"):
            if row.get(k):
                src[k] = ([] if k == "scripts" or not row[k].startswith("+") else src[k]) + ["correction"]
        lang["name"] = row.get("name") or lang["name"] or code
        lang["note"] = row.get("note") or macros.get(code, {}).get("note") or ""
        apply_overrides(lang, row, locales)
        # uninhabited places (Bouvet Island, Antarctica, the US's minor outlying islands) aren't where a
        # language is spoken: their speakers come off the total too
        gone = sum(c.get("speakers") or 0 for c in lang["countries"] if c["code"] in NOT_PLACES)
        lang["countries"] = [c for c in lang["countries"] if c["code"] not in NOT_PLACES]
        if gone and lang.get("speakers"):
            lang["speakers"] = max(0, lang["speakers"] - gone) or None
        if lang["scripts"] and code in more_scripts:  # SIL's, after its own
            if any(sc not in lang["scripts"] for sc in more_scripts[code]):
                src["scripts"].append("sil")
            lang["scripts"] = lang["scripts"] + [sc for sc in more_scripts[code] if sc not in lang["scripts"]]
            lang["script_names"] = [SCRIPT.get(sc, sc.title()) for sc in lang["scripts"]]
        e = endonyms.get(code, {})
        if "source" in e:  # an empty one: none in its main script was found
            lang["autonym"] = e["autonym"] or None
            if lang["autonym"]:
                lang["autonym_source"] = [e["source"], e["url"]]
        if e.get("others"):  # and in its other scripts, in their order: српски · srpski
            more = [[sc, e["others"][sc]["autonym"]] for sc in lang["scripts"][1:] if sc in e["others"]]
            if lang["autonym"]:
                lang["autonyms"] = [[lang["scripts"][0], lang["autonym"]]] + more
            elif more:  # none in its main script: its name in the others alone (Lhomi ल्होमी)
                lang["autonyms"] = more
                lang["autonym"], lang["autonym_source"] = more[0][1], [e["others"][more[0][0]]["source"], e["others"][more[0][0]]["url"]]
        if lang.get("autonyms"):
            lang["autonyms_source"] = {sc: [e["others"][sc]["source"], e["others"][sc]["url"]] for sc, _ in lang["autonyms"][1:]}
        macro_members = members.get(code) or lang.get("members") or []
        if not lang["glottocode"] and lang.get("iso_639_3") in iso_gc:
            lang["glottocode"] = iso_gc[lang["iso_639_3"]]
        if not lang["glottocode"] and macro_members:
            # a macrolanguage scored as the language vendors mean by it takes that language's glottocode
            # (Azerbaijani North Azerbaijani's), the most-spoken one where it absorbs more than one
            m = max(macro_members, key=lambda m: recs.get(m, {}).get("total_population") or 0)
            lang["glottocode"] = recs.get(m, {}).get("glottocode") or iso_gc.get(recs.get(m, {}).get("iso_639_3_code") or "")
        if not lang["speakers"] and row.get("speakers") != "-" and code in wiki:
            add_wikipedia_count(lang, wiki[code])
        if code in l2 and not row.get("speakers"):  # not where an override gives a reviewed count
            add_second_language(lang, l2[code])
        # the countries Glottolog lists that LinguaMeta doesn't, without a count (Northern Sami's Sweden and
        # Finland, Hausa's Niger): where it's spoken, for the map and country pages. Not where an override
        # gives the whole list
        # Constructed languages have no homeland (Glottolog lists Esperanto in Poland, where it was created)
        artificial = (classification().get(lang.get("glottocode") or "") or [""])[0] == "arti1236"
        if not artificial and not (row.get("countries") and not row["countries"].startswith("+")):
            have = {c["code"] for c in lang["countries"]}
            for cc in g_countries.get(lang.get("glottocode") or "", []):
                if cc not in have and cc not in NOT_PLACES and len(cc) == 2:
                    lang["countries"].append({"code": cc, "name": COUNTRY.get(cc) or locales.get(cc, {}).get("name", cc),
                                              "speakers": None, "source": "glottolog"})
                    have.add(cc)
                    if "glottolog" not in src["countries"]:
                        src["countries"].append("glottolog")
        level, source = levels.get(code, ""), "review" if code in reviewed else "linguameta"
        if not level and lang.get("glottocode") in glotto:
            g_level, comment = glotto[lang["glottocode"]]
            # An assessment that seems to rest on a variety or community is held for review
            if not suspect(comment, lang.get("iso_639_3"), lang["name"]):
                level, source = g_level, "glottolog"
        if not level and macro_members:
            # A macrolanguage with no level of its own takes its most-spoken member's
            # (Guarani from Paraguayan Guarani, Kongo from Koongo, Fulah from Pulaar/Adamawa Fulfulde)
            for m in sorted(macro_members, key=lambda m: -(recs.get(m, {}).get("total_population") or 0)):
                gc = recs.get(m, {}).get("glottocode") or iso_gc.get(recs.get(m, {}).get("iso_639_3_code") or "")
                level = levels.get(m) or (glotto.get(gc) or ("", ""))[0]
                if level:
                    source = "member"
                    break
        if level == "extinct" and lang["speakers"]:
            level, new_source = recorded_speakers(level, glotto.get(lang.get("glottocode")), lang)
            source = new_source or source
        add_endangerment(lang, level)
        if lang["endangerment"] or lang["extinct"]:
            lang["endangerment_source"] = source
        if code in qq:
            add_qq(lang, qq[code], code in held)
            if lang.get("script_source") == "qq":
                src["scripts"] = ["qq"]
        lang["fact_sources"] = {k: v for k, v in src.items() if v and lang[k]}
        lang["alt_names"] = alt_names(code, lang["name"], recs, members.get(code, []))
        langs.append(lang)
    DATA.mkdir(exist_ok=True)
    (DATA / "languages.json").write_text(json.dumps(langs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote {len(langs)} languages to data/languages.json")


if __name__ == "__main__":
    main()
