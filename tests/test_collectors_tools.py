"""Collectors of free and open-source tools, test sets and parallel text, on made-up samples in each source's format."""
import json

import pytest

from ltdi import DATA
from .conftest import record, values


@pytest.fixture
def open_tools(sources, monkeypatch):
    from ltdi.collectors import open_tools as o
    trees = {o.TESSERACT: ["yor.traineddata", "chi_sim.traineddata", "osd.traineddata", "README.md"],
             o.DICTIONARIES: [".github", "util", "cy_GB", "sw_TZ"], o.LANGUAGETOOL: ["all", "ga", "ca"]}
    monkeypatch.setattr(o, "git_tree", lambda url, *a, **kw: trees[url])
    monkeypatch.setattr(o, "git_files", lambda *a: {"a.kps": '<Language ID="yo-Latn"/><Language ID="ig"/>', "b.kps": '<Language ID="yo"/>',
                                                    "braille.kps": '<Language ID="zu-Brai"/><Language ID="aab-Zzzz"/>'})
    monkeypatch.setattr(o, "_opusmt", lambda: {"sw"})
    card = lambda *ls: {"cardData": {"language": list(ls)}}
    sources({
        o.XKB_BASE: "<iso639Id>hau</iso639Id>", o.XKB_EXTRAS: "<iso639Id>chr</iso639Id>",
        o.FIREFOX: "cy\nzh-CN\nzh-TW\nga-IE\n",
        o.LIBREOFFICE: "completelangiso := \\\n\taf \\\n\tzh-CN \\\n\tcy \\\n\tyo \\\n",
        o.LIBREOFFICE_STATS: {"results": [{"code": "af", "translated_percent": 95}, {"code": "zh_Hans", "translated_percent": 99},
                                          {"code": "cy", "translated_percent": 12}], "next": None},
        o.WORDPRESS: {"translations": [{"language": "cy"}, {"language": "zh_HK"}]},
        o.EASYOCR: "latin_lang_list = ['cy','fr']\ndevanagari_lang_list = ['mah',\n 'ang']\nother = ['zu']",
        o.SURYA: "| `cy` | Welsh |\n| code | Language |", o.GLOTLID: "| 1 | yor_Latn | 0.9 |\n| | zul_Latn |",
        o.CLD3: "| yo | Yoruba |\n| zh-Latn | Chinese |", o.AFROLID: "ISO\tName\nyor\tYoruba\n\nzul\tZulu\n",
        o.ESPEAK: "| Bantu | `sw` | Swahili |", o.PIPER: "* `ar_JO`\n* `cy_GB`",
        o.COSYVOICE_API: card("zh", "en"), o.COHERE_ASR_API: card("fr", "yue"),
        o.SEAMLESS: "text_source_language_codes = ['yor', 'arz', X]\ns2st_target_language_codes = ['cym']\nn = 3",
        o.MINT: {"MinT": {"en": ["yo", "ig"]}}, o.TARTUNLP: {"domains": [{"languages": ["et-vro", "et-en"]}]},
        o.INDICTRANS2: "(zul_Latn) Here is the list of languages supported by the IndicTrans2 models:\n<td>Hindi (hin_Deva)</td></table> (yor_Latn)",
        o.APERTIUM: {"responseData": [{"sourceLanguage": "cat", "targetLanguage": "oci_aran"}]},
    })
    return o


def test_open_tools_reads_every_list(open_tools):
    out = open_tools.collect()
    want = {
        "kb_open_keyman": {"yo", "ig"}, "kb_open_xkb": {"ha", "chr"},
        "ui_firefox": {"cy", "cmn", "ga"}, "ui_libreoffice": {"af", "cmn", "en"}, "ui_wordpress": {"cy", "cmn", "en"},  # Welsh is 12% done
        "ocr_open_tesseract": {"yo", "cmn"}, "ocr_open_easyocr": {"cy", "fr", "mag", "anp"}, "ocr_open_surya": {"cy"},
        "proof_hunspell": {"cy", "sw"}, "proof_languagetool": {"ga", "ca"},
        "lid_glotlid": {"yo"}, "lid_cld3": {"yo", "cmn"}, "lid_afrolid": {"yo", "zu"},
        "tts_open_espeak": {"sw"}, "tts_open_piper": {"apc", "cy"}, "tts_open_cosyvoice": {"cmn", "en"}, "asr_open_cohere": {"fr", "yue"},
        "asr_open_seamless": {"yo", "arz"}, "tts_open_seamless": {"cy"}, "mt_open_seamless": {"yo", "arz"},
        "mt_open_mint": {"en", "yo", "ig"}, "mt_open_tartunlp": {"et", "vro", "en"}, "mt_open_opusmt": {"sw"},
        "mt_open_indictrans2": {"hi"}, "mt_open_apertium": {"ca", "oc"},
    }
    got = {ind: set(values(out, ind)) for ind in want}
    assert got == want
    assert set(open_tools.SOURCES) == set(want)
    assert record(out, "kb_open_keyman", "yo").note == "2 keyboard packages"
    assert len(values(out, "mt_open_madlad")) > 100


