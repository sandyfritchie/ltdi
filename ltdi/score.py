"""Scoring engine: records + methodology config -> per-language indices.

Run:  python -m ltdi.score
Reads data/records/*.csv and data/manual/*.csv, writes data/scores.json.
"""

from __future__ import annotations

import dataclasses
import json
import math
import re
from collections import Counter, defaultdict

from . import CONFIG, DATA, read_csv
from .config import load_config, services
from .edition import write_edition
from .opportunities import RULES, TEAMS, TYPES, explain, find, rank, reach_by_country, resources, starter_kit
from .quality import counted, labels as labels_of, shown
from .records import Record, read_dir


def normalise(value: float, spec: dict) -> float:
    scale = spec.get("scale", "linear")
    if scale == "bool":
        return 1.0 if value else 0.0
    lo, hi = float(spec["min"]), float(spec["max"])
    if scale == "log":
        v, lo, hi = math.log10(max(value, 0) + 1), math.log10(lo + 1), math.log10(hi + 1)
    else:
        v = value
    if hi == lo:  # a goalpost with no range: reached or not
        return 1.0 if v >= hi else 0.0
    return min(1.0, max(0.0, (v - lo) / (hi - lo)))


ANY = 0.25  # credit for any availability; the rest is shared across the services checked


def _depth_value(value: float, spec) -> float:
    if isinstance(spec, dict):  # {min, max}; max < min inverts the scale (e.g. error rates)
        return normalise(value, {"scale": "linear", **spec})
    return min(1.0, value / spec)  # a plain number is the maximum count


def owner(ind: str, tech: dict) -> str | None:
    """The service a depth indicator describes (services.csv), or None if it describes the technology."""
    if "depth_owner" in tech:
        return tech["depth_owner"].get(ind)
    services = tech.get("consumer", []) + tech.get("open", [])  # tests pass bare specs: match by name
    return max((sv for sv in services if ind.startswith(sv + "_")), key=len, default=None)


def credit(facts: dict[str, Record], tech: dict, service: str) -> float:
    """How fully one service supports the language: 0 if not at all, 1 if fully.

    A service with depth indicators (features, voice types, translation levels) earns
    half for offering the language and half for the depth it offers, so offering a
    language always counts, however little depth the service has.
    """
    if not (service in facts and facts[service].value):
        return 0.0
    vals = [_depth_value(facts[i].value, spec) for i, spec in tech.get("depth", {}).items()
            if i in facts and owner(i, tech) == service]
    base = 0.5 + 0.5 * math.fsum(vals) / len(vals) if vals else 1.0
    return base * quality_factor(facts, tech, service)


QUALITY_FLOOR = 0.5  # a service measured as poor still counts this much: it is there, and may improve


def quality_factor(facts: dict[str, Record], tech: dict, service: str) -> float:
    """How much a service counts given its published quality for the language: 1 if unmeasured or good,
    down to QUALITY_FLOOR at or below the poor mark (its level from 0 to 1, worked out by quality.counted()).
    An unmeasured service keeps full credit, so being measured never helps a language's rivals."""
    spec = tech.get("quality", {}).get(service)
    f = facts.get(spec["indicator"]) if spec else None
    if not f or f.value is None:
        return 1.0
    q = normalise(f.value, {"scale": "linear", "min": spec["poor"], "max": spec["good"]})
    return QUALITY_FLOOR + (1 - QUALITY_FLOOR) * q


def stated(facts: dict[str, Record], tech: dict, ids: list[str]) -> list[str]:
    """The services whose lists say whether they offer the language. A list that only says what a service
    offers (listed_only in methodology.toml: an app's language setting, the languages its interface is
    translated into) counts where it names the language and is left out where it doesn't, since a
    language missing from it may still be supported."""
    lo = tech.get("listed_only", ())
    return [i for i in ids if i not in lo or (i in facts and facts[i].value)]


