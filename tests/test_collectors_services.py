"""The vendors' language lists, on made-up pages in each vendor's format: what each parser reads, and that one
page that has changed leaves the others' lists alone. (tests/test_vendor_pages.py checks the real pages, where
they're cached.)"""
import base64

import pytest

from .conftest import record, values


def table(head, *rows, heading=""):
    cells = lambda tag, r: "<tr>" + "".join(f"<{tag}>{c}</{tag}>" for c in r) + "</tr>"
    return (f"<h2>{heading}</h2>" if heading else "") + "<table>" + cells("th", head) + "".join(cells("td", r) for r in rows) + "</table>"


def lines(*ls):
    return "".join(f"<p>{l}</p>" for l in ls)


def section(id, *items):
    return f'<section id="{id}"><h2>{id}</h2><ul>' + "".join(f"<li>{i}</li>" for i in items) + "</ul></section>"


# --- Google, Microsoft, Apple, Amazon (vendors.py) --------------------------------------------------

@pytest.fixture
def vendor_pages(sources, monkeypatch):
    from ltdi.collectors import vendors as v
    monkeypatch.setattr(v, "_country_codes", lambda: {"united arab emirates": "ae", "nigeria": "ng", "canada": "ca", "hong kong": "hk"})
    apple = "".join(section(i, *items) for i, items in {
        "dictation": ["Arabic (United Arab Emirates)", "English (UK)"], "quicktype-keyboard-language-support": ["Yoruba", "Welsh"],
        "quicktype-keyboard-autocorrection": ["Welsh"], "quicktype-keyboard-predictive-typing": ["Welsh"],
        "quicktype-keyboard-multilingual-typing": [], "quicktype-keyboard-quickpath": [], "live-text-live-text": ["French"],
        "accessibility-voiceover": ["Arabic (United Arab Emirates)"], "translate-translate-app": ["French"],
        "system-language-system-language": ["French", "Elvish"], "siri": ["Canada (English, French)", "Japan", "Atlantis"]}.items())
    pages = {
        v.GOOGLE_STT: table(["Location", "Name", "BCP-47"], ["global", "Yoruba (Nigeria)", "yo-NG"], ["eu", "Yoruba (Nigeria)", "yo-NG"], ["global", "English", "en-GB"]),
        v.GOOGLE_TTS[0]: table(["Language", "Voice type", "Language code", "Voice name"], ["English (US)", "x", "en-US", "en-US-Neural2-A"],
                               ["English (US)", "x", "en-US", "en-US-Wavenet-B"], ["Arabic", "x", "ar-EG", "Achernar"]),
        v.GOOGLE_TTS[1]: table(["Language", "BCP-47 Code"], ["Hindi", "hi-IN"], heading="Language availability"),
        v.GOOGLE_TTS[2]: table(["Language", "BCP-47 code", "Launch readiness"], ["Hindi", "hi-IN", "GA"], ["Thai", "th-TH", "Preview"], heading="Available languages"),
        v.GOOGLE_TTS[3]: "## Models\n| Skip | \u2714 |\n## Supported languages\n| Language | A |\n| Swahili | \u2714 |\n| Zulu | |\n## Limits\n| Thai | \u2714 |",
        v.GOOGLE_OCR: table(["Language", "languageHints code"], ["French", "fr"], heading="Supported languages")
                      + table(["Language", "languageHints code"], ["French", "fr"], ["Yoruba", "yo"], heading="Experimental languages"),
        v.GBOARD: lines("Find supported languages", "Yoruba", "Not A Language", "Android phone", "Welsh"),
        v.GEMINI: table(["French", "Hindi<br>Swahili"], heading="Supported languages for Gemini"),
        v.YOUTUBE: "<p>Automatic captions are available in English, Cantonese/Hong Kong, and Hindi. More soon.</p>",
        v.AZURE_SPEECH + "?tabs=stt": table(["Locale (BCP-47)", "Language", "Real-time transcription support", "Custom speech support"],
                                            ["fr-FR", "French", "✅", "Labeled audio"], ["zu-ZA", "Zulu", "No", "Pronunciation"])
                                      + table(["Language code", "Language", "MAI"], ["yo-NG", "Yoruba", "✅"], heading="MAI-Transcribe"),
        v.AZURE_SPEECH + "?tabs=tts": table(["Locale (BCP-47)", "Language"], ["ar-EG", "Arabic (Egypt)"], heading="Text to speech voices"),
        v.AZURE_MT: table(["Language", "Language code", "Cloud – Text translation and Document translation", "Dictionary"],
                          ["French", "fr", "✔", "✔"], ["Kurdish (Central)", "ku", "✔", ""], ["Klingon", "yo", "", ""], heading="Translation")
                    + table(["Language", "Language Code", "Supported for source language?", "Supported for target language?"],
                            ["French", "fr", "Yes", "Yes"], ["Kurdish (Central)", "ku", "Yes", "No"], heading="Document translation"),
        v.AZURE_OCR: table(["Language", "Code", "Language", "Code"], ["French", "fr", "Punjabi (Arabic)", "pa"], heading="Printed text")
                     + table(["Language", "Code"], ["French", "fr"], heading="Handwritten text"),
        v.SWIFTKEY: lines("The following list is regularly updated.", "Yoruba", "(* = no Flow)"),
        v.COPILOT: lines("What languages are currently supported in Microsoft Copilot prompts and responses?", "French",
                         "Hindi (work accounts only)", "Copilot Voice languages",
                         "The following spoken languages are supported for voice conversations with Copilot in a personal Microsoft account.",
                         "Welsh", "What causes an unsupported-language error?"),
        v.OFFICE: "".join(table(["Language", "Culture (ll-cc)", "Extent of localization", "Description"], r, heading=r[0]) for r in (
            ["French", "fr-fr", "Full", "Includes display and proofing"], ["Welsh", "cy-gb", "Partial", "Display only. Does not include proofing tools"],
            ["Yoruba", "yo-ng", "Proofing Tools only", ""], ["French", "fr-fr", "Partial", "An older version"], ["Zulu", "zu-za", "Full", "An older version"])),
        v.WINDOWS: table(["Language/region", "Language/region tag"], ["French", "fr-FR"], heading="Language Packs")
                   + table(["Language/region", "Language/region tag"], ["Yoruba", "yo-NG"], ["French", "fr-FR"], heading="Language Interface Packs"),
        v.APPLE: apple,
        v.TRANSCRIBE: table(["Language", "Language code"], ["Zulu", "zu-ZA"], heading="Supported languages"),
        v.POLLY: table(["Language", "Language code"], ["Arabic (Gulf)", "ar-AE"]),
        v.AMAZON_MT: table(["Language", "Language code"], ["Hausa", "ha"], heading="Supported languages"),
        v.ALEXA: table(["Locale code", "Language"], ["ar-SA", "Arabic (SA)"]),
    }
    sources(pages)
    return pages


