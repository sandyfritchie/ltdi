"""Collectors of open data and models, on made-up samples in each source's format: which languages they find,
the figures they record, and what they do when a source has changed."""
import csv
import io
import json

import pytest

from ltdi import DATA
from .conftest import record, values


def test_common_voice_sums_a_languages_locales(sources):
    from ltdi.collectors import common_voice as cv
    sources({cv.URL: {"locales": {"yo": {"validHrs": 6.5}, "zh-CN": {"validHrs": 100}, "zh-TW": {"validHrs": 50},
                                  "x-nothing": {"validHrs": 9}, "sw": {"validHrs": None}}},
             cv.SPS_URL: {"locales": {"yo": {"duration": {"validated_hrs": 1.234}}, "ga-IE": {}}}})
    out = cv.collect()
    assert values(out, "cv_validated_hours") == {"yo": 6.5, "cmn": 150}
    assert values(out, "cv_spontaneous_hours") == {"yo": 1.23}


def test_cldr_takes_the_best_locale_and_says_when_one_needs_completing(sources):
    from ltdi.collectors import cldr
    sources({cldr.URL: {"effectiveCoverageLevels": {"en": "modern", "sr-Latn": "basic", "sr": "modern", "yo": "moderate",
                                                    "ln": "undetermined"}}})
    out = cldr.collect()
    assert values(out, "cldr_coverage") == {"en": 3, "sr": 3, "yo": 2}
    assert record(out, "cldr_coverage", "ln").note == cldr.BELOW_BASIC
    assert record(out, "cldr_coverage", "aab").note == cldr.NOTE


def test_scripts_counts_a_variant_as_its_script(sources):
    from ltdi.collectors import scripts
    langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
    sources({scripts.URL: {"scriptMetadata": {"Latn": {}, "Arab": {}}}})
    got = values(scripts.collect(), "script_encoded")
    for l in langs:
        assert (l["code"] in got) == ((l["scripts"] or ["xxxx"])[0] in {"latn", "arab", "latf", "latg", "aran"})


def test_deepl_reads_translation_features_and_write(sources):
    from ltdi.collectors import deepl
    sources({deepl.URL: """export const languages = [
      { code: 'EN', name: 'English', translation: true, glossaries: true, textImprovement: true },
      { code: 'ZH', name: 'Chinese', translation: true, glossaries: true },
      { code: 'YO', name: 'Yoruba', translation: false, glossaries: true },
    ]"""})
    out = deepl.collect()
    assert values(out, "mt_deepl") == {"en": 1, "cmn": 1}
    assert values(out, "mt_deepl_features") == {"en": 2, "cmn": 1}
    assert values(out, "proof_deepl") == {"en": 1}
    assert record(out, "mt_deepl_features", "en").note == "Has: glossaries, textImprovement"


def test_mms_reads_languages_and_their_scripts(sources):
    from ltdi.collectors import mms
    sources({mms.ASR: "<p> abi &emsp; Abidji </p><p> azj-script_cyrillic &emsp; Azerbaijani, North </p>",
             mms.TTS: "<p> yor &emsp; Yoruba </p>"})
    out = mms.collect()
    assert values(out, "asr_open_mms") == {"abi": 1, "az": 1}
    assert values(out, "tts_open_mms") == {"yo": 1}


UD_CODES = """Yoruba:
  family: Niger-Congo
  lcode: yo
Norwegian:
  lcode: 'no'
Old Tongue:
  lcode: zzz
"""