def presence(facts: dict[str, Record], tech: dict, ids: list[str], regional: list[str] | None = None) -> float:
    """0.25 for being offered at all, plus 0.75 x how many services offer it, up to score_cap.

    A count, not a share of the services tracked, so tracking another service can only raise a score (where a
    technology has fewer apps than score_cap, its apps are the cap, so there a new app raises the bar). Each
    service counts its credit: an app or device in full, a developer API (api in services.csv) at api_weight,
    since people can't use one directly. A company's list counts as an app where its own products use it
    (Google's and Microsoft's speech lists). Offered by score_cap services' worth, a language scores 1: its
    speakers have a choice. The cap is never more than the technology's apps, so apps alone can reach it.

    Regional providers (Yandex, Baidu, Sarvam, Bhashini, Sunbird, Intron...) count together as one more service,
    with the best of their credits."""
    api, weight = set(tech.get("api", ())), tech.get("api_weight", 1.0)
    w = lambda i: weight if i in api else 1.0
    got = [c * w(i) for i in ids if (c := credit(facts, tech, i))]
    best = max((credit(facts, tech, i) * w(i) for i in regional or []), default=0.0)
    if best:
        got.append(best)
    if not got:
        return 0.0
    apps = sum(1 for i in ids if i not in api) + any(i not in api for i in regional or [])
    cap = min(tech.get("score_cap", 5), apps or 1)
    return round(ANY + (1 - ANY) * min(math.fsum(got), cap) / cap, 3)


def tier(facts: dict[str, Record], tech: dict) -> float | None:
    """Presence score for a technology (see methodology.toml); None if nothing was collected.

    Commercial services count up to score_cap, each weighted by its own depth (see presence). Without any,
    an open model alone scores the base 0.25. A technology with no commercial sources
    counts its open tools instead; one marked any_tool scores 1 when any tracked tool offers the
    language. LLMs combine product
    availability with measured benchmark results (see tech_score).
    """
    consumer, open_, regional = tech.get("consumer", []), tech.get("open", []), tech.get("regional", [])
    if not any(i in facts for i in consumer + open_ + regional):
        return None
    if tech.get("any_tool"):  # presence alone: any tracked tool, open or commercial (language identification)
        return 1.0 if any(_on(facts.get(i)) for i in consumer + open_ + regional) else 0.0
    if not consumer:
        return presence(facts, tech, open_)
    p = presence(facts, tech, consumer, regional)
    offered = [i for i in open_ if i in facts and facts[i].value]
    if p == 0 and offered:  # an open model alone: the base credit, discounted by its measured quality
        return round(ANY * max(quality_factor(facts, tech, i) for i in offered), 3)
    return p


def measured(facts: dict[str, Record], tech: dict, listed: bool = True) -> float | None:
    """Mean of the measured benchmark results, each scaled between its min and max. For a language no app
    lists, a result below its min doesn't count where the technology says so (offered_from_min): a poor
    score doesn't show the models handle the language."""
    low = set(tech.get("offered_from_min", ())) if not listed else set()
    vals = [normalise(facts[i].value, {"scale": "linear", **spec})
            for i, spec in tech.get("measured", {}).items()
            if i in facts and not (i in low and (facts[i].value or 0) < spec["min"])]
    return round(math.fsum(vals) / len(vals), 3) if vals else None


def depth(facts: dict[str, Record], tech: dict) -> float | None:
    """Mean of the depth indicators that describe the technology rather than one service
    (e.g. a published error rate); None if there are none."""
    vals = [_depth_value(facts[i].value, spec) for i, spec in tech.get("depth", {}).items()
            if i in facts and owner(i, tech) is None]
    return math.fsum(vals) / len(vals) if vals else None


def indicator_level(facts: dict[str, Record], tech: dict) -> float | None:
    """The level of a technology one measure stands for, raised to [also] level where its other source has the
    language (locale data: SIL's SLDR, below CLDR's basic level); None if neither was collected."""
    f, also = facts.get(tech["indicator"]), tech.get("also")
    v = None if f is None else f.value
    if also and _on(facts.get(also["indicator"])):
        v = max(v or 0, also["level"])
    return v