def test_vendors_reads_each_companys_lists(vendor_pages, capsys):
    from ltdi.collectors import vendors as v
    out = v.collect()
    have = lambda ind: set(values(out, ind))
    assert have("asr_google") == {"yo", "en"}
    assert have("tts_google") == {"en", "arz", "ar", "hi", "th", "sw"}  # an Egyptian voice counts for Arabic too
    assert values(out, "tts_google_voice_types") == {"en": 2, "arz": 1, "hi": 2, "th": 1, "sw": 1}
    assert record(out, "tts_google_voice_types", "en").note == "Has: Neural2, WaveNet"
    assert values(out, "ocr_google_level") == {"fr": 2, "yo": 1} and record(out, "ocr_google", "yo").note == "Experimental"
    assert have("kb_gboard") == {"yo"} and have("llm_app_gemini") == {"fr", "hi", "sw"}
    assert have("asr_youtube") == {"en", "yue", "hi"}

    assert have("asr_azure") == {"fr", "yo"}  # Zulu's row has custom speech only
    assert record(out, "asr_azure_features", "fr").note == "Has: custom speech with labeled audio, real-time"
    assert have("tts_azure") == {"arz", "ar"}
    assert values(out, "mt_azure_features") == {"fr": 2, "ckb": 0.5} and have("mt_azure") == {"fr", "ckb"}
    assert have("ocr_azure") == {"fr", "pnb"} and have("ocr_azure_handwriting") == {"fr"}
    assert have("llm_app_copilot") == {"fr", "cy"} and have("kb_swiftkey") == {"yo"}
    assert values(out, "ui_office_level") == {"fr": 2, "cy": 1} and have("proof_office") == {"fr", "yo"}
    assert "stay in another language" in record(out, "ui_office_level", "cy").note
    assert values(out, "ui_windows_level") == {"fr": 2, "yo": 1}

    assert have("asr_apple") == {"afb", "en"} and have("tts_apple") == {"afb", "ar"}
    assert have("kb_apple") == {"yo", "cy"} and values(out, "kb_apple_features") == {"cy": 2}
    assert have("va_siri") == {"en", "fr", "ja"} and have("ui_ios") == {"fr"}
    assert have("asr_amazon") == {"zu"} and have("tts_amazon") == {"afb", "ar"} and have("mt_amazon") == {"ha"}
    assert set(v.ALEXA_PLUS) < have("va_alexa")

    assert v.PENDING["asr_google"] == 2 and v.PENDING["kb_gboard"] == 2  # entries, not languages
    said = capsys.readouterr().out
    assert "kb_gboard: 1 names not resolved, e.g. Not A Language" in said and "Atlantis" in said


