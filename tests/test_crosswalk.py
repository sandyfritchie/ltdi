"""How source labels resolve to LTDI codes, including the cases that have gone wrong before."""
from ltdi.crosswalk import to_ltdi


def test_chinese_labels():
    assert to_ltdi("zh") == "cmn"          # vendors' "Chinese" is Mandarin
    assert to_ltdi("zh-TW") == "cmn"       # Traditional characters, still Mandarin
    assert to_ltdi("zh-Hant") == "cmn"
    assert to_ltdi("zh-HK") == "yue"       # Hong Kong: Cantonese
    assert to_ltdi("zh-HK", speech=True) == "yue"
    assert to_ltdi("zh-Hant-HK") == to_ltdi("zh-Hant-MO") == "yue"  # the same locales with their script named


def test_speech_and_text_locales():
    assert to_ltdi("ar-EG") == "ar" and to_ltdi("ar-EG", speech=True) == "arz"
    # a region that names a different language, in text too: Persian as written in Afghanistan is Dari,
    # Azerbaijani in Iran South Azerbaijani, Swahili in the Congo Congo Swahili
    assert to_ltdi("fa-AF") == to_ltdi("fa-AF", speech=True) == "prs"
    assert to_ltdi("az-IR") == "azb" and to_ltdi("sw-CD") == "swc" and to_ltdi("uz-Arab") == "uzs"


def test_script_subtags():
    assert to_ltdi("pa") == "pa"
    assert to_ltdi("pa-Arab") == "pnb"     # Punjabi in Shahmukhi: Western Punjabi
    assert to_ltdi("sr-Latn") == "sr"


def test_deprecated_codes():
    assert [to_ltdi(c) for c in ("iw", "in", "ji", "mo", "tl", "no")] == ["he", "id", "yi", "ro", "fil", "nb"]


def test_unknown_labels_are_skipped():
    assert to_ltdi("qqq") is None and to_ltdi("sh") is None  # sh: retired Serbo-Croatian, ambiguous


def test_longer_tags_fall_back_through_shorter_ones():
    # language-script-region, then language-script, language-region, language
    assert to_ltdi("pa-Arab-IN") == "pnb"  # Shahmukhi wherever it's used: Western Punjabi
    assert to_ltdi("ku-Arab-IR") == "ckb"
    assert to_ltdi("az-Arab-IR") == "azb"
    assert to_ltdi("zh-Hant-TW") == "cmn"  # the script names it before the region does
    assert to_ltdi("sr-Latn-RS") == "sr" and to_ltdi("en-US") == "en"
    assert to_ltdi("zh-yue") == "yue"      # grandfathered tag for Cantonese


def test_speech_locales_with_a_script_subtag():
    assert to_ltdi("ar-Arab-EG", speech=True) == "arz"
    assert to_ltdi("ar-Arab-EG") == "ar"