def tech_score(facts: dict[str, Record], tech: dict) -> float | None:
    if "indicator" in tech:  # one measure stands for the technology (locale data: CLDR's coverage level)
        v = indicator_level(facts, tech)
        return None if v is None else round(normalise(v, {"scale": "linear", **tech}), 3)
    t = tier(facts, tech) if tech.get("consumer") or tech.get("open") else None
    if "measured" in tech:
        # LLMs: availability in the official app language lists, discounted by measured benchmark quality
        # like any other service (down to QUALITY_FLOOR); unmeasured counts in full, so a result
        # can lower a listed language's score but never raise it. A language the apps don't list but a
        # benchmark has measured counts as offered at the base level: the models do handle it.
        m = measured(facts, tech, listed=bool(t))
        if m is None:
            return t
        avail = t if t else ANY
        return round(avail * (QUALITY_FLOOR + (1 - QUALITY_FLOOR) * m), 3)
    if t is None or t == 0:
        return t
    d = depth(facts, tech)
    return t if d is None else round((t + d) / 2, 3)


def weighted_mean(parts: list[tuple[float, float]]) -> float:
    total = math.fsum(w for _, w in parts)
    return math.fsum(v * w for v, w in parts) / total if total else 0.0


def _on(f: Record | None) -> bool:
    """Whether a service fact means the language is offered (a benchmark counts when it has a result)."""
    return bool(f) and (f.unit != "bool" or bool(f.value))


def coverage(facts: dict[str, Record], cfg: dict, ltdi: float | None = None) -> dict:
    """Summaries the site needs for every language without loading its facts:
    levels  per technology: full (at least half the services, or at least [dimensions.tech] full_min of them),
            part, open (open model only), none
    gaps    main technologies (and any marked gap = true) no commercial service offers: open (open model
            or benchmark only) or none
    offers  ids of the services and benchmarks that cover the language
    under   per technology, why it's underrepresented: a (not widely available), d (its open data is scarce),
            q (the best quality measured for a commercial service is Low), or w (well served): widely
            available, no Low quality (quality_min), and either an LTDI of at least [dimensions.tech] served_min
            (a little above where Medium starts), whatever its open data, or enough open data (well_served)
    tested  technologies no commercial service lists the language for, though an independent test shows a
            commercial one handles it (shown_by in methodology.toml): a label, not part of the score"""
    levels, gaps, under, tested = {}, {}, {}, []
    tech_cfg = cfg["dimensions"]["tech"]
    for name, t in cfg["dimensions"]["tech"]["technologies"].items():
        if "indicator" in t:  # locale data: modern coverage is full, basic or moderate part
            v = indicator_level(facts, t) or 0
            levels[name] = "full" if v >= t["max"] else "part" if v > t["min"] else "none"
            continue
        cons, opn, meas = t.get("consumer", []), t.get("open", []), list(t.get("measured", {}))
        reg = t.get("regional", [])
        if t.get("any_tool"):  # presence alone (language identification): any tracked tool covers it in full
            on = any(_on(facts.get(i)) for i in cons + opn + reg)
            levels[name], under[name] = ("full", "w") if on else ("none", "a")
            if not on and (not t.get("secondary") or t.get("gap")):
                gaps[name] = "none"
            continue
        src = stated(facts, t, cons or opn)
        r = int(any(facts.get(i) and facts[i].value for i in reg))  # regional providers: one more service, when present
        n = sum(1 for i in src if facts.get(i) and facts[i].value) + r
        full_min = cfg["dimensions"]["tech"].get("full_min") or math.inf
        levels[name] = "full" if n and (n / (len(src) + r) >= 0.5 or n >= full_min) else "part" if n else \
            "open" if cons and any(facts.get(i) and facts[i].value for i in opn) else "none"
        if (not t.get("secondary") or t.get("gap")) and not any(_on(facts.get(i)) for i in cons + reg):
            gaps[name] = "open" if any(_on(facts.get(i)) for i in opn + meas) else "none"
        shown = t.get("shown_by")
        if shown and levels[name] in ("open", "none") and shown["indicator"] in facts and facts[shown["indicator"]].value >= shown["min"]:
            tested.append(name)
        need = (tech_cfg.get("well_served") or {}).get(name)
        published = [quality_factor(facts, t, i) for i in cons + reg
                     if _on(facts.get(i)) and i in t.get("quality", {}) and t["quality"][i]["indicator"] in facts]
        scarce = need and (facts[need["indicator"]].value if need["indicator"] in facts else 0) < need["min"]
        poor = published and max(published) < tech_cfg.get("quality_min", 0)
        attention = ltdi is not None and ltdi >= tech_cfg.get("served_min", math.inf)
        under[name] = ("a" if levels[name] != "full"
                       else "d" if scarce and not attention
                       else "q" if poor
                       else "w")
    for name in cfg["dimensions"]["tech"]["technologies"]:
        under.setdefault(name, "w" if levels.get(name) == "full" else "a")
    offers = [sv["id"] for sv in services() if _on(facts.get(sv["id"]))]
    return {"levels": levels, "gaps": gaps, "offers": offers, "under": under, "tested": tested}