def test_ud_counts_words_across_treebanks(sources, parts):
    from ltdi.collectors import ud
    kept = parts(ud)
    stats = lambda n: f"<treebank><size><total><sentences>9</sentences>\n<words>{n}</words></total></size></treebank>"
    url = lambda repo: ud.RAW.format(repo=repo, version="2.10")
    sources({f"{ud.AUTOMATION}/valdan/releases.json": {"releases": {
                 "2.9": {"treebanks": ["UD_Yoruba-YTB"]},  # 2.10 is the later of the two
                 "2.10": {"treebanks": ["UD_Yoruba-YTB", "UD_Yoruba-New", "UD_Norwegian-Bokmaal", "UD_Norwegian-Nynorsk",
                                        "UD_Old_Tongue-A", "UD_Yoruba-Gone"]}}},
             f"{ud.AUTOMATION}/codes_and_flags.yaml": UD_CODES,
             url("UD_Yoruba-YTB"): stats(8000), url("UD_Yoruba-New"): stats(500),
             url("UD_Norwegian-Bokmaal"): stats(300), url("UD_Norwegian-Nynorsk"): stats(200)})
    out = ud.collect()
    assert values(out, "ud_treebank_words") == {"yo": 8500, "nb": 300, "nn": 200}
    assert record(out, "ud_treebank_words", "yo").note == "2 treebanks"
    assert [(p[0], p[2], p[3]) for p in kept["parts"]][:2] == [("yo", "Yoruba-YTB", 8000), ("yo", "Yoruba-New", 500)]


def test_whisper_reads_the_list_and_the_chart(sources):
    from ltdi.collectors import whisper
    # the panel is the names between the last "WER or" label before its title and the title itself
    chart = ["WER or CER (%)", "Yoruba", "Haitian$~$Creole", "Mandarin", "FLEURS", "large-v2", "40.5", "33", "12.8"]
    sources({whisper.URL: 'LANGUAGES = {\n "en": "english",\n "yo": "yoruba",\n "ht": "haitian creole",\n "zh": "chinese",\n}\nMORE = {"xx": "no"}',
             whisper.CHART: "\n".join(f"<!-- {x} -->" for x in chart)})
    out = whisper.collect()
    assert values(out, "asr_open_whisper") == {"en": 1, "yo": 1, "ht": 1, "cmn": 1}
    wer = values(out, "asr_whisper_fleurs_wer")
    assert (wer["yo"], wer["ht"], wer["cmn"]) == (40.5, 33, 12.8)
    assert wer["en"] == 100 and "Not in the published breakdown" in record(out, "asr_whisper_fleurs_wer", "en").note


def wiki_table(head, rows):
    cells = lambda tag, r: "<tr>" + "".join(f"<{tag}>{c}</{tag}>" for c in r) + "</tr>"
    return "<h2>All</h2><table>" + cells("th", head) + "".join(cells("td", r) for r in rows) + "</table>"


@pytest.fixture
def uncached(monkeypatch, sources):
    """For the pages collectors ask for afresh (fetch(url, cache=False))."""
    from ltdi import http
    pages = {}
    monkeypatch.setattr(http, "request", lambda url, **kw: (pages[url].encode(), {}))
    return pages


def test_wikipedia_counts_articles_up_to_a_limit_per_editor(uncached):
    from ltdi.collectors import wikipedia as w
    uncached[w.LIST] = wiki_table(["Language", "Wiki", "Articles", "Active users"], [
        ["Yoruba", "yo", "35,000", "90"], ["Cebuano", "ceb", "6,000,000", "200"], ["Tiny", "ik", "900", "0"],
        ["Belarusian", "be", "250,000", "300"], ["Taraškievica", "be-tarask", "90,000", "100"],
        ["Simple English", "simple", "260,000", "900"], ["Nahuatl", "nah", "4,000", "10"], ["short row"]])
    out = w.collect()
    assert values(out, "wikipedia_articles") == {"yo": 35000, "ceb": 200_000, "ik": 900, "be": 340_000}
    assert "6,000,000 articles listed" in record(out, "wikipedia_articles", "ceb").note
    assert record(out, "wikipedia_articles", "be").note == "Editions: be, be-tarask"
    assert record(out, "wikipedia_articles", "yo").url == "https://yo.wikipedia.org/"
    assert values(out, "wikipedia_active_editors")["be"] == 400