@pytest.mark.parametrize("change", ["gone", "reworded"])
def test_a_page_that_has_changed_keeps_its_last_records(vendor_pages, sources, change, capsys):
    from ltdi import DATA
    from ltdi.collectors import vendors as v
    from ltdi.records import read_records
    sources({v.GBOARD: "" if change == "gone" else lines("Our new page", "Yoruba"),
             v.GOOGLE_TTS[3]: "" if change == "gone" else "## New layout"})
    out = v.collect()
    last = read_records(DATA / "records" / "vendors.csv")
    for ind in ("kb_gboard", "tts_google", "tts_google_voice_types"):
        assert values(out, ind) == values([r for r in last if r.language != "*"], ind)
        assert f"warning: {ind}" in capsys.readouterr().out or ind != "kb_gboard"
    assert set(values(out, "asr_google")) == {"yo", "en"}  # the others are still read
    assert "kb_gboard" not in v.PENDING


# --- Speech specialists (speech_vendors.py) ----------------------------------------------------------

def test_elevenlabs_reads_lists_and_error_bands(sources, monkeypatch):
    from ltdi.collectors import speech_vendors as s
    monkeypatch.setattr(s, "WER", {})
    monkeypatch.setattr(s, "V3_ONLY", set())
    sources({s.ELEVEN_STT: "## Supported languages\nAfrikaans (afr), Fula (Pulaar) (ful) and Zulu (zul)\n### Breakdown\n"
                           "#### Excellent (≤ 5% WER)\n\nAfrikaans (afr)\n\n#### Moderate (>25% to ≤50% WER)\n\nZulu (zul), Yoruba (yor)\n\n## FAQ\n",
             s.ELEVEN_TTS_V4: "Which languages does Eleven v4 support?\nAfrikaans (afr)\n> **Note**",
             s.ELEVEN_TTS: "The Eleven v3 model supports Afrikaans (afr), Hausa (hau)\n> **Note**"})
    asr, tts, n_asr, n_tts = s.elevenlabs()
    assert asr == {"af", "ff", "zu", "yo"} and n_asr == 4  # Yoruba is in the breakdown only
    assert tts == {"af", "ha"} and s.V3_ONLY == {"ha"} and n_tts == 2
    assert {c: b[0] for c, b in s.WER["asr_elevenlabs_wer"].items()} == {"af": 2.5, "zu": 37.5, "yo": 37.5}


def test_deepgram_reads_the_models_and_the_multilingual_list(sources):
    from ltdi.collectors import speech_vendors as s
    sources({s.DEEPGRAM_STT: "## Nova-3\n| `nova-3` | English: `en`, `en-US` Catalan1: `ca` Multilingual (English, Hindi, and Xhosa): `multi` |\n"
                             "| other | Thai: `th` |\n## Deepgram Whisper Cloud\n| `nova-2` | Zulu: `zu` |",
             s.DEEPGRAM_TTS: "## Language support\n* **English (en)**\n* **Spanish (es)**\n> **Info**"})
    asr, tts, n_asr, n_tts = s.deepgram()
    assert {"en", "ca", "hi", "xh"} <= asr and not asr & {"th", "zu"}
    assert tts == {"en", "es"} and n_tts == 2