def evidence(facts: dict[str, Record], cfg: dict) -> dict:
    """What the technology score rests on: how many of its values are measured quality (benchmarks,
    error rates, translation scores) and how many are entries in a service's language list, with the
    year of the oldest measurement (from its source's name, where it gives one)."""
    measured, years, listed = 0, [], 0
    for t in cfg["dimensions"]["tech"]["technologies"].values():
        for i in (*t.get("measured", {}), *(q["indicator"] for q in t.get("quality", {}).values())):
            f = facts.get(i)
            if f is None or (f.unit == "% WER" and f.value >= 100):  # 100% WER: no published rate
                continue
            measured += 1
            y = re.search(r"((?:19|20)\d\d)\)?$", f.source or "")
            if y:
                years.append(int(y.group(1)))
        listed += sum(1 for i in (*t.get("consumer", []), *t.get("regional", []), *t.get("open", []))
                      if facts.get(i) is not None and facts[i].unit == "bool" and facts[i].value)
    return {"measured": measured, "listed": listed, "oldest": min(years) if years else None}


def score_language(facts: dict[str, Record], cfg: dict) -> dict:
    floor = cfg["meta"]["floor"]
    dims, missing = {}, []

    for key in (k for k, d in cfg["dimensions"].items() if "indicators" in d):
        d = cfg["dimensions"][key]
        parts, detail = [], {}
        for ind, spec in d["indicators"].items():
            if ind not in facts:
                missing.append(ind)
                continue
            n = normalise(facts[ind].value, spec)
            if spec.get("narrowed_by") in facts:  # e.g. web text mostly from Bible sites counts down to half
                share = min(1.0, max(0.0, facts[spec["narrowed_by"]].value))
                n *= 1 - (1 - spec.get("narrow_floor", 0.5)) * share
            parts.append((n, spec["weight"]))
            detail[ind] = round(n, 3)
        dims[key] = {"score": weighted_mean(parts), "indicators": detail}
        trace = math.fsum(normalise(facts[i].value, s) * s["weight"] for i, s in d.get("traces", {}).items() if i in facts)
        if trace:
            dims[key]["trace"] = round(trace, 4)

    t = cfg["dimensions"]["tech"]
    parts, detail = [], {}
    for name, tech in t["technologies"].items():
        s = tech_score(facts, tech)
        if s is None:
            missing.append(name)
            continue
        parts.append((s, tech["weight"]))
        detail[name] = s
    dims["tech"] = {"score": weighted_mean(parts), "indicators": detail}

    for d in dims.values():
        d["raw"] = round(d["score"], 4)
        d["score"] = round(max(floor, d["score"]), 4)
    ltdi = math.prod(d["score"] for d in dims.values()) ** (1 / len(dims))
    return {"ltdi": round(ltdi, 4), "dimensions": dims, "missing": missing}


def written_standards() -> dict[str, str]:
    """Spoken variety -> the language its speakers write (config/written_standards.csv)."""
    return {r["code"]: r["standard"] for r in read_csv(CONFIG / "written_standards.csv")}


