"""Checks on the committed records and config, so a collector or config change can't silently leave an
indicator uncollected or a language counted twice (E4)."""
import csv
from collections import Counter

from ltdi import DATA
from ltdi.config import load_config, services


def records(manual=True):
    """Rows of every records file (and of the hand-read lists, which have an indicator column too)."""
    for p in sorted((DATA / "records").glob("*.csv")) + (sorted((DATA / "manual").glob("*.csv")) if manual else []):
        with p.open(encoding="utf-8") as f:
            for r in csv.DictReader(f):
                yield p.name, r


def test_no_language_has_an_indicator_twice():
    seen = Counter((r["language"], r["indicator"]) for _, r in records() if "language" in r and r.get("indicator"))
    dup = [k for k, n in seen.items() if n > 1]
    assert not dup, dup[:10]


def test_every_scored_indicator_is_collected():
    have = {r["indicator"] for _, r in records() if r.get("indicator")}
    cfg = load_config()
    needed = set(cfg["dimensions"]["data"]["indicators"])
    for t in cfg["dimensions"]["tech"]["technologies"].values():
        needed |= set(t.get("consumer", [])) | set(t.get("open", [])) | set(t.get("measured", {})) \
            | set(t.get("regional") or []) | set(t.get("depth", {}))  # (a service's quality level is worked out, not collected: ltdi/quality.py)
        if "indicator" in t:
            needed.add(t["indicator"])
        if "also" in t:  # locale's SIL credit
            needed.add(t["also"]["indicator"])
    assert not needed - have, sorted(needed - have)


def test_every_service_is_in_the_records():
    have = {r["indicator"] for _, r in records() if r.get("indicator")}
    missing = [s["id"] for s in services() if s["id"] not in have]
    assert not missing, missing


def test_values_are_numbers_and_dates_are_dates():
    import datetime as dt
    for name, r in records(manual=False):
        float(r["value"])
        dt.date.fromisoformat(r["retrieved"])


def test_every_language_has_every_data_indicator():
    """A data indicator missing for a language drops out of its data score, so a language with no rows
    at all would score above one with a small value (PanLex once did this): every language needs a value,
    its own or the "*" row's zero."""
    import json
    from ltdi.records import read_dir
    codes = [l["code"] for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))]
    have = {}
    for r in read_dir(DATA / "records", codes) + read_dir(DATA / "manual", codes):
        have.setdefault(r.indicator, set()).add(r.language)
    missing = {i: len(codes) - len(have.get(i, set())) for i in load_config()["dimensions"]["data"]["indicators"]}
    assert not any(missing.values()), {i: n for i, n in missing.items() if n}


def test_every_starter_resource_is_described():
    """A starter-kit item without a row in config/resources.csv is silently left out of every kit."""
    from ltdi.opportunities import RULES, resources
    res = resources()
    missing = sorted({i for r in RULES.values() for i in r.get("starter", []) if i not in res})
    assert not missing, missing


def test_every_provider_has_a_name_and_a_colour():
    """A provider in config/services.csv needs a name on the site (language.js PROV) and in the download
    (export.py PROVIDERS), and a colour in the stylesheet's main palette (--prov-<id>; the dark themes
    restate only the colours they change), or its tiles and swatches go blank."""
    import re
    from pathlib import Path
    from ltdi.export import PROVIDERS
    root = Path(__file__).resolve().parent.parent
    js = (root / "site/src/js/language.js").read_text(encoding="utf-8")
    prov_js = set(re.findall(r"(\w+): '", js[js.index("export const PROV ="):js.index("export const PROV_ALL")])) | {"open"}
    css = (root / "site/src/styles.css").read_text(encoding="utf-8")
    palette = set(re.findall(r"--prov-(\w+):", next(line for line in css.splitlines() if "--prov-google:" in line)))
    for p in {s["provider"] for s in services() if s["provider"]}:
        assert p in prov_js, f"{p}: add it to PROV in site/src/js/language.js"
        assert p in PROVIDERS, f"{p}: add it to PROVIDERS in ltdi/export.py"
        assert p in palette, f"{p}: add --prov-{p} to the first palette in site/src/styles.css"


# Speaker counts: a country can't hold more of a language's speakers than it has people (a little over,
# for counts of different dates), a language's countries can't add up to far more than its total, and the
# same large figure repeated across countries is a copy, not a count. Known exceptions, with why:
SPEAKER_EXCEPTIONS: dict[tuple[str, str], str] = {}


def test_speaker_counts_are_possible():
    import json
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    with (DATA / "countries.csv").open(encoding="utf-8") as f:
        pop = {r["country"]: float(r["value"]) for r in csv.DictReader(f) if r["indicator"] == "population"}
    bad = []
    for l in langs:
        if l.get("extinct"):
            continue
        cs = [c for c in l["countries"] if c.get("speakers") and not c.get("census_only")]
        for c in cs:
            if (l["code"], c["code"]) in SPEAKER_EXCEPTIONS:
                continue
            p = pop.get(c["code"])
            if p is None:
                bad.append((l["code"], c["code"], "no population"))
            elif c["speakers"] > 1.25 * p and c["speakers"] - p > 1000:
                bad.append((l["code"], c["code"], f"{c['speakers']:,} speakers, {p:,.0f} people"))
        if l.get("speakers") and sum(c["speakers"] for c in cs) > 1.5 * l["speakers"]:
            bad.append((l["code"], "", "countries add up to more than 1.5 times the total"))
        same = Counter(c["speakers"] for c in cs if c["speakers"] >= 500_000)
        bad += [(l["code"], "", f"{n:,} repeated in {k} countries") for n, k in same.items() if k >= 3]
    assert not bad, bad[:20]


def test_derived_records_match_languages_json():
    """records derived from data/languages.json (scripts, fonts, connectivity, mobile_os) must be
    re-run whenever languages.json changes, so no living language loses its script, font, or reach rows."""
    import json
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    all_codes = {l["code"] for l in langs}
    has_script = {l["code"] for l in langs if l.get("scripts")}
    with (DATA / "countries.csv").open(encoding="utf-8") as f:
        inet_ctries = {r["country"] for r in csv.DictReader(f) if r["indicator"] == "internet"}
    has_inet_ctry = {
        l["code"] for l in langs
        if not l.get("extinct") and any(c.get("speakers") and c["code"] in inet_ctries for c in l.get("countries") or [])
    }
    for fn, required in (
        ("scripts.csv", has_script),
        ("fonts.csv", has_script),
        ("connectivity.csv", has_inet_ctry),
        ("mobile_os.csv", has_inet_ctry),
    ):
        with (DATA / "records" / fn).open(encoding="utf-8") as f:
            seen = {r["language"] for r in csv.DictReader(f)} - {"*"}
        assert not (required - seen), f"{fn} missing languages from languages.json: {sorted(required - seen)[:10]}"
        assert not (seen - all_codes), f"{fn} has stale languages not in languages.json: {sorted(seen - all_codes)[:10]}"


def test_audio_matches_text_and_is_short():
    """Audio samples stay concise (<= 25s) and are never paired with a non-matching writing sample."""
    from ltdi.build_site import udhr_audio, udhr_samples
    audio = udhr_audio()
    samples = udhr_samples()
    too_long = [(c, a["seconds"]) for c, a in audio.items() if not (0 < a["seconds"] <= 25)]
    assert not too_long, f"audio clips exceeding 25s: {too_long[:10]}"
    mismatched = [c for c in audio if c in samples and any(len(sm) >= 10 and sm[9] for sm in samples[c])]
    assert not mismatched, f"languages pairing non-UDHR text with UDHR audio: {mismatched}"