def test_speechmatics_leaves_out_bilingual_packs(sources):
    from ltdi.collectors import speech_vendors as s
    sources({s.SPEECHMATICS: "## Transcription languages\n| Automatic | `auto` |\n| Welsh | `cy` |\n| English & Mandarin | `cmn_en` |\n"
                             "| Tagalog (Filipino) & English bilingual | `tl` |\n## Medical languages\n| French | `fr` |"})
    assert s.speechmatics() == ({"cy", "fil"}, 2)


# --- docs_vendors.py -----------------------------------------------------------------------------------

def test_docs_vendors_parsers(sources):
    from ltdi.collectors import docs_vendors as d
    sources({
        d.ABBYY: "| Id | Language | OCR |\n| 1 | [Welsh](x) | + |\n| 2 | Armenian (Western)[1](y) | + |\n| 3 | Zapotec | + |\n| 4 | French | - |\n| 5 | Cobol | + |",
        d.MISTRAL: "<h2>Language models</h2><td>European</td><td>French, German and Welsh</td><h2>OCR</h2><td>African</td><td>Swahili</td><h2>Performance</h2><td>African</td><td>Zulu</td>",
        d.COHERE_LLM: "The model was trained on 3 languages: English, French and Hindi.\nMore",
        d.COHERE_MT: "Supported Languages\n\n* French\n* Welsh\n\n## Getting Started\n* Zulu",
        d.XAI_STT: "## Supported languages\n\n| Language | Code | Language | Code |\n| French | `fr` | Any | `auto` |\n\nregional codes: `ar` (Egyptian Arabic, `ar-EG`) | `ar-AE` (Emirati Arabic)",
        d.XAI_TTS: "| Language | Language Code |\n|---|---|\n| Hindi | `hi` |\n\n| Thai | `th` |",
        d.BIXBY: "<p>Bixby supports 3 languages: English (India, UK), French, Hindi. Regions in parentheses vary.</p>",
        d.ANDROID: ")]}'\n" + "".join(f'"name": "{n}",\n' for n in ("values", "values-sw", "values-in", "values-rm-rCH", "values-zh-rHK", "values-land", "values-b+sr+Latn")),
    })
    assert d.abbyy() == ({"cy", "hyw"}, 4)
    assert d.mistral() == ({"fr", "de", "cy", "en"}, 3, {"sw"}, 1)
    assert d.cohere() == ({"en", "fr", "hi"}, 3, {"fr", "cy"}, 2)
    assert d.xai() == ({"fr", "ar", "arz", "afb"}, 1, {"hi"}, 1)
    assert d.bixby() == ({"en", "fr", "hi"}, 3)
    assert d.android() == ({"en", "sw", "id", "cmn", "sr"}, 5)


def test_docs_vendors_keeps_a_failed_vendors_records_and_refuses_a_short_list(sources, parts, monkeypatch):
    from ltdi.collectors import docs_vendors as d
    parts(d)
    from ltdi import DATA
    from ltdi.records import read_records
    last = [r for r in read_records(DATA / "records" / "docs_vendors.csv") if r.language != "*"]
    out = d.collect()  # every page unreachable: everything as last recorded
    for ind in d.META:
        assert values(out, ind) == values(last, ind)
    sources({d.BIXBY: "<p>Bixby supports 1 languages: French. Regions in parentheses vary.</p>"})
    with pytest.raises(RuntimeError, match="va_bixby: only 1 languages"):
        d.collect()


# --- more_vendors.py ------------------------------------------------------------------------------------