def shares_written_form() -> set[str]:
    """Varieties whose written form is the standard itself (Dari's is Persian as written in
    Afghanistan), so sources label their text with the standard's code: these are scored and ranked with
    the standard's written resources as their own, and have no separate "through" score."""
    return {r["code"] for r in read_csv(CONFIG / "written_standards.csv") if (r.get("shares_written_form") or "").strip() == "yes"}


def inherited(cfg: dict) -> set[str]:
    """Indicators a spoken variety takes from its written standard: writing, written data, and every
    service and measure of the written-language technologies."""
    spec = cfg.get("written_standard", {})
    inds = set(spec.get("data", []))
    for t in spec.get("technologies", []):
        tech = cfg["dimensions"]["tech"]["technologies"][t]
        inds |= set(tech.get("consumer", [])) | set(tech.get("regional", [])) | set(tech.get("open", [])) \
            | set(tech.get("measured", {})) \
            | set(tech.get("depth", {})) | {q["indicator"] for q in tech.get("quality", {}).values()} \
            | ({tech["indicator"]} if "indicator" in tech else set()) \
            | ({tech["also"]["indicator"]} if "also" in tech else set())
    return inds


def inherit_written(by_lang: dict[str, dict[str, Record]], names: dict[str, str], cfg: dict) -> None:
    """Give each spoken variety its written standard's value for the written-language indicators,
    where that is higher than its own, with a note saying so."""
    inds = inherited(cfg)
    for code, std in written_standards().items():
        if code not in names or std not in by_lang:
            continue
        own = by_lang.setdefault(code, {})
        for ind in sorted(inds):  # sorted, so the output is the same on every run
            f = by_lang[std].get(ind)
            if f and f.value and (ind not in own or own[ind].value < f.value):
                note = f"Counted from {names[std]}" + (f". {f.note}" if f.note else "")
                own[ind] = dataclasses.replace(f, language=code, note=note)
                for spec in cfg["dimensions"]["data"]["indicators"].values():
                    narrow = spec.get("narrowed_by")
                    if narrow and spec is cfg["dimensions"]["data"]["indicators"].get(ind):
                        # the narrowing share goes with the count it describes
                        if narrow in by_lang[std]:
                            own[narrow] = dataclasses.replace(by_lang[std][narrow], language=code)
                        else:
                            own.pop(narrow, None)


def tier_of(ltdi: float, facts: dict[str, Record], dims: dict, cfg: dict) -> str:
    """Tier key ([tiers] in the methodology): score cut-offs for the top tiers; below them, stages by
    what's recorded for the language: a commercial or regional service, keyboard layouts only, open
    tools only, data only, or nothing."""
    t = cfg["tiers"]
    for key, _, cut in t["cutoffs"]:
        if ltdi >= cut:
            return key
    techs = cfg["dimensions"]["tech"]["technologies"].values()
    # Commercial: one commercial or regional service in a main technology other than keyboards (speech,
    # translation, LLMs...), or two services anywhere, so one OCR engine or interface list alone doesn't
    # make a language commercial. Keyboard only: keyboard layouts (Gboard, SwiftKey) and nothing else.
    tech = cfg["dimensions"]["tech"]["technologies"]
    listed = [(k, not x.get("secondary")) for k, x in tech.items() for i in x.get("consumer", []) + x.get("regional", [])
              if _on(facts.get(i)) and facts[i].unit == "bool"]
    if any(main and k != "keyboard" for k, main in listed) or (len(listed) >= 2 and any(k != "keyboard" for k, _ in listed)):
        return "lc"
    if listed:
        return "lk"
    if any(_on(facts.get(i)) and facts[i].unit == "bool" for x in techs for i in x.get("open", [])):
        return "lo"
    # locale data (CLDR's or SIL's) is data software builds on, not a technology people use
    loc = tech.get("locale", {})
    locale = [loc.get("indicator"), (loc.get("also") or {}).get("indicator")]
    if dims["data"].get("raw", dims["data"]["score"]) > 0 or dims["data"].get("trace") or any(facts.get(i) and facts[i].value for i in locale if i):
        return "ld"
    return "ln"


