"""Regression tests for data integrity fixes (HF tag collisions, comma codes, crosswalk, data sync)."""

from __future__ import annotations

import csv
import json
from unittest.mock import patch

from ltdi import DATA
from ltdi.collectors import hf_models, vendors
from ltdi.crosswalk import to_ltdi
from ltdi.records import read_records


def test_hf_models_rejects_framework_tag_collisions():
    fake_rows = [
        {"id": "google/vit-base-patch16-224", "downloads": 500000, "cardData": {}},
        {"id": "torch-pointcloud/act-pretrain", "downloads": 100000, "cardData": {"language": None}},
        {"id": "someone/viti-asr", "downloads": 250, "cardData": {"language": ["vit"]}},
        {"id": "someone/huge-multilingual", "downloads": 9999,
         "cardData": {"language": ["vit", "en", "fr", "de", "es", "hi", "ar"]}},
    ]
    with patch.object(hf_models, "_get", return_value=(fake_rows, {})):
        got = hf_models.models_for("vit")
    assert got == [["someone/viti-asr", 250]]


def test_vendors_code_splits_comma_separated_codes():
    assert vendors.code("be, be-cyrl") == "be"
    assert vendors.code("be, be-latn") == "be"
    assert vendors.code("sr, sr-latn") == "sr"
    assert vendors.code("iw or he") == "he"


def test_crosswalk_iso_639_2b_and_legacy_codes():
    assert to_ltdi("alb") == "sq"
    assert to_ltdi("fre") == "fr"
    assert to_ltdi("tib") == "bo"
    assert to_ltdi("daf") == "dnj"
    assert to_ltdi("kzj") == "dtp"
    assert to_ltdi("bat-smg") == "sgs"
    assert to_ltdi("bh") == "bho"


def test_scripts_csv_in_sync_with_languages_json():
    langs = [l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8")) if not l.get("extinct")]
    recs = {r.language: r for r in read_records(DATA / "records" / "scripts.csv", [l["code"] for l in langs])
            if r.indicator == "script_encoded"}
    stale = [l["code"] for l in langs if l.get("scripts") and recs.get(l["code"]) and recs[l["code"]].note == "Main script: xxxx"]
    assert not stale, f"scripts.csv is stale for {stale[:10]}"


def test_fonts_wildcard_is_not_script_specific_failure():
    path = DATA / "records" / "fonts.csv"
    if not path.exists():
        return
    with path.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["language"] == "*":
                assert not r["note"].startswith("Latin:"), f"script-specific failure folded into *: {r['note']}"


def test_autonyms_are_not_labels_in_another_language():
    """Wikidata's native label for many languages of Indonesia is the Indonesian "bahasa X", not an endonym."""
    import csv
    import re
    from ltdi import CONFIG
    rows = [r for r in csv.reader((CONFIG / "autonyms.csv").open(encoding="utf-8")) if r and not r[0].startswith("#")]
    bad = [r[:3] for r in rows[1:] if len(r) > 3 and r[3].startswith("Wikidata") and re.match(r"(?i)(bahasa|basa)\s", r[2])]
    assert not bad, bad[:5]


def test_interface_translations_count_only_when_mostly_complete():
    from ltdi.collectors.open_tools import glotpress_complete, weblate_complete
    assert weblate_complete([{"code": "ve", "translated_percent": 42.1}, {"code": "pt_BR", "translated_percent": 99}]) == {"pt-br"}
    assert weblate_complete({"results": [{"code": "fo", "translated_percent": 80}], "next": None}) == {"fo"}
    sets = {"translation_sets": [{"wp_locale": "ven", "percent_translated": 10}, {"wp_locale": "pt_BR", "percent_translated": 100}]}
    assert glotpress_complete(sets) == {"pt-br"}


def test_a_poor_bouquet_result_discounts_a_listed_language_but_doesnt_make_an_unlisted_one_offered():
    from ltdi.config import load_config
    from ltdi.records import Record
    from ltdi.score import tech_score
    llm = load_config()["dimensions"]["tech"]["technologies"]["llm"]
    poor = Record("xx", "llm_bouquet", 15.0, "chrF++", "BOUQuET", "")
    good = Record("xx", "llm_bouquet", 50.0, "chrF++", "BOUQuET", "")
    listed = {i: Record("xx", i, 1, "bool", "", "") for i in llm["consumer"][:1]}
    assert tech_score({"llm_bouquet": poor}, llm) in (None, 0, 0.0)
    assert tech_score({"llm_bouquet": good}, llm) > 0
    assert tech_score({**listed, "llm_bouquet": poor}, llm) < tech_score(listed, llm)
