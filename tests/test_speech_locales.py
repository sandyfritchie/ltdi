from ltdi.crosswalk import to_ltdi


def test_speech_locale_names_the_spoken_variety():
    assert to_ltdi("ar-EG", speech=True) == "arz"
    assert to_ltdi("ar-AE", speech=True) == "afb"
    assert to_ltdi("fa-AF", speech=True) == "prs"


def test_text_locale_stays_the_standard_language():
    assert to_ltdi("ar-EG") == "ar"
    assert to_ltdi("ar-SA", speech=True) == "ar"  # Saudi Arabia: several varieties, so Arabic


def test_a_country_voice_counts_for_the_variety_and_the_standard():
    from ltdi.collectors.vendors import with_standard
    assert with_standard("tts_azure", {"arz"}) == {"arz", "ar"}
    assert with_standard("asr_azure", {"arz"}) == {"arz"}  # speech-to-text: the variety only


def test_no_card_says_not_offered_where_a_service_lists_the_language():
    """A speech or voice card that says "Not offered by any" service must mean no consumer service of that
    technology lists the language (country locales included): Egyptian Arabic's text-to-speech, say."""
    import csv
    import json

    from ltdi import DATA
    from ltdi.config import load_config
    techs = load_config()["dimensions"]["tech"]["technologies"]
    listed = set()
    for p in (DATA / "records").glob("*.csv"):
        with p.open(encoding="utf-8") as f:
            listed |= {(r["language"], r["indicator"]) for r in csv.DictReader(f)
                       if r.get("unit") == "bool" and r.get("value") in ("1", "1.0")}
    if not (DATA / "scores.json").exists():
        import pytest
        pytest.skip("scores.json is built by ltdi.score, not committed")
    scores = json.loads((DATA / "scores.json").read_text(encoding="utf-8"))
    wrong = [(l["code"], o["key"]) for l in scores["languages"] for o in l.get("opportunities") or []
             if o["technology"] in ("speech_input", "tts", "assistant") and (o.get("fact") or "").startswith("Not offered by any")
             and any((l["code"], s) in listed for s in techs[o["technology"]].get("consumer", []))]
    assert not wrong, wrong[:10]
