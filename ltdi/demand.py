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
    # Mali (2023 Constitution, art. 31) and Burkina Faso (2023 Constitutional amendment) made national languages official.
    ("bm", "ml"): ("o", "Constitution of the Republic of Mali 2023, article 31"),
    ("mos", "bf"): ("o", "Constitution of Burkina Faso (amended December 2023), article 35"),
    # Somali and Tigrinya became federal working languages with Oromo and Afar (2020).
    ("so", "et"): ("o", "Ethiopia Council of Ministers federal working language resolution (2020); Somali Region Constitution"),
    ("ti", "et"): ("o", "Ethiopia Council of Ministers federal working language resolution (2020); Tigray Constitution"),
    # CLDR gives Montenegro's official status to Serbian; the constitution names Montenegrin.
    ("cnr", "me"): ("o", "Constitution of Montenegro 2007, article 13"),
    ("sw", "rw"): ("o", "Organic Law N° 02/2017/OL of 20/04/2017 establishing Kiswahili as an official language (Rwanda)"),
}
OVERRIDE_URL = "https://nigeriareposit.nln.gov.ng/handle/20.500.14186/466"  # National Library of Nigeria's copy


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
        out.setdefault(code, {})[cc] = s
    return out


def language_literacy() -> dict[str, dict[str, float]]:
    """{language: {country: literacy in that language, %}} where CLDR gives one."""
    out: dict[str, dict[str, float]] = {}
    for cc, t in _territories().items():
        for lang, v in (t.get("languagePopulation") or {}).items():
            code = to_ltdi(lang.replace("_", "-"))
            if code and "_literacyPercent" in v and len(cc) == 2:
                out.setdefault(code, {})[cc.lower()] = float(v["_literacyPercent"])
    return out