def test_wiktionary_stops_when_its_table_has_changed(uncached):
    from ltdi.collectors import wiktionary as w
    uncached[w.LIST] = wiki_table(["Wiki", "Entries", "Active users"], [["fr", "7,000,000", "300"]])
    with pytest.raises(RuntimeError, match="only 1 editions"):
        w.collect()
    langs = [l["iso_639_3"] for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))[:150] if l["iso_639_3"]]
    uncached[w.LIST] = wiki_table(["Wiki", "Entries", "Active users"], [["fr", "7,000,000", "1"], *([c, "10", "2"] for c in langs)])
    out = w.collect()
    assert record(out, "wiktionary_entries", "fr").note in ("1 active user", "3 active users")
    assert values(out, "wiktionary_entries")["fr"] >= 7_000_000


def test_mediawiki_needs_activity_or_a_finished_translation(monkeypatch):
    from ltdi.collectors import mediawiki as m
    english = {f"msg{i}": "x" for i in range(200)}
    part = lambda n, text="t": {f"msg{i}": text for i in range(n)}
    new = {"en": {**english, "@metadata": {}}, "yo": part(120), "cy": part(190), "ga": part(60), "qqq": part(200),
           "de-formal": part(200), "nah": part(200)}
    old = {"yo": {}, "cy": part(190), "ga": part(10)}
    monkeypatch.setattr(m, "_files", lambda commit: new if commit == m.NEW else old)
    out = m.collect()
    assert values(out, "ui_mediawiki") == {"yo": 1, "cy": 1}  # Yoruba active, Welsh nearly complete, Irish neither
    assert record(out, "ui_mediawiki", "ga").note.startswith("50 interface messages translated or updated")


def test_massive_reads_the_cards_locales(sources):
    from ltdi.collectors import massive
    locales = ["af-ZA", "am-ET", "zh-CN", "zh-TW", "nb-NO"]
    card = lambda ls: "### Languages\n" + "\n".join(f"- Name ({x})" for x in ls) + "\n## Load the dataset\n(xx-XX)"
    sources({massive.CARD: card(locales)})
    with pytest.raises(RuntimeError, match="only 5 locales"):
        massive.collect()
    sources({massive.CARD: card(locales * 10)})
    out = massive.collect()
    assert set(values(out, "massive_utterances")) == {"af", "am", "cmn", "nb"}
    assert record(out, "massive_utterances", "af").value == massive.PER_LOCALE * 10


FINEWEB = ("subset,code,script,split,words,bible_ratio,wiki_ratio\n"
           "yor_Latn,yor,Latn,train,1000000,0.4,0.1\nyor_Latn_removed,yor,Latn,train,900,0,0\nyor_Latn,yor,Latn,test,70,0,0\n"
           "srp_Cyrl,srp,Cyrl,train,300,0,0\nsrp_Latn,srp,Latn,train,100,1,0\naai_Latn,aai,Latn,train,-,1,0\n")


def test_fineweb2_uses_the_largest_of_three_sources(sources, parts, monkeypatch):
    from ltdi.collectors import fineweb2 as f
    kept = parts(f)
    sources({f.URL: FINEWEB})
    monkeypatch.setattr(f, "shares", lambda words: {})
    monkeypatch.setattr(f, "madlad", lambda: {"ig": (500.0, 0.25, "some Bible text"), "sr": (50.0, 0.0, "")})
    monkeypatch.setattr(f, "hplt", lambda: {"sr": 4000.0, "ig": 20.0})
    out = f.collect()
    words = values(out, "web_text_words")
    assert words == {"en": 1e12, "yo": 1_000_000, "ig": 500, "sr": 4000}
    assert values(out, "web_text_bible_share") == {"yo": 0.4, "ig": 0.25, "sr": 0.25}  # Serbian: averaged by words
    assert record(out, "web_text_words", "sr").source == "HPLT 3.0"
    assert {(p[0], p[2]) for p in kept["parts"]} == {("yo", "FineWeb-2"), ("ig", "MADLAD-400 (clean)"), ("ig", "HPLT 3.0"),
                                                     ("sr", "FineWeb-2"), ("sr", "MADLAD-400 (clean)"), ("sr", "HPLT 3.0")}


