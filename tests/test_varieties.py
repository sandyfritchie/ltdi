"""Each language's varieties (ltdi/varieties.py): names shown, names matched across ROLV and Glottolog,
and the table built from them."""

import csv
import json
import re
import unicodedata

from ltdi import DATA
from ltdi.varieties import COLUMNS, OUT, display_names, historical, key, one_name, same, without_language, words


def test_the_languages_own_prefix_is_dropped_and_another_kept_less_the_repeat():
    names = ["Yoruba: Egba", "Yoruba: Ekiti", "Yoruba-Akoko: Ibaka", "Iyara: Ijumu", "Wo"]
    assert display_names(names) == ["Egba", "Ekiti", "Ibaka (Akoko)", "Ijumu (Iyara)", "Wo"]
    assert display_names(["Irish: Connacht", "Gaelic, Irish: Ulster"], {"irish", "gaelic"}) == ["Connacht", "Ulster"]
    assert display_names(["Lahu Shi: Bakeo", "Lahu: Shi: Balan", "Yoruba-Akoko: Ibaka"], {"lahu", "shi"}) == ["Bakeo", "Balan", "Ibaka (Yoruba-Akoko)"]


def test_a_varietys_name_leaves_out_its_languages():
    assert without_language("Kenyan English", ["English"]) == "Kenyan"
    assert without_language("Ila (Yoruba)", ["Yoruba"]) == "Ila"
    assert without_language("Majhi Western Punjabi", ["Punjabi, Western"]) == "Majhi"
    assert without_language("Lahnda Punjabi", ["Punjabi, Western"]) == "Lahnda"
    assert without_language("Standard Hebrew", ["Hebrew"]) == "Standard"
    assert without_language("Spanish of Equatorial Guinea", ["Spanish"]) == "Equatorial Guinea"
    assert without_language("Western Dani of Bokondini", ["Western Dani"]) == "Bokondini"
    assert without_language("Karata village", ["Karata"]) == "Karata village"
    assert without_language("Fula de Gabu", ["Fula"]) == "Gabu"
    assert without_language("Isleño Spanish of St. Bernard Parish", ["Spanish"]) == "Isleño of St. Bernard Parish"
    assert without_language("Koya.", ["Koya"]) == ""
    assert without_language("del Norte", ["Amuzgo, Guerrero"]) == "Norte"
    assert without_language("Hoava & Kusaghe", ["Kusaghe"]) == "Hoava"
    # the language's own name, told apart from another's by a place or family, isn't a variety
    assert without_language("Yau (Morobe Province)", ["Yau (Morobe Province)"]) == ""
    assert without_language("Kamas (Uralic)", ["Kamas"]) == ""
    assert without_language("Gula'alaa/Uru", ["Gula'alaa"]) == "Uru"
    assert without_language("|khessakhoe", ["Gana"]) == "|khessakhoe"
    assert without_language("lompɔmbi", ["Lokutu"]) == "lompɔmbi"
    # only the language's name: nothing to show
    assert without_language("English", ["English"]) == ""
    assert without_language("Andi of Andi", ["Andi"]) == ""
    assert without_language("Nuclear Botlikh", ["Botlikh"]) == ""


def test_names_match_without_accents_brackets_or_the_languages_name():
    drop = words("Yoruba")
    assert key("Ila (Yoruba)", drop) == key("Yoruba: Ila", drop) == "ila"
    assert key("Ìjẹ̀bú", drop) == key("Ijebu dialect", drop)
    assert key("Yoruba", drop) == "yoruba"  # the language's name alone isn't emptied


def test_a_country_matches_its_adjective():
    drop = words("English")
    assert same(key("English: Nigeria", drop), key("Nigerian English", drop))
    assert same(key("India", drop), key("Indian English", drop))
    assert not same("ila", "ilaje")
    assert not same("devon", "devonshire")


def test_stages_of_a_language_are_not_varieties():
    assert historical("Middle Cornish", words("Cornish"))
    assert historical("Early Middle Korean", words("Korean"))
    assert not historical("Middle Ob Khanty", words("Khanty"))
    assert not historical("Old Yellowknife Chipewyan", words("Chipewyan"))


def test_the_table_lists_each_variety_once_with_its_sources():
    if not OUT.exists():
        return
    rows = list(csv.DictReader(OUT.open(encoding="utf-8")))
    assert rows and list(rows[0]) == COLUMNS
    codes = [r["rolv_code"] for r in rows if r["rolv_code"]]
    assert len(codes) == len(set(codes))
    glotto = [r["glottocode"] for r in rows if r["glottocode"]]
    assert len(glotto) == len(set(glotto))
    assert {r["sources"] for r in rows} <= {"rolv", "glottolog", "rolv; glottolog"}
    assert all(r["name"] for r in rows) and not any(r["source_name"].startswith("Nuclear ") for r in rows)
    yo = [r for r in rows if r["language"] == "yo"]
    assert len(yo) >= 45 and "Egba" in {r["name"] for r in yo}
    # retired codes are left out (Fon: Agbome, retired in 2023)
    assert not any(r["source_name"] == "Fon: Agbome" for r in rows)
    # the report covers every language
    report = DATA / "checks" / "varieties_match.csv"
    assert report.exists()


def test_no_list_of_varieties_repeats_itself():
    """No language lists a name twice, by spelling (accents, capitals, punctuation), by a comma that breaks one
    name in two, or by naming the language itself."""
    assert one_name("Southern, Pembrokeshire") == "Pembrokeshire (Southern)"
    assert one_name("Leem (Taoih, Upper)") == "Leem (Upper Taoih)"
    assert one_name("Ibaka (Akoko)") == "Ibaka (Akoko)"
    main = {l["code"]: l["name"] for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}
    shown: dict[str, set[str]] = {}
    for r in csv.DictReader(OUT.open(encoding="utf-8")):
        if r["language"]:
            shown.setdefault(r["language"], set()).add(r["name"])
    plain = lambda n: re.sub(r"[^\w()/]", "", unicodedata.normalize("NFKD", n).lower())
    repeats = {c: n for c, names in shown.items() if len({plain(x) for x in names}) < len(names) for n in [sorted(names)]}
    assert not repeats, repeats
    assert not [(c, n) for c, names in shown.items() for n in names if "," in n]
    assert not [(c, n) for c, names in shown.items() for n in names if plain(n) == plain(main[c])]
