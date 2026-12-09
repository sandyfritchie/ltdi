"""Countries from Glottolog, totals from Wikipedia, macrolanguages filled from their members (December 2026)."""

import json

from ltdi import DATA
from ltdi.records import Record
from ltdi.score import fill_from_members

LANGS = {l["code"]: l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}


def countries(code):
    return {c["code"] for c in LANGS[code]["countries"]}


def test_glottolog_countries_added():
    assert {"se", "fi", "no"} <= countries("se")  # Northern Sami
    assert {"ne", "td"} <= countries("ha")  # Hausa
    assert "eg" in countries("fia")  # Nobiin
    assert not countries("eo")  # constructed: no homeland


def test_second_language_totals():
    assert LANGS["ha"]["speakers"] > 80_000_000
    assert LANGS["ln"]["speakers"] > 30_000_000
    assert LANGS["sw"]["speakers"] >= 171_000_000  # LinguaMeta's figure already counts second-language speakers
    assert LANGS["ms"]["speakers"] < 100_000_000  # Wikipedia's Malay L2 counts Indonesian speakers


def test_copied_counts_corrected():
    assert LANGS["lth"]["speakers"] < 200_000  # not Acholi's 1.5 million


def test_fill_from_members():
    rec = lambda lang, ind, v: Record(lang, ind, v, "words", "s", "u", "2026-12-01", "api", "")
    by = {"ps": {"web_text_words": rec("ps", "web_text_words", 0.0)},
          "pbt": {"web_text_words": rec("pbt", "web_text_words", 5e8), "mt_x": rec("pbt", "mt_x", 1.0)},
          "pst": {"mt_x": rec("pst", "mt_x", 0.5)}}
    langs = [{"code": "ps", "members": ["pbt", "pst"]}, {"code": "pbt", "name": "Southern Pashto", "speakers": 15e6},
             {"code": "pst", "name": "Central Pashto", "speakers": 6e6}]
    fill_from_members(by, langs, ["ps"])
    assert by["ps"]["web_text_words"].value == 5e8 and by["ps"]["mt_x"].value == 1.0
    assert by["ps"]["web_text_words"].note.startswith("Southern Pashto's figure")
    by2 = {"ar": {}, "arz": {"mt_x": rec("arz", "mt_x", 1.0)}}
    fill_from_members(by2, [{"code": "ar", "members": ["arz"]}], ["ps"])  # only listed macrolanguages
    assert "mt_x" not in by2["ar"]