def test_fineweb2_counts_only_text_in_the_language(sources, parts, monkeypatch, tmp_path):
    from ltdi.collectors import fineweb2 as f
    words = {"yor_Latn": 1e6, "ars_Arab": 5e5, "arb_Arab": 9e7, "run_Latn": 4e6, "kin_Latn": 9e6, "hin_Deva": 1e9, "anp_Deva": 1e5, "qva_Latn": 1e4, "qub_Latn": 2e5}
    yes = lambda subset, label: f.in_language(subset, label, words)
    assert yes("yor_Latn", "yor_Latn") and yes("run_Latn", "kin_Latn") and yes("qva_Latn", "qub_Latn")  # a relative of similar size: GlotLID may be wrong
    assert not yes("anp_Deva", "hin_Deva") and not yes("ars_Arab", "arb_Arab")  # much larger; a standard isn't a variety
    assert not yes("yor_Latn", "eng_Latn") and not yes("yor_Latn", "zxx_Url")
    (tmp_path / "lid.csv").write_text("subset,documents_checked,characters_checked,labels\nyor_Latn,300,1000,yor_Latn:600 eng_Latn:300 ewe_Latn:50\n")
    monkeypatch.setattr(f, "CHECKED", tmp_path / "lid.csv")
    assert f.shares(words) == {"yor_Latn": 0.7}  # what isn't labelled in the file isn't held against it
    parts(f)
    sources({f.URL: FINEWEB})
    monkeypatch.setattr(f, "madlad", dict)
    monkeypatch.setattr(f, "hplt", dict)
    yo = record(f.collect(), "web_text_words", "yo")
    assert yo.value == 700_000 and "70% of a sample" in yo.note


def test_panlex_leaves_out_tiny_lists_and_takes_the_larger_of_two(monkeypatch):
    from ltdi.collectors import panlex as p
    head = "id\ttxt\tlangvar_uid\n"
    rows = lambda n, uid: "".join(f"{i}\tword{i}\t{uid}\n" for i in range(n))
    got = p._count("yor.tsv", io.BytesIO((head + rows(30, "yor-000") + "9\tword1\tyor-001\nbroken\n").encode()))
    assert got == ("yor", 30, 31, ["yor-000", "yor-001"])
    counts = {"yor.tsv": ("yor", 30, 31, ["yor-000"]), "aab.tsv": ("aab", 19, 19, ["aab-000"]),
              "swa.tsv": ("swa", 500, 600, ["swa-000"]), "swh.tsv": ("swh", 9000, 9100, ["swh-000", "swh-001"])}
    monkeypatch.setattr(p, "files", lambda: [{"path": f"data/{n}"} for n in counts])
    with pytest.raises(RuntimeError, match="only 4 files"):
        p.collect()
    monkeypatch.setattr(p, "files", lambda: [{"path": f"data/{n}"} for n in counts] * 2000)
    monkeypatch.setattr(p, "count", lambda n: counts[n])
    out = p.collect()
    assert values(out, "lexicon_panlex") == {"yo": 30, "sw": 9000}
    assert "in 2 varieties" in record(out, "lexicon_panlex", "sw").note


def test_untranscribed_speech_adds_up_a_languages_rows(monkeypatch, tmp_path):
    from ltdi.collectors import untranscribed_speech as u
    (tmp_path / "counts.csv").write_text("iso_639_3,hours,recordings\nswh,2,3\nswa,1.5,1\naab,0.001,1\nyor,1,1\nzzz,9,9\n")
    monkeypatch.setattr(u, "COUNTS", tmp_path / "counts.csv")
    out = u.collect()
    assert values(out, "untranscribed_hours") == {"sw": 3.5, "yo": 1}
    assert record(out, "untranscribed_hours", "sw").note == "4 recordings"
    assert record(out, "untranscribed_hours", "yo").note == "1 recording"


