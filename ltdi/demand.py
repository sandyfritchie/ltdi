"""Official status and literacy by country, from Unicode CLDR's territory data (the pinned release).

Official languages carry public-sector demand: government services, courts and schools need them.
CLDR records, for each country, the languages spoken there with their share of the population, and
marks those with official status:

  official             official throughout the country
  de_facto_official    used as official without a legal declaration
  official_regional    official in a region of the country

It also gives each country's adult literacy rate, and for some languages their literacy rate there.
CLDR's codes (yo, pa_Arab, zh_Hant) are resolved to LTDI languages through the crosswalk."""

from __future__ import annotations

from functools import lru_cache

from .crosswalk import to_ltdi
from .http import fetch_json

TERRITORY_INFO = ("https://raw.githubusercontent.com/unicode-org/cldr-json/7d2b9cb11cec08f4d333ad73209deb3df0711c3b/"
                  "cldr-json/cldr-core/supplemental/territoryInfo.json")
STATUS = {"official": "o", "de_facto_official": "d", "official_regional": "r"}
STATUS_LABEL = {"o": "official", "d": "official in practice", "r": "official in a region"}

# Where a country's own law gives a status CLDR doesn't record: (language, country) -> (status, source).
# Each one cites the law; CLDR's data is used everywhere else.
OVERRIDES = {
    # "The business of the National Assembly shall be conducted in English, and in Hausa, Ibo and Yoruba
    # when adequate arrangements have been made therefor." CLDR marks Yoruba official, not Hausa or Igbo.
    ("ha", "ng"): ("o", "Constitution of the Federal Republic of Nigeria 1999, section 55"),
    ("ig", "ng"): ("o", "Constitution of the Federal Republic of Nigeria 1999, section 55"),
    # CLDR assigns Afghanistan's official status to Persian (fa) rather than Dari (prs).
    ("prs", "af"): ("o", "Constitution of Afghanistan 2004, article 16"),
    # Oromo and Afar are official regional languages and federal working languages of Ethiopia (2020).
    ("om", "et"): ("o", "Ethiopia Council of Ministers federal working language resolution (2020); Oromia Constitution"),
    ("aa", "et"): ("o", "Ethiopia Council of Ministers federal working language resolution (2020); Afar Constitution"),
    # Seychellois Creole is one of Seychelles' three national/official languages alongside English and French.
    ("crs", "sc"): ("o", "Constitution of the Republic of Seychelles 1993, article 4"),
    # Cook Islands Maori is an official language of the Cook Islands alongside English.
    ("rar", "ck"): ("o", "Te Reo Maori Act 2003 (Cook Islands)"),
    # Mali (2023) and Burkina Faso (2023 amendment) made French a working language, not an official one. Burkina
    # Faso's national languages become official only once a law names them, which none has yet.
    ("fr", "ml"): (None, "Constitution of the Republic of Mali 2023, article 31"),
    ("fr", "bf"): (None, "Constitution of Burkina Faso (amended 30 December 2023), article 35"),
    # Somali and Tigrinya became federal working languages with Oromo and Afar (2020).
    ("so", "et"): ("o", "Ethiopia Council of Ministers federal working language resolution (2020); Somali Region Constitution"),
    ("ti", "et"): ("o", "Ethiopia Council of Ministers federal working language resolution (2020); Tigray Constitution"),
    # CLDR gives Montenegro's official status to Serbian; the constitution names Montenegrin.
    # Hong Kong's official Chinese is Cantonese in speech ("biliterate and trilingual"), as Macao's is
    ("yue", "hk"): ("o", "Basic Law of Hong Kong 1990, article 9"),
    ("cnr", "me"): ("o", "Constitution of Montenegro 2007, article 13"),
    ("sw", "rw"): ("o", "Organic Law N° 02/2017/OL of 20/04/2017 establishing Kiswahili as an official language (Rwanda)"),
}
# Languages a constitution makes official, which CLDR doesn't list (Mali's from its 1996 law on national languages)
CONSTITUTIONS = {
    "bo": ("Constitution of the Plurinational State of Bolivia 2009, article 5",
           "aro ay brg caz cav cyb cao cas cax ese gn psm gyr ito lec caw mpd rey ign trn ite mzp pcp puq qu srq tna tpj "
           "tno cap mtp yaa yuq yuz ayo"),
    "zw": ("Constitution of Zimbabwe 2013, section 6", "bwg ny kck hio nmq ndc nd sn st toi ts tn ve xh"),
    "ml": ("Constitution of the Republic of Mali 2023, article 31; Loi n° 96-049 (1996)",
           "bm bmq bze boo boz bzx dts ff mey kao emk mlq mwk myk ses khq snk shz taq"),
}
for _cc, (_why, _codes) in CONSTITUTIONS.items():
    for _code in _codes.split():
        OVERRIDES.setdefault((_code, _cc), ("o", _why))


@lru_cache(maxsize=1)
def _territories() -> dict:
    return fetch_json(TERRITORY_INFO)["supplemental"]["territoryInfo"]


def country_literacy() -> dict[str, float]:
    """{country (lower case): adult literacy, %}"""
    return {cc.lower(): float(t["_literacyPercent"]) for cc, t in _territories().items()
            if len(cc) == 2 and "_literacyPercent" in t}


def official() -> dict[str, dict[str, str]]:
    """{language: {country: o, d or r}}, the strongest status where CLDR lists several forms (yo, yo_Arab)."""
    out: dict[str, dict[str, str]] = {}
    rank = {"o": 3, "d": 2, "r": 1}
    for cc, t in _territories().items():
        if len(cc) != 2:
            continue
        for lang, v in (t.get("languagePopulation") or {}).items():
            s = STATUS.get(v.get("_officialStatus"))
            code = to_ltdi(lang.replace("_", "-"))
            if s and code:
                cur = out.setdefault(code, {}).get(cc.lower())
                if not cur or rank[s] > rank[cur]:
                    out[code][cc.lower()] = s
    for (code, cc), (s, _) in OVERRIDES.items():
        if s:
            out.setdefault(code, {})[cc] = s
        else:  # no longer official
            out.get(code, {}).pop(cc, None)
    return {code: cs for code, cs in out.items() if cs}


def language_literacy() -> dict[str, dict[str, float]]:
    """{language: {country: literacy in that language, %}} where CLDR gives one."""
    out: dict[str, dict[str, float]] = {}
    for cc, t in _territories().items():
        for lang, v in (t.get("languagePopulation") or {}).items():
            code = to_ltdi(lang.replace("_", "-"))
            if code and "_literacyPercent" in v and len(cc) == 2:
                out.setdefault(code, {})[cc.lower()] = float(v["_literacyPercent"])
    return out