def rank_key(r: dict) -> tuple[float, float]:
    """What a language is ranked by: its LTDI, then, among languages the floor puts level, the mean of
    its unfloored dimension scores, so any language with something recorded ranks above every language
    with nothing. Where every dimension is under the floor, data too slight to score (traces) counts too."""
    dims = r.get("dimensions", {}).values()
    raw = [d.get("raw", d["score"]) for d in dims]
    if all(d.get("raw", d["score"]) < d["score"] for d in dims):
        raw = [x + d.get("trace", 0) for x, d in zip(raw, dims)]
    return round(r["ltdi"], 9), round(math.fsum(raw) / len(raw), 9) if raw else 0.0


def assign_ranks(results: list[dict]) -> None:
    """Competition ranks over living languages: equal keys (rank_key) share a rank (1, 2, 2, 4), and
    "tied" is how many others share it; within a tie the order is by name. Extinct languages are outside
    the ranking (rank None). Sorts results in place."""
    results.sort(key=lambda r: (*(-v for v in rank_key(r)), r["name"].lower(), r["code"]))
    ranked = [r for r in results if not r.get("extinct")]
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for r in ranked:
        groups[rank_key(r)].append(r)
    position = 1
    for key in sorted(groups, reverse=True):
        for r in groups[key]:
            r["rank"], r["tied"] = position, len(groups[key]) - 1
        position += len(groups[key])
    for r in results:
        r.setdefault("rank", None)  # extinct: outside the ranking
        r.setdefault("tied", 0)


def stale_quality(cfg: dict) -> set[str]:
    """Published quality figures older than [dimensions.tech] quality_max_age years (quality.csv
    year): left out of the scores and the site."""
    max_age = cfg["dimensions"]["tech"].get("quality_max_age")
    year = int(cfg["meta"]["edition"][:4])
    return {sv["quality"] or sv["id"] for sv in services()
            if max_age and sv.get("quality_year") and int(sv["quality_year"]) < year - max_age
            and (sv.get("quality") or sv["role"] == "measured")}


SCORED_LEXICON = 1000  # words: the score counts none below this (methodology.toml, lexicon_panlex min)


def fill_from_members(by_lang: dict[str, dict[str, Record]], langs: list[dict], macros: list[str]) -> int:
    """[macrolanguage] fill_from_members: an indicator a macrolanguage has no value for, or 0, takes its most-spoken
    member's that has one (Pashto's web text is recorded under Southern Pashto). Returns how many it filled."""
    info = {l["code"]: l for l in langs}
    n = 0
    for l in langs:
        if l["code"] not in macros:
            continue
        members = sorted((m for m in l.get("members") or [] if m in by_lang),
                         key=lambda m: -(info.get(m, {}).get("speakers") or 0))
        own = by_lang.setdefault(l["code"], {})
        def take(ind: str, r: Record, m: str) -> None:
            name = info.get(m, {}).get("name", m)
            own[ind] = dataclasses.replace(r, language=l["code"],
                                           note=f"{name}'s figure. {r.note}".strip() if r.note else f"{name}'s figure.")
        for m in members:
            for ind, r in by_lang[m].items():
                # a 0 is replaced only where more is better: not an error rate, nor a share such as the Bible's
                # part of web text, which goes with the web text it describes
                lower = r.unit == "share" or ind.endswith(("_err", "_wer"))
                # nor does a short word list, which scores nothing, keep out a member's dictionary
                least = SCORED_LEXICON if ind == "lexicon_panlex" else 0
                if ind not in own or (own[ind].value == 0 and r.value > 0 and not lower) or own[ind].value < least <= r.value:
                    take(ind, r, m)
                    n += 1
                    if ind == "web_text_words" and "web_text_bible_share" in by_lang[m]:
                        take("web_text_bible_share", by_lang[m]["web_text_bible_share"], m)
    return n