def test_hf_hub_shares_out_datasets_that_tag_many_languages(monkeypatch):
    from ltdi.collectors import hf_hub as h
    langs = [l["code"] for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))]
    others = [c for c in langs if c != "yo"]
    monkeypatch.setattr(h, "listing", lambda: {"a/one": ["yo", "yor"], "b/two": ["yo"], "c/forty": ["yo", *others[:39]],
                                               "d/world": ["yo", *others[:1500]]})
    assert values(h.collect(), "hf_datasets")["yo"] == 2.5  # one of forty counts half, one of 1,501 nothing


# --- Speech ---------------------------------------------------------------------------------------

def test_speech_scales_sampled_hours_and_leaves_test_sets_out_of_the_total(sources, monkeypatch, tmp_path):
    from ltdi.collectors import speech as s
    from ltdi.records import Record, write_records
    monkeypatch.setattr(s, "CONFIG", tmp_path)
    monkeypatch.setattr(s, "DATA", tmp_path)
    (tmp_path / "speech_datasets.csv").write_text("language,dataset,hours,url,note,licence,basis\nyo,NaijaVoices,600,http://x,Read speech,CC BY,measured\n")
    (tmp_path / "yodas_language_share.csv").write_text("# sampled\nlanguage,share,other\nyo,0.5,English\n")
    write_records(tmp_path / "records" / "common_voice.csv", [Record("yo", "cv_validated_hours", 10, "hours", "CV", "u"),
                                                              Record("yo", "cv_spontaneous_hours", 2, "hours", "CV", "u")])
    write_records(tmp_path / "records" / "mdc.csv", [Record("yo", "speech_mdc", 3, "hours", "MDC", "u"), Record("yo", "speech_mdc_nc", 4, "hours", "MDC", "u")])
    shard = lambda i: s.YODAS_DUR.format(subset="yo000", shard=i)
    sources({s.WAXAL: "version,language,hours\nv1,yor,20\nv1,yor,5\nv0,yor,99\n",
             s.YODAS_META: "SHARDS = {'yo000': 3, 'yo100': 50, 'zz000': 1}",
             shard(0): "a 3600\nb 1800\n", shard(2): "c 1800\n",  # shard 1 can't be read: scaled up from the other two
             s.FLEURS: "yo_ng, fil_ph, cmn_hans_cn, es_419"})
    out = s.collect()
    assert values(out, "speech_yodas") == {"yo": 1.5}  # 2 hours in two shards, so 3 in three; half of it in Yoruba
    assert values(out, "speech_waxal") == {"yo": 25}
    assert set(values(out, "speech_fleurs")) == {"yo", "fil", "cmn", "es"}
    assert values(out, "open_speech_hours") == {"yo": 25 + 1.5 + 600 + 10 + 2 + 3 + 4}
    assert record(out, "speech_naijavoices", "yo").method == "measured"
    assert "50% of a sample of its subtitle text" in record(out, "speech_yodas", "yo").note


def dataset(id, name, **kw):
    return {"id": id, "name": name, "task": "ASR", "locale": "yo", "sizeBytes": 1e9, "licenseAbbreviation": "CC-BY-4.0", **kw}


def test_mdc_counts_each_dataset_once(sources, monkeypatch, tmp_path):
    from ltdi.collectors import mdc
    monkeypatch.setattr(mdc, "LICENSED", tmp_path / "licensed.csv")
    monkeypatch.setattr(mdc, "COUNTED", tmp_path / "counted.csv")
    items = [
        dataset("a", "Yoruba Read Speech (12 hours)"),
        dataset("b", "Yoruba Stories 5h", licenseAbbreviation="CC-BY-NC-4.0"),
        dataset("c", "Yoruba Conversations", shortDescription="90 minutes of interviews"),
        dataset("d", "Yoruba Call Centre 100 hours", pricing={"isPaid": True}),
        dataset("e", "Hausa Talk 10h (Version 1)", locale="ha"), dataset("f", "Hausa Talk 30h (Version 2)", locale="ha"),
        dataset("g", "Hausa Corpus (OpenSLR 99) 7h", locale="ha"),  # OpenSLR sets are counted from OpenSLR
        dataset("h", "Synthetic Yoruba 900h"), dataset("i", "Yoruba and Igbo 40h", locale="yo, ig"),
        dataset("j", "Yoruba Evaluation Set 3h"), dataset("k", "Yoruba Pseudo-labelled 80h"),
        dataset("l", "No Hours Given"), dataset("m", "Tiny 5h", sizeBytes=100),
        dataset("n", "Somali (60 hours), Part 1 of 3", locale="so"),
    ]
    sources({mdc.API.format(page=1): {"items": items[:8], "total": len(items)}, mdc.API.format(page=2): {"items": items[8:], "total": len(items)}})
    out = mdc.collect()
    assert values(out, "speech_mdc") == {"yo": 12, "ha": 40, "so": 20}  # 10h and 30h are named apart, so both count
    assert values(out, "speech_mdc_nc") == {"yo": 5}
    assert values(out, "speech_mdc_spontaneous") == {"yo": 1.5}
    licensed = list(csv.DictReader((tmp_path / "licensed.csv").open()))
    assert [(r["language"], r["hours"], r["paid"]) for r in licensed] == [("yo", "100.0", "yes")]
    assert len(list(csv.DictReader((tmp_path / "counted.csv").open()))) == 6