def test_more_vendors_parsers(sources):
    from ltdi.collectors import more_vendors as m
    chrome = 'x kSupportedSpellCheckerLanguages[] = { {"en-GB", "en-GB-10-1"}, {"en-US", "en-US-10-1"}, {"sh", "sh-4-0"}, }; {"fr", "no"}'
    sources({
        m.CHROME: base64.b64encode(chrome.encode()),
        m.MACOS: section("keyboard-autocorrection", "Chinese (Simplified) - not available in China mainland", "French"),
        m.GRAMMARLY: "<p>Grammarly offers writing support for English, French, and Spanish. It is</p>",
        m.VOXTRAL: "#### STT languages\n\n| Language | Code |\n|---|---|\n| Welsh | `cy` |\n\n#### TTS languages\n\n| Language | Code |\n|---|---|\n| Hindi | `hi_IN` |\n\nend",
        m.GEMINI_LIVE: "## Supported languages\n| Hindi | `hi` | English | `en`, `en-US` |\n## Next\n| Thai | `th` |",
        m.TEXTRACT: "| Category 3 | French, Chinese (Simplified and Traditional), Welsh |",
        m.NOVA: "Optimized for these 3 languages: English, French, Hindi.* Others may work",
        m.COMPREHEND: "| af | Afrikaans |\n| zh-TW | Chinese (Traditional) |\n| Code | Language |",
        m.GALAXY_AI: "<p>Writing Assist supported languages: English, French, Hindi</p>",
        m.GALAXY_NEWS: "<p>Galaxy AI supports 2 languages: Arabic, Chinese (China mainland, Hong Kong). Regions in parentheses</p>",
        m.AZURE_LID: table(["Language", "Language Code"], ["Welsh", "cy"], ["Hausa", "xx-none"], heading="Languages supported by Language Detection"),
        m.GROK: '{"title":"Languages","summary":"EN","items":[{"a":1,"rawText":"English, French, Hindi"}]}',
    })
    assert m.chrome() == ({"en", "hr", "sr", "bs"}, 2)
    assert m.apple_section(m.MACOS, "keyboard-autocorrection") == ["Chinese (Simplified)", "French"]
    assert m.grammarly() == ["English", "French", "Spanish"]
    assert m.voxtral() == ([("Welsh", "cy")], [("Hindi", "hi_IN")])
    assert m.gemini_live() == ({"hi", "en"}, 2)
    assert m.textract() == ["French", "Chinese", "Welsh"]
    assert m.nova() == ["English", "French", "Hindi"] == m.grok() == m.galaxy_ai("Writing Assist")
    assert m.comprehend() == ({"af", "cmn"}, 2)
    assert m.galaxy_translation() == ["Arabic", "Chinese"]
    assert m.azure_lid() == ({"cy", "ha"}, 2)


def test_alibaba_counts_named_varieties_of_chinese(sources):
    from ltdi.collectors import more_vendors as m
    sources({m.ALIBABA_ASR: lines("Intro", "Models and languages", "model-a, model-b: Chinese (Mandarin, Cantonese, Wu; plus regional accents such as Henan), English, French",
                                  "model-c: Chinese (Mandarin, Cantonese), Hindi", "Note that Thai, Lao are not supported", "Thank you!", "x: Welsh, Zulu")})
    got, _ = m.alibaba(m.ALIBABA_ASR, "Models and languages", "Thank you!", "asr_alibaba")
    assert got == {"cmn", "yue", "hi"}


# --- Lists copied by hand -----------------------------------------------------------------------------

def test_every_name_in_the_hand_copied_lists_is_a_language(parts):
    from ltdi.collectors import llm_lists, openai_docs, regional
    from ltdi.collectors.vendors import UNRESOLVED
    kept = parts(llm_lists, openai_docs)
    for m in (openai_docs, llm_lists):
        out = m.collect()
        assert not {i: n for i, n in UNRESOLVED.items() if n}
        assert {r.value for r in out} <= {0, 1}
    assert kept["entries"]["llm_app_claude"] == 35
    groups = {"son", "syr"}  # Songhay and Syriac, as Baidu and Alibaba list them: groups of languages, credited to none
    for ind, _, _, labels, names in regional.LISTS:
        have, missing = regional.resolved(labels, names, ind.startswith(regional.SPEECH))
        assert set(missing) <= groups, (ind, missing)
        assert len(have) > 0.9 * len(set(labels)), ind
    got = regional.collect()
    assert record(got, "mt_bhashini", "xnr").retrieved == regional.RETRIEVED_BY["bhashini"]
    khaya = values(got, "asr_khaya")
    assert "ak" in khaya and "atw" not in khaya  # Khaya's own code for Akuapem Twi, not Atsugewi in California