# --- Parallel text (opus.py) ---------------------------------------------------------------------------

def test_opus_counts_mined_text_at_the_share_in_the_language(sources, parts, monkeypatch):
    from ltdi.collectors import opus
    kept = parts(opus)
    monkeypatch.setattr(opus, "smol", lambda: {"yo": {"gatitos": 4000}})
    monkeypatch.setattr(opus, "checked", lambda code_of: {("yo", "NLLB"): 0.25})
    monkeypatch.setattr(opus, "other_pairs", dict)
    listed = lambda label, other, **corpora: [{"source": other, "target": label, "corpus": c, "alignment_pairs": n} for c, n in corpora.items()]
    page = lambda label: opus.API.format(label=label)
    sources({opus.LANGUAGES: {"languages": ["en", "yo", "yo_NG", "zzzz"]},  # filed as en-yo, and other pairings beside
             page("yo"): {"corpora": listed("yo", "en", NLLB=1000, Bible=300, Empty="") + listed("yo", "fr", Bible=9000)},
             page("yo_NG"): {"corpora": listed("yo_NG", "en", Bible=900, NLLB=10)}})
    out = opus.collect()
    assert values(out, "parallel_sentences") == {"en": opus.ENGLISH_NOMINAL, "yo": 250 + 900 + 4000}  # each corpus once, the larger
    note = record(out, "parallel_sentences", "yo").note
    assert "2 corpora; 53% web-mined" in note and "NLLB 25%" in note and "OPUS codes yo, yo_NG" in note
    assert {(p[2], p[3]) for p in kept["parts"]} == {("NLLB", 250), ("Bible", 900), ("GATITOS", 4000)}


def test_opus_counts_a_corpus_without_english_once_and_only_then(sources, parts, monkeypatch):
    from ltdi.collectors import opus
    kept = parts(opus)
    monkeypatch.setattr(opus, "smol", dict)
    monkeypatch.setattr(opus, "checked", lambda code_of: {})
    monkeypatch.setattr(opus, "other_pairs", lambda: {"eu": [("Elhuyar", "eu", "es"), ("Bible", "eu", "es")]})
    listed = lambda other, **corpora: [{"source": "eu", "target": other, "corpus": c, "alignment_pairs": n} for c, n in corpora.items()]
    sources({opus.LANGUAGES: {"languages": ["en", "eu"]}, opus.API.format(label="eu"): {
        "corpora": listed("en", Bible=300) + listed("es", Bible=900, Elhuyar=5000, Other=70)}})
    out = opus.collect()
    assert values(out, "parallel_sentences")["eu"] == 300 + 5000  # not the Bible's Spanish pairs, nor a corpus not listed
    assert "1 corpora; plus Elhuyar's 5,000 pairs with Spanish" in record(out, "parallel_sentences", "eu").note
    assert {(p[2], p[3], p[6]) for p in kept["parts"]} == {("Bible", 300, ""), ("Elhuyar", 5000, "Paired with Spanish")}


def test_opus_language_check_accepts_close_relatives_only():
    from ltdi.collectors.opus import counts_as
    assert counts_as("sr", "hrv_Latn") and counts_as("sw", "swh_Latn") and counts_as("yo", "yor_Latn")
    assert not counts_as("yo", "ibo_Latn") and not counts_as("ms", "ind_Latn")


# --- Test sets -----------------------------------------------------------------------------------------