def test_mdc_counts_the_latest_version(sources, monkeypatch, tmp_path):
    from ltdi.collectors import mdc
    monkeypatch.setattr(mdc, "LICENSED", tmp_path / "licensed.csv")
    monkeypatch.setattr(mdc, "COUNTED", tmp_path / "counted.csv")
    items = [dataset("a", "Hausa Talk", shortDescription="10 hours", locale="ha"),
             dataset("b", "Hausa Talk (Version 2)", shortDescription="30 hours", locale="ha")]
    sources({mdc.API.format(page=1): {"items": items, "total": 2}})
    assert values(mdc.collect(), "speech_mdc") == {"ha": 30}


# --- Who's online ---------------------------------------------------------------------------------

def world_bank(c, ind, series):
    return [{"country": {"id": c}, "date": str(y), "value": v} for y, v in series]


@pytest.fixture
def few_languages(tmp_path):
    langs = [{"code": "aa", "speakers": 100, "countries": [{"code": "et", "speakers": 75}, {"code": "er", "speakers": 25}]},
             {"code": "bb", "speakers": 10, "countries": [{"code": "et"}, {"code": "er"}]},     # no count by country: by population
             {"code": "cc", "speakers": 10, "countries": [{"code": "zz", "speakers": 10}]}]     # nowhere with figures
    (tmp_path / "languages.json").write_text(json.dumps(langs))
    return tmp_path


def test_connectivity_weights_countries_by_speakers(sources, monkeypatch, few_languages):
    from ltdi.collectors import connectivity as c
    monkeypatch.setattr(c, "DATA", few_languages)
    monkeypatch.setattr(c, "CONFIG", few_languages)
    url = lambda cc, key: c.API.format(countries=cc, ind=c.INDICATORS[key][0], src=2, when=c.INDICATORS[key][2])
    rows = {"internet": {"ET": [(2023, 20)], "ER": [(2022, 40), (2023, 60)]}, "population": {"ET": [(2024, 300)], "ER": [(2024, 100)]},
            "pop_growth": {"ET": [(2024, 0)], "ER": [(2024, 0)]}}
    sources({c.COUNTRIES: [{}, [{"iso2Code": x, "region": {"value": r}} for x, r in (("ET", "Africa"), ("ER", "Africa"), ("1W", "Aggregates"))]],
             **{url("ER;ET", k): [{}, [r for cc, s in by.items() for r in world_bank(cc, k, s)]] for k, by in rows.items()}})
    out = c.collect()
    assert values(out, "reach_voice_share") == {"aa": 0.3, "bb": 0.3}  # 75% at 20%, 25% at 60%
    assert "Weighted by speakers in 2 countries: ET, ER" in record(out, "reach_voice_share", "aa").note
    assert "Weighted by population" in record(out, "reach_voice_share", "bb").note
    written = {(r["country"], r["indicator"]): float(r["value"]) for r in csv.DictReader((few_languages / "countries.csv").open())}
    assert written["et", "internet"] == 20 and written["er", "internet"] == 60  # the latest year's


