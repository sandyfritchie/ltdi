"""Units the third review found untested: the audio collector's naming and readers, the writing samples'
romanisation, SIL locale matching, script types, the mapping review and better-supported relatives."""
import csv
import json

import pytest

from ltdi import CONFIG, DATA
from ltdi.collectors import udhr, udhr_audio
from ltdi.crosswalk import to_ltdi


def test_audio_reader_names_and_librivox_cuts():
    assert udhr_audio.clean_artist('<a href="https://x.org/u">Daniele</a>\nLuigina') == "Daniele and Luigina"
    assert udhr_audio.clean_artist("[[User:Esetok|Esetok]]") == "User:Esetok|Esetok"  # wiki brackets dropped
    assert udhr_audio.librivox_art1("Universal Declaration of Human Rights - spn - krs - Art1.ogg")
    assert not udhr_audio.librivox_art1("Universal Declaration of Human Rights - spn - krs - Art12.ogg")
    assert udhr_audio.READERS["Universal Declaration of Human Rights - ita - dan - Art1.ogg"] == "Daniele"


def test_audio_language_from_its_name_or_category(monkeypatch):
    monkeypatch.setattr(udhr_audio, "_OHCHR", {"frn": "fra", "kkn": "kor"})  # no download
    assert udhr_audio.language("File:Universal Declaration of Human Rights - frn - abc - Art1.ogg", [], {})[0] == "fr"
    assert udhr_audio.language("File:Universal Declaration of Human Rights - grc - pi - Art1.ogg", [], {})[0] == "el"
    assert udhr_audio.language("File:Universal Declaration of Human Rights - bal - x - Art1.ogg", [], {})[0] is None
    assert udhr_audio.language("File:Article 1.ogg", ["Spoken Yoruba"], {"yoruba": "yo"}) == ("yo", "category: Spoken Yoruba")


def test_romanisation_schemes():
    assert udhr.korean("인간은 권리에") == "inganeun gwollie"  # the final carries over; ㄴ and ㄹ meeting are ll
    assert udhr.korean("한국") == "hanguk"
    assert udhr.greek("Όλοι οι άνθρωποι ευχαριστώ") == "Oloi oi anthropoi efcharisto"
    assert udhr.greek("μπαμπάς ντομάτα αύριο") == "bampas domata avrio"
    assert udhr.gurmukhi("ਹੱਕ") == "ਹਕ੍ਕ" and udhr.gurmukhi("ਪੱਖ") == "ਪਕ੍ਖ" and udhr.gurmukhi("ਪੰਜ") == "ਪਂਜ"


def test_romanisation_through_icu():
    pytest.importorskip("icu")
    assert "hakk" in udhr.transliterate("pa", "Guru", "ਹੱਕ")
    assert "ēā" not in udhr.transliterate("ml", "Mlym", "തോടും")
    assert udhr.transliterate("ti", "Ethi", "ኩሎም ሰባት")  # Tigrinya's own letters too, in one scheme with Amharic


def test_sil_locales_match_by_whole_locale():
    assert to_ltdi("pa_Arab") == "pnb" and to_ltdi("az_Arab") == "azb" and to_ltdi("uz_Arab") == "uzs"
    assert to_ltdi("fa_AF") == "prs" and to_ltdi("sw_CD") == "swc" and to_ltdi("kab_Tfng") == "kab"


def test_script_types_follow_the_overrides():
    from tools import script_types  # noqa: PLC0415
    types = {r["script"]: r["type"] for r in csv.DictReader(
        line for line in (CONFIG / "script_types.csv").open(encoding="utf-8") if not line.startswith("#"))}
    for script, kind in script_types.OVERRIDE.items():
        assert types[script] == kind, script
    assert types["thaa"] == "alphabet"


def test_mapping_review_lists_failures_and_dropped_qualifiers(tmp_path, monkeypatch):
    from tools import mapping_review  # noqa: PLC0415
    checks = tmp_path / "checks"
    checks.mkdir()
    rows = [{"collector": "docs_vendors", "kind": "failed", "label": "ValueError: substring not found", "ltdi": "", "how": "collector failed"},
            {"collector": "vendors", "kind": "name", "label": "Malay (Jawi)", "ltdi": "ms", "how": "name, qualifier dropped: malay"}]
    with (checks / "mappings.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["collector", "kind", "label", "ltdi", "how"])
        w.writeheader()
        w.writerows(rows)
    (tmp_path / "languages.json").write_text(json.dumps([{"code": "ms", "name": "Malay", "scripts": ["latn", "arab"]}]))
    monkeypatch.setattr(mapping_review, "DATA", tmp_path)
    monkeypatch.setattr(mapping_review, "OUT", checks / "mapping_review.csv")
    mapping_review.ROOT = tmp_path
    mapping_review.main()
    got = list(csv.DictReader((checks / "mapping_review.csv").open(encoding="utf-8")))
    assert [r["check"] for r in got] == ["collector failed", "qualifier dropped"]


def test_relatives_are_never_extinct():
    from ltdi.export import relatives
    langs = json.loads((DATA / "scores.json").read_text(encoding="utf-8"))["languages"]
    extinct = {l["code"] for l in langs if l.get("extinct")}
    rel = relatives(langs)
    assert rel and not {c for cs in rel.values() for c in cs} & extinct


def test_recordings_must_be_free():
    from ltdi.collectors.udhr_audio import free  # noqa: PLC0415
    for ok in ("Public Domain", "CC0", "CC BY 4.0", "CC BY-SA 3.0"):
        assert free(ok), ok
    for no in ("CC BY-NC 4.0", "CC BY-ND 4.0", "CC BY-NC-SA 3.0", "GFDL", ""):
        assert not free(no), no


def test_spoken_varieties_have_no_cards_for_their_standards_text_gaps():
    """A spoken variety's text technologies are its standard's: their gaps are the standard's cards, so the
    variety keeps only the cards for adapting the standard's tools ("-variety")."""
    import json  # noqa: PLC0415
    import pytest  # noqa: PLC0415
    from ltdi import DATA  # noqa: PLC0415
    from ltdi.config import load_config  # noqa: PLC0415
    from ltdi.score import shares_written_form, written_standards  # noqa: PLC0415
    path = DATA / "scores.json"
    if not path.exists():
        pytest.skip("needs data/scores.json")
    text = set(load_config()["written_standard"]["technologies"])
    langs = {l["code"]: l for l in json.loads(path.read_text(encoding="utf-8"))["languages"]}
    shared = shares_written_form()  # Dari and Southern Pashto: the standard's written form is their own
    bad = [(c, o["key"]) for c in written_standards() if c in langs and c not in shared for o in langs[c]["opportunities"]
           if o["technology"] in text and not o["key"].endswith("-variety")]
    assert not bad, bad[:10]