def test_benchmarks_reads_each_sets_way_of_naming_languages(sources, monkeypatch, tmp_path):
    from ltdi.collectors import benchmarks as b
    from ltdi.records import Record, write_records
    write_records(tmp_path / "records" / "belebele.csv", [Record("ig", "belebele", 1, "bool", "Belebele", "u")])
    monkeypatch.setattr(b, "DATA", tmp_path)
    trees = {b.NTREX_REPO: ["newstest2019-ref.yor.txt", "newstest2019-ref.eng-GB.txt", "newstest2019-src.eng.txt", "README"],
             b.EUROEVAL_REPO: ["__init__.py", "languages.py", "welsh.py", "faroese.py"]}
    monkeypatch.setattr(b, "git_tree", lambda url, *a, **kw: trees[url])
    names = {"bouquet": ["yor_Latn", "arz_Arab_cair", "Met-BOUQuET", "all"], "wmt24pp": ["en-sw_KE", "en-zh_CN"],
             "include": ["Tagalog", "North Macedonian"], "global_piqa": ["cls_deva", "yor_latn"], "mmmlu": ["default", "YO_NG"]}
    configs = {b.API.format(repo): {"cardData": {"configs": [{"config_name": c} for c in names.get(k, [])]}} for k, (_, repo) in b.HF.items()}
    sources({**configs, b.GSB_RAW: "| EGY | Arabic |\n| YUE | Cantonese |", b.API.format(b.SUNBIRD_REPO): {"cardData": {"language": ["lug", "ach"]}},
             b.ALM_STATS: {"statistics": [{"column_name": "Category"}, {"column_name": "Language", "column_statistics": {"frequencies": {"Welsh": 221, "Saudi Arabic": 222, "Kurdish": 180, "Chinese (Simplified)": 251}}}]},
             b.SEAHELM_RAW: "tasks:\n  jv: [a]\n  th: [b]\n",
             b.AMERICAS25_RAW: "## Languages\n| aym | Aymara |\n## Data\n| yor |", b.AMERICAS26_RAW: "Yucatec Maya\n## Languages\nGuarani (grn)\n## Data\n(yor)"})
    out = b.collect()
    want = {"bouquet": {"yo", "arz"}, "wmt24pp": {"en", "sw", "cmn"}, "include": {"en", "fil", "mk"}, "global_piqa": {"sa", "yo"}, "mmmlu": {"en", "yo"},
            "ntrex": {"en", "yo"}, "euroeval": {"cy", "fo"}, "gigaspeechbench": {"en", "cmn", "arz", "yue"}, "sunbird_speech": {"lg", "ach"},
            "seahelm": {"jv", "th"}, "americasnlp": {"es", "ay", "yua", "gn"}, "alm_bench": {"cy", "ars", "ckb", "cmn"}, "belebele": {"ig"}, "fleurs": set(), "xnli": set()}
    assert {k: set(values(out, f"bench_{k}")) for k in want} == want
    assert record(out, "eval_benchmarks", "yo").value == 4
    assert record(out, "eval_benchmarks", "ig").note == "Belebele"


def test_the_small_lists_read_their_tables(sources):
    from ltdi.collectors import belebele, flores200, flores_plus, oldi_seed, omnilingual
    files = lambda *names: [{"type": "file", "path": f"x/{n}"} for n in names] + [{"type": "directory", "path": "x/y"}]
    sources({flores200.URL: "| Yoruba | yor_Latn\n| Chinese | zho_Hans\nyor_Latn is a code",
             belebele.URL: "| yor_Latn | Yoruba |\narb_Arab | Arabic |\n",
             flores_plus.API.format(split="dev"): files("yor_Latn.jsonl", "apc_Arab_nort3139.jsonl", "README.md"),
             flores_plus.API.format(split="devtest"): files("zul_Latn.jsonl"),
             oldi_seed.API: files("eng_Latn.jsonl", "fur_Latn.jsonl"),
             omnilingual.URL: "Language,CER\nyor_Latn,3\naae_Latn,9\n"})
    assert set(values(flores200.collect(), "mt_open_nllb")) == {"yo", "cmn"}
    assert set(values(belebele.collect(), "belebele")) == {"yo", "ar"}
    assert set(values(flores_plus.collect(), "flores_plus")) == {"yo", "apc", "zu"}
    assert set(values(oldi_seed.collect(), "oldi_seed")) == {"fur"}  # translated from English, so not English's
    assert {"yo"} <= set(values(omnilingual.collect(), "asr_open_omnilingual"))