def test_internet_use_is_projected_with_care():
    from ltdi.collectors.connectivity import CAP, project
    assert project([(2023, 40)]) == 40                                    # one figure: no trend
    assert project([(2020, 50), (2021, 40), (2022, 30)]) == 30            # never downward
    assert project([(2020, 10), (2021, 30), (2022, 50)]) == pytest.approx(50 + 4 * 5 * 0.5 ** 0.5)  # at most 4 points a year
    assert project([(2020, 90), (2021, 95), (2022, 99)]) == CAP


def test_mobile_os_averages_months_and_weights_by_speakers_online(monkeypatch, few_languages):
    from ltdi.collectors import mobile_os as m
    month = "Date,Android,iOS,Other\n2026-10,90,10,0\n2026-11,80,20,0\n"
    assert m.parse(month) == {"android": 0.85, "ios": 0.15, "months": 2, "from": "2026-10", "to": "2026-11"}
    assert m.parse("<html>blocked</html>") is None
    assert m.months(__import__("datetime").date(2026, 3, 9)) == ("2025-03", "2026-02")
    (few_languages / "os.csv").write_text("country,android,ios,months,from,to,page\net,0.9,0.1,12,2025-12,2026-11,http://et\ner,0.5,0.5,12,2025-12,2026-11,http://er\n")
    (few_languages / "countries.csv").write_text("country,indicator,value\net,internet,20\ner,internet,60\net,population,300\ner,population,100\n")
    monkeypatch.setattr(m, "SOURCE", few_languages / "os.csv")
    monkeypatch.setattr(m, "DATA", few_languages)
    out = m.collect()
    assert values(out, "mobile_android_share") == {"aa": 0.7, "bb": 0.7}  # 15 speakers online in each country
    assert record(out, "mobile_ios_share", "aa").value == 0.3


def test_statcounter_pages_are_matched_by_name():
    from ltdi.collectors import mobile_os as m
    found, rest = m.pages('<option value="CI">C&ocirc;te d&#39;Ivoire</option><option value="BO">Bolivia, Plurinational State of</option>'
                          '<option value="QQ">Nowhere</option><a href="/os-market-share/mobile/cote-divoire">Cote d\'Ivoire</a>'
                          '<a href="/os-market-share/mobile/bolivia">Bolivia</a>')
    assert (found["ci"], found["bo"], found["us"]) == ("cote-divoire", "bolivia", "united-states-of-america")
    assert rest == {"qq": "Nowhere"}


CATALOGUE = """id,name,provider,language,type,format,hours,items
maria,Programmes,Radio Maria,Chichewa,Audio,.mp3,34.5,120
islam,Talks,Radio Islam,"Chichewa, some Arabic",Audio,.mp3,"1,000",9
yoneco,Health,YONECO,Chichewa,Audio & Text,.mp3,10,
times,News,The Times Group,Chichewa,Text,.txt,99,5
nyanthepa,News,Nyanthepa,Chisena,Audio,.mp3,,553
other,News,Someone,Nosuchlanguage,Audio,.mp3,7,1
shared,News,Someone,"Chichewa, Yao",Audio,.mp3,500,1
"""


def test_the_language_data_trust_is_listed_by_language(sources, monkeypatch, tmp_path, capsys):
    from ltdi.collectors import language_trust as trust
    monkeypatch.setattr(trust, "OUT", tmp_path / "trust.csv")
    sources({trust.COLLECTIONS: CATALOGUE})
    assert trust.collect() == []  # listed, never counted
    rows = {r["language"]: r["hours"] for r in csv.DictReader((tmp_path / "trust.csv").open())}
    assert rows == {"ny": "1044.5", "swk": "", "yao": ""}  # text isn't speech; a collection without hours, or shared by languages, adds none
    assert "Nosuchlanguage" in capsys.readouterr().out
    sources({trust.COLLECTIONS: "a,b\n1,2\n"})
    with pytest.raises(RuntimeError):
        trust.collect()
