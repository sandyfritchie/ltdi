"""Configuration: config/methodology.toml (weights, goalposts) plus config/services.csv
(which services count for each technology, with their names, providers and depth) and
config/quality.csv (published quality figures: one row per service and test set)."""

from __future__ import annotations

import csv
import tomllib
from functools import lru_cache

from . import CONFIG


# a service's main quality figure, under the names the score and the site know its fields by
QUALITY_FIELDS = {"quality": "indicator", "quality_poor": "poor", "quality_good": "good", "quality_year": "year",
                  "quality_by": "by", "test_set": "test_set", "test_size": "test_size", "test_public": "test_public",
                  "scored": "scored"}

# technologies whose services are discounted by measured quality (ltdi/quality.py: TEST_SETS)
QUALITY_SCORED = ("mt", "speech_input", "ocr")


@lru_cache
def quality_measures() -> tuple[dict, ...]:
    """config/quality.csv: every published quality figure, one row per service and test set."""
    with (CONFIG / "quality.csv").open(encoding="utf-8") as f:
        return tuple(csv.DictReader(f))


@lru_cache
def services() -> tuple[dict, ...]:
    """config/services.csv, each service with its main quality figure (blank where it has none)."""
    main = {m["service"]: m for m in quality_measures() if m["main"] == "yes"}
    with (CONFIG / "services.csv").open(encoding="utf-8") as f:
        return tuple({**r, **{k: main.get(r["id"], {}).get(v, "") for k, v in QUALITY_FIELDS.items()}}
                     for r in csv.DictReader(f))


def counted_source(m: dict, cfg: dict) -> bool:
    """Whether a published figure can change scores: measured independently of the service's maker, in the last
    quality_max_age years ([dimensions.tech]), and not marked scored=no (shown on language pages only).
    m: a row of quality.csv, or a service (whose fields for it start quality_)."""
    by, year = m.get("by", m.get("quality_by")), m.get("year", m.get("quality_year"))
    max_age = cfg["dimensions"]["tech"].get("quality_max_age")
    return by == "independent" and m.get("scored") != "no" and (
        not max_age or not year or int(year) >= int(cfg["meta"]["edition"][:4]) - max_age)


@lru_cache
def load_config() -> dict:
    """methodology.toml, with each technology's services filled in from services.csv:
    consumer, open and measured lists, depth specs, which service each depth describes, and the
    quality measure (if any) that discounts each service.
    Cached: treat the result as read-only."""
    with (CONFIG / "methodology.toml").open("rb") as f:
        cfg = tomllib.load(f)
    techs = cfg["dimensions"]["tech"]["technologies"]
    for t in techs.values():
        t.update(consumer=[], regional=[], open=[], depth={}, depth_owner={}, quality={})
    num = lambda x: float(x) if "." in x else int(x)
    counted = lambda sv: counted_source(sv, cfg)
    for sv in services():
        t = techs[sv["technology"]]
        if sv["role"] == "measured":
            if counted(sv):
                t.setdefault("measured", {})[sv["id"]] = {"min": num(sv["depth_min"]), "max": num(sv["depth_max"])}
        else:
            t[sv["role"]].append(sv["id"])
            if sv.get("api") == "yes":  # sold to developers, not used by people directly: counts in the share, not the cap
                t.setdefault("api", []).append(sv["id"])
        if sv["depth"]:
            spec = num(sv["depth_max"]) if not sv["depth_min"] else {"min": num(sv["depth_min"]), "max": num(sv["depth_max"])}
            t["depth"][sv["depth"]] = spec
            t["depth_owner"][sv["depth"]] = sv["id"] if sv["depth_scope"] == "service" else None
        if sv["technology"] in QUALITY_SCORED and sv["role"] != "measured":  # the level quality.counted() works out
            t["quality"][sv["id"]] = {"indicator": f"{sv['id']}_quality", "poor": 0, "good": 1}
    for t in techs.values():
        for k in ("score_cap", "api_weight"):
            if k in cfg["dimensions"]["tech"]:
                t.setdefault(k, cfg["dimensions"]["tech"][k])
        if not t["regional"]:
            del t["regional"]
        if not t["depth"]:
            del t["depth"]
        if not t["quality"]:
            del t["quality"]
    return cfg