def test_corpuscrawler_takes_the_larger_of_a_languages_lists(sources):
    from ltdi.collectors import corpuscrawler as c
    rows = "| `az` | Azerbaijani | 3.5M |\n| `az-Cyrl` | Azerbaijani (Cyrillic) | 20K |\n"
    sources({c.README: rows})
    with pytest.raises(RuntimeError, match="only 1 languages"):
        c.collect()
    codes = [l["iso_639_3"] for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8")) if l["iso_639_3"]][:1200]
    sources({c.README: rows + "".join(f"| `{x}` | Name | 7 |\n" for x in codes)})
    out = c.collect()
    assert record(out, "wordlist_corpuscrawler", "az").value == 3_500_000
    assert record(out, "wordlist_corpuscrawler", "az").url == c.LIST.format(code="az")


def test_sldr_counts_locales_with_a_character_set(monkeypatch, tmp_path):
    from ltdi.collectors import sldr
    for name, body in {"k/kab": "<exemplarCharacters>a</exemplarCharacters>", "k/kab_Tfng": "<exemplarCharacters>x</exemplarCharacters>",
                       "y/yo": "<ldml/>", "p/pa_Arab": "<exemplarCharacters>p</exemplarCharacters>"}.items():
        f = tmp_path / "sldr" / f"{name}.xml"
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(body)
    monkeypatch.setattr(sldr, "_clone", lambda *a, **kw: tmp_path)
    out = sldr.collect()
    assert values(out, "sldr_locale") == {"kab": 1, "pnb": 1}
    assert record(out, "sldr_locale", "kab").url.endswith("/k/kab.xml")


def test_translation_scores_skip_other_scripts_and_scripts_that_dont_compare(monkeypatch):
    from ltdi.collectors import mt_quality as m
    got = m._scores([("yor_Latn", 30.5), ("zho_Hans", 40.0), ("pan_Arab", 20.0), ("arb_Latn", 5.0), ("arb_Arab", 55.0)])
    assert got["yo"] == 30.5 and got["ar"] == 55.0 and "cmn" not in got


def test_lists_kept_by_hand_all_resolve(parts):
    from ltdi.collectors import open_llms, translate_app
    kept = parts(translate_app)
    out = translate_app.collect()
    assert not translate_app.UNRESOLVED.get("mt_google")
    assert kept["entries"]["mt_google"] >= len(values(out, "mt_google")) > 200
    assert {r.indicator for r in open_llms.collect()} == {m[0] for m in open_llms.MODELS}  # it raises for a code that doesn't resolve


def test_noto_fonts_are_checked_by_the_fullest_account_of_a_languages_letters():
    from ltdi.collectors import fonts as f
    cmaps = {"NotoSans": {ord(c) for c in "abcdé"}, "NotoSansX": {ord(c) for c in "ab"}}
    assert f.by_letters({"a", "é"}, cmaps) == (True, "Displayed with NotoSans")
    ok, note = f.by_letters({"a", "ẹ"}, cmaps, also="; more")
    assert not ok and note == "No Noto font has ẹ (U+1EB9) (closest: NotoSans); more"
    assert f.by_script("", {}) == (False, "No script recorded")
    assert f.by_script("adlm", {"adlm": ["NotoSansAdlam"]})[0] and not f.by_script("xxxx", {})[0]


def test_documentation_goes_by_glottocode_then_iso_code(sources):
    from ltdi import documentation as d
    head = "ID,Glottocode,ISO639P3code,Language_level_ID\n"
    sources({d.WALS_URL: head + "ger,stan1295,deu,\ngbl,stan1295,deu,\nxyz,,yor,\n",
             d.GRAMBANK_URL: head + "stan1295,stan1295,deu,stan1295\nchao1238,chao1238,,minn1241\n",
             d.LEXIBANK_URL: "Glottocode,ISO639P3code,Dataset,Concepts\nstan1295,deu,A,100\nstan1295,deu,B,250.0\nstan1295,deu,B,\n"})
    wals = d.ByLanguage.ids(d.WALS_URL)
    assert wals.of("stan1295", "yor") == ["ger", "gbl"]  # its Glottocode first
    assert wals.of("", "yor") == wals.of("nope1234", "yor") == ["xyz"]
    assert wals.of("", "") is None
    assert d._lexibank().of("stan1295", "") == [250, 2]
    assert d._grambank_dialects() == {"minn1241": ["chao1238"]}