def _data(name: str, default):
    return json.loads((DATA / name).read_text(encoding="utf-8")) if (DATA / name).exists() else default


def country_values() -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = defaultdict(dict)
    if (DATA / "countries.csv").exists():
        for row in read_csv(DATA / "countries.csv"):
            out[row["country"]][row["indicator"]] = float(row["value"])
    return out


def load_facts(langs: list[dict], cfg: dict) -> dict[str, dict[str, Record]]:
    """{language: {indicator: record}} from data/records and data/manual, leaving out quality figures too old to count."""
    codes = [l["code"] for l in langs]
    stale = stale_quality(cfg)
    records = [r for r in read_dir(DATA / "records", codes) + read_dir(DATA / "manual", codes) if r.indicator not in stale]
    by_lang: dict[str, dict[str, Record]] = defaultdict(dict)
    for r in records + counted(records):  # then how good each service is, where measured
        by_lang[r.language][r.indicator] = r
    fill_from_members(by_lang, langs, cfg.get("macrolanguage", {}).get("fill_from_members", []))
    return by_lang


class _Varieties:
    """Spoken varieties and the standards they write. A variety is scored, ranked and shown on its own records;
    what its speakers can use through the standard (Kölsch through German) only shapes its opportunities."""

    def __init__(self, by_lang: dict[str, dict[str, Record]], langs: list[dict], cfg: dict):
        self.by_lang, self.cfg = by_lang, cfg
        self.names = {l["code"]: l["name"] for l in langs}
        self.written, self.shared = written_standards(), shares_written_form()
        # each language's records with those of the standard it writes
        self.effective = defaultdict(dict, {c: dict(f) for c, f in by_lang.items()})
        inherit_written(self.effective, self.names, cfg)
        for code in self.shared:  # its written form is the standard's, so the standard's written resources are its own
            if code in self.effective:
                by_lang[code] = self.effective[code]
        self.text_techs = set(cfg.get("written_standard", {}).get("technologies", []))
        inds = cfg["dimensions"]["data"]["indicators"]
        self.data_inds = set(inds) | {s["narrowed_by"] for s in inds.values() if s.get("narrowed_by")}
        self._std_tech: dict[str, dict] = {}

    def standard(self, code: str) -> str | None:
        """The standard's name, where the language's speakers can use something of the standard's."""
        own = self.by_lang.get(code, {})
        inherited = any(own.get(i) is not f for i, f in self.effective.get(code, {}).items())
        return self.names.get(self.written.get(code)) if inherited else None

    def floors(self, code: str) -> dict[str, float]:
        """Part of the standard's score for what its readers can use only in part ([written_standard] partial):
        how far a variety's speakers already have it, for its opportunities' priority."""
        std = self.written.get(code)
        if not std or std not in self.by_lang:
            return {}
        if std not in self._std_tech:
            self._std_tech[std] = score_language(self.by_lang[std], self.cfg)["dimensions"]["tech"]["indicators"]
        tech = self._std_tech[std]
        partial = self.cfg.get("written_standard", {}).get("partial", {})
        return {t: round(share * tech[t], 3) for t, share in partial.items() if tech.get(t)}

    def opportunity_facts(self, code: str) -> dict[str, Record]:
        """Technology gaps as speakers meet them (a Kölsch speaker isn't short of a keyboard: they type German), with
        cards for adapting the standard's translation and LLMs to the variety; data gaps and starter kits from the
        language's own records only."""
        own = self.by_lang.get(code, {})
        return ({i: f for i, f in self.effective.get(code, {}).items() if i not in self.data_inds}
                | {i: f for i, f in own.items() if i in self.data_inds})


