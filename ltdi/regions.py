"""World regions: the UN M49 system (statistical regions, their sub-regions and, for Africa and Latin America,
intermediate regions), with everyday names: South Asia for M49's Southern Asia, West Africa for Western Africa.

config/m49_regions.csv lists them in display order with each one's parent. A country's place comes from
LinguaMeta's table of M49 codes (backbone._locales: its region, and its sub-region or intermediate region);
a country belongs to that region and every region above it.
"""
from __future__ import annotations

import csv
from functools import cache

from . import CONFIG

# Names the site used before M49 (still in older data and links): what each means now
LEGACY = {"South Asia": ["South Asia"], "Rest of Asia": ["Central Asia", "East Asia", "Southeast Asia", "West Asia"]}


@cache
def table() -> list[dict]:
    with (CONFIG / "m49_regions.csv").open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


@cache
def by_code() -> dict[str, dict]:
    return {r["code"]: r for r in table()}


@cache
def by_name() -> dict[str, dict]:
    return {r["name"]: r for r in table()}


def lineage(code: str | None) -> list[str]:
    """A region's name and every region above it, most specific first."""
    out, seen = [], set()
    while code and code in by_code() and code not in seen:
        seen.add(code)
        out.append(by_code()[code]["name"])
        code = by_code()[code]["parent"]
    return out


def top(name: str | None) -> str | None:
    """The statistical region (Africa, Americas, Asia, Europe, Oceania) a region name is in; older names too."""
    if not name:
        return None
    if name == "Rest of Asia":
        return "Asia"
    r = by_name().get(name)
    return lineage(r["code"])[-1] if r else None


@cache
def country_leaf() -> dict[str, str]:
    """ISO 3166 code (lower case) -> the most specific M49 region code LinguaMeta gives it."""
    from .backbone import _locales
    out = {}
    for c, v in _locales().items():
        code = v.get("subregion") or v.get("region_code")
        if code in by_code() and len(c) == 2:
            out[c] = code
    out.setdefault("xk", "039")  # Kosovo: census figures only, not in LinguaMeta's table (Southern Europe, as Serbia)
    return out


def country_regions(c: str) -> list[str]:
    """Every region a country is in, most specific first: ["West Africa", "Sub-Saharan Africa", "Africa"]."""
    return lineage(country_leaf().get(c))
