"""An edition's scores as a table: data/editions/<edition>.csv, one row per language, and
<edition>.json beside it saying which method and which records produced them (hashes of the config
and of every records file), so editions can be compared and re-scored. Written by ltdi.score;
committed, and published on the site for download."""

from __future__ import annotations

import csv
import hashlib
import io
import json

from . import CONFIG, DATA

LICENCE = "CC BY-SA 4.0"
COLUMNS = {
    "rank": "Rank among living languages; languages with the same score share a rank. Empty for extinct languages",
    "tied": "How many other languages share this rank",
    "code": "LTDI code (BCP 47, from LinguaMeta)",
    "iso_639_3": "ISO 639-3 code",
    "name": "English name",
    "speakers": "Speakers recorded (LinguaMeta; Wikipedia where it has none)",
    "ltdi": "Language Technology Development Index: sqrt(technology x data), each dimension floored",
    "tier": "Tier: Very high, High, Medium by score; below Medium, by what's recorded",
    "technology": "Technology dimension, 0 to 1, after the floor",
    "data": "Data dimension, 0 to 1, after the floor",
    "technology_unfloored": "Technology dimension before the floor (used to break ties in the rank)",
    "data_unfloored": "Data dimension before the floor",
    "written_in": "For a spoken variety: the standard language its speakers write",
}
GROUPS = {
    "foundations": "Foundations' band (keyboards, interface language, locale data, language ID, Unicode and fonts), as on the language pages",
    "capabilities": "Capabilities' band (language models, translation, speech-to-text, text-to-speech, voice assistants, spelling and grammar, OCR), as on the language pages",
}


def group_band(indicators: dict, facts: dict, cfg: dict, group: str) -> str:
    """The band a group of technologies is named by: the weighted mean of its technologies' scores and, for
    foundations, Unicode and fonts (half for the main script's encoding, half for a Noto font, at unicode_weight)
    once a scored foundation has something, named by [dimensions.tech] group_bands; None at 0. As language.js groupScore on the language pages."""
    tech = cfg["dimensions"]["tech"]
    parts = [(indicators[k], t.get("weight", 1)) for k, t in tech["technologies"].items()
             if t.get("group", "capabilities") == group and indicators.get(k) is not None]
    if group == "foundations":  # a script's encoding and font come with the script: they count once a scored foundation has something
        if not any(s > 0 for s, _ in parts):
            return "None"
        on = lambda i: bool(facts.get(i) and facts[i].value)
        parts.append((0.5 * on("script_encoded") + 0.5 * on("font_noto"), tech.get("unicode_weight", 0.5)))
    w = sum(x for _, x in parts)
    v = sum(s * x for s, x in parts) / w if w else 0
    return next((name for name, floor in tech.get("group_bands", []) if v >= floor), "None") if v > 0 else "None"


def cite(cfg: dict) -> str:
    m = cfg["meta"]
    return (f"Ritchie, Sandy ({m['edition'][:4]}). Language Technology Development Index (LTDI), edition {m['edition']} "
            f"(methodology {m['methodology_version']}). https://langtechindex.org")


def _sha(paths, root=None) -> str:
    """One hash of the files' names (relative to root, if given) and contents."""
    h = hashlib.sha256()
    for p in sorted(paths):
        name = p.relative_to(root).as_posix() if root else p.name
        h.update(name.encode() + b"\0" + p.read_bytes())
    return h.hexdigest()


def write_services(results: list[dict], facts: dict, out) -> None:
    """<edition>-services.csv: for every language, what each service and benchmark tracked records
    (1 offered, 0 not, a number for a measured result, empty where nothing is recorded)."""
    from .config import services
    cols = []
    for s in services():
        cols.append(s["id"])
        if s.get("quality") and s["quality"] not in cols:
            cols.append(s["quality"])
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["code", "name", *cols])
    num = lambda v: "" if v is None else (str(int(v)) if float(v).is_integer() else f"{v:.4g}")
    for r in results:
        f = facts.get(r["code"], {})
        w.writerow([r["code"], r["name"], *(num(f[c].value) if c in f else "" for c in cols)])
    out.write_text(buf.getvalue(), encoding="utf-8")


def write_edition(results: list[dict], cfg: dict, facts: dict | None = None) -> None:
    edition = cfg["meta"]["edition"]
    techs = list(cfg["dimensions"]["tech"]["technologies"])
    labels = {t: cfg["dimensions"]["tech"]["technologies"][t]["label"] for t in techs}
    tier_label = {k: t for k, t, *_ in cfg["tiers"]["cutoffs"]} | {k: t for k, t, *_ in cfg["tiers"]["stages"]}
    cols = [*COLUMNS][:12] + [f"tech_{t}" for t in techs] + [*GROUPS] + [*COLUMNS][12:]
    r4 = lambda v: "" if v is None else f"{v:.4f}"
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(cols)
    for r in results:
        d = r["dimensions"]
        w.writerow([r["rank"] or "", r["tied"] if r["rank"] else "", r["code"], r.get("iso_639_3") or "", r["name"],
                    int(r["speakers"]) if r.get("speakers") else "", r4(r["ltdi"]), tier_label.get(r["tier"], r["tier"]),
                    r4(d["tech"]["score"]), r4(d["data"]["score"]),
                    r4(d["tech"].get("raw", d["tech"]["score"])), r4(d["data"].get("raw", d["data"]["score"])),
                    *(r4(d["tech"]["indicators"].get(t)) for t in techs),
                    *(group_band(d["tech"]["indicators"], (facts or {}).get(r["code"], {}), cfg, g) for g in GROUPS),
                    r.get("written_in") or ""])
    out = DATA / "editions"
    out.mkdir(exist_ok=True)
    (out / f"{edition}.csv").write_text(buf.getvalue(), encoding="utf-8")
    if facts is not None:
        write_services(results, facts, out / f"{edition}-services.csv")
    meta = {
        "edition": edition,
        "methodology_version": cfg["meta"]["methodology_version"],
        "languages": len(results),
        "ranked": sum(1 for r in results if r["rank"]),
        "licence": LICENCE,
        "cite": cite(cfg),
        "config_sha256": _sha([p for p in CONFIG.rglob("*") if p.is_file()], CONFIG),
        "records_sha256": _sha([*(DATA / "records").glob("*.csv"), *(DATA / "manual").glob("*.csv"), DATA / "languages.json"]),
        "columns": {**{c: COLUMNS[c] for c in [*COLUMNS][:12]},
                    **{f"tech_{t}": f"{labels[t]}, 0 to 1" for t in techs},
                    **GROUPS,
                    **{c: COLUMNS[c] for c in [*COLUMNS][12:]}},
    }
    (out / f"{edition}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote data/editions/{edition}.csv ({meta['ranked']:,} ranked of {meta['languages']:,})")