def opportunities_for(lang: dict, scored: dict, own: dict[str, Record], varieties: _Varieties, doc: dict | None) -> list[dict]:
    if lang.get("extinct"):  # keeps its page and scores but has no speakers to reach
        return []
    code = lang["code"]
    facts, std_name = varieties.opportunity_facts(code), varieties.standard(code)
    opps = rank(lang, find(facts, own=own if std_name else None, std_name=std_name, doc=doc), scored, facts, varieties.floors(code))
    if std_name:  # the standard's own text gaps (a service that lacks Arabic OCR) are the standard's cards, not the
        # variety's: it keeps only the cards for adapting the standard's tools ("-variety") for those technologies
        opps = [o for o in opps if o["technology"] not in varieties.text_techs or o["key"].endswith("-variety")]
    for o in opps:
        o["id"] = f"{code}-{o['key']}"
        o["kit"] = starter_kit(o, own, code, facts)
        o["why"] = explain(lang, o, facts)
    return opps


def output(cfg: dict, results: list[dict], by_lang: dict[str, dict[str, Record]]) -> dict:
    """data/scores.json: the languages' scores and facts, and what the site needs to explain them."""
    from .history_data import read as read_history
    history = read_history()
    if history:
        history.pop("sources")
    dims = cfg["dimensions"]
    labels = {
        **{i: s["label"] for d in dims.values() for i, s in {**d.get("traces", {}), **d.get("indicators", {})}.items()},
        **{k: v["label"] for k, v in dims["tech"]["technologies"].items()},
        **{k: d["label"] for k, d in dims.items()},
    }
    svc = [{k: sv[k] for k in ("id", "technology", "role", "name", "kind", "provider", "depth", "quality", "quality_poor",
                               "quality_good", "quality_year", "quality_by", "test_set", "test_size", "test_public")} for sv in services()]
    facts = {code: {i: {k: getattr(r, k) for k in ("value", "unit", "source", "url", "retrieved", "method", "note")}
                    for i, r in inds.items() if not i.endswith("_quality")}  # the levels are the score's own working
             for code, inds in by_lang.items()}
    return {"edition": cfg["meta"]["edition"], "labels": labels, "config": cfg, "services": svc,
            "rules": {k: {"teams": r["teams"], "missing": r["missing"]} for k, r in RULES.items()},
            "resources": resources(), "opportunity_types": TYPES, "teams": TEAMS, "history": history,
            "languages": results, "facts": facts}


def report(results: list[dict]) -> None:
    by_rule = Counter(o["key"] for r in results for o in r["opportunities"])
    print(f"opportunities: {sum(by_rule.values()):,} ("
          + ", ".join(f"{k} {n:,}" for k, n in by_rule.most_common()) + ")")
    big = max((r for r in results if r["rank"]), key=lambda r: r["tied"], default=None)
    if big:
        print(f"largest tie: {big['tied'] + 1} languages share rank {big['rank']} (LTDI {big['ltdi']}, tier {big['tier']})")
    for r in results:
        d = r["dimensions"]
        print(f"{r['rank'] or '-':>4} {r['code']:<4} {r['name']:<18} LTDI {r['ltdi']:.3f}  "
              f"D {d['data']['score']:.2f}  T {d['tech']['score']:.2f}  {r['tier']}")


def main() -> None:
    cfg = load_config()
    langs = _data("languages.json", [])
    by_lang = load_facts(langs, cfg)
    varieties = _Varieties(by_lang, langs, cfg)
    countries, docs = country_values(), _data("documentation.json", {})
    results = []
    for lang in langs:
        code = lang["code"]
        facts = by_lang.get(code, {})
        s = score_language(facts, cfg)
        results.append({**lang, **s, "tier": tier_of(s["ltdi"], facts, s["dimensions"], cfg),
                        **coverage(facts, cfg, s["ltdi"]), "opportunities": opportunities_for(lang, s, facts, varieties, docs.get(code)),
                        "evidence": evidence(facts, cfg), "quality": labels_of(facts, cfg, code), "measured": shown(facts),
                        "written_in": varieties.written.get(code), "shares_written": code in varieties.shared,
                        "reach_by_country": reach_by_country(lang, countries)})
    assign_ranks(results)
    (DATA / "scores.json").write_text(json.dumps(output(cfg, results, by_lang), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    write_edition(results, cfg, by_lang)
    report(results)


if __name__ == "__main__":
    main()
