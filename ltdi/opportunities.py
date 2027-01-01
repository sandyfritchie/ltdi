"""Opportunities: where an intervention would most improve a language's support.

Each rule compares what a language has with what the technology needs (after
van Esch, Ritchie et al. 2024, section 2: keyboards need text and a character
set; speech recognition needs transcribed audio; TTS needs clean speech;
translation needs parallel text) and proposes one of three kinds of action:

  share     Share or ship: launch the product, or open what exists
  improve   Improve: support exists but quality lags
  collect   Collect: the data really is scarce

Missing benchmarks and locale data don't make cards of their own, since they change nothing for
speakers directly: they join the "still needed" list of the technology they hold back (FOLD).

Priority = reach x gap x need x the technology's weight in the index (see rank): the impact on the
language's community if the technology existed. Effort is shown beside it as a T-shirt size
(EFFORT), judged from what the open world already offers for the language, and only breaks ties. Wording is neutral about vendors: it names platforms and
open resources, never companies.
"""

from __future__ import annotations

import functools
import math
from functools import lru_cache

from . import CONFIG, read_csv
from .config import load_config, services
from .records import Record
from .quality import TEST_NAMES, Counted, bands

TYPES = {
    "share": {"label": "Share or ship", "workstream": "Tools for builders"},
    "improve": {"label": "Improve", "workstream": "Tools for builders"},
    "collect": {"label": "Collect", "workstream": "Open language data"},
    "measure": {"label": "Measure", "workstream": "Evaluation"},
    "standardise": {"label": "Standardise", "workstream": "Standards and localisation"},
}

TEAMS = {
    "keyboards": "Keyboards",
    "speech": "Speech-to-text",
    "tts": "Text-to-speech",
    "translation": "Translation",
    "llm": "Language models",
    "data": "Data collection",
    "evaluation": "Evaluation and benchmarks",
    "standards": "Standards and localisation",
    "ocr": "Text recognition (OCR)",
    "proofing": "Spelling and grammar",
    "assistants": "Voice assistants",
    "funding": "Funding",
}

# Open LLMs made for a region's languages (collectors/open_llms.py)
OPEN_REGIONAL_LLM = ["llm_open_afriquellm", "llm_open_sunflower", "llm_open_inkuba", "llm_open_sealion", "llm_open_sailor", "llm_open_sarvam"]

# A voice assistant's starter kit: the open models its effort is judged from (speech-to-text, text-to-speech
# and LLMs; see EFFORT), then open speech to adapt them with
VA_KIT = ["asr_open_omnilingual", "asr_open_whisper", "asr_open_cohere", "asr_open_seamless",
          "tts_open_piper", "tts_open_cosyvoice", "tts_open_mms", "tts_open_seamless", "tts_open_espeak",
          "llm_app_qwen", "llm_open_aya", "llm_app_meta", *OPEN_REGIONAL_LLM, "massive_utterances", "cv_validated_hours"]

# Per rule: which teams can act, which open resources to start from, and what's still missing.
RULES = {
    "kb-platform": {"teams": ["keyboards", "standards"], "starter": ["kb_open_keyman", "kb_open_xkb", "cldr_coverage", "web_text_words"],
        "missing": "An open layout in CLDR Keyboards format, then launches on the remaining platforms."},
    "kb-none": {"teams": ["keyboards", "standards"], "starter": ["font_noto", "web_text_words"],
        "missing": "A layout designed with speakers covering every letter and mark, published in CLDR Keyboards format so any platform can adopt it."},
    "kb-open": {"teams": ["keyboards", "standards"], "starter": ["kb_open_keyman", "kb_open_xkb", "cldr_coverage", "web_text_words"],
        "missing": "Community agreement on a layout, converted to CLDR Keyboards format, then launches on phone keyboards."},
    "kb-features": {"teams": ["keyboards"], "starter": ["web_text_words", "wikipedia_articles"],
        "missing": "A word list and prediction model built from web text, reviewed by native speakers."},
    "asr-vendors": {"teams": ["speech"], "starter": ["cv_validated_hours", "asr_open_omnilingual", "asr_open_whisper", "asr_open_cohere", "asr_open_seamless", "speech_fleurs"],
        "missing": "Launches on the remaining services, tested on held-out speech across main regional accents."},
    "asr-none": {"teams": ["speech"], "starter": ["cv_validated_hours", "asr_open_omnilingual", "asr_open_whisper", "asr_open_cohere", "asr_open_seamless", "speech_fleurs"],
        "missing": "A production model and launch—plus more speaker diversity if existing recordings come from few voices."},
    "asr-measure": {"teams": ["evaluation", "speech"], "starter": ["cv_validated_hours", "speech_fleurs", "flores_plus"],
        "missing": "A public read-speech test set (FLORES sentences work well as prompts) and published error rates for open and commercial models."},
    "asr-improve": {"teams": ["speech", "data"], "starter": ["cv_validated_hours", "asr_open_omnilingual", "asr_open_whisper", "asr_open_cohere", "asr_open_seamless", "speech_fleurs"],
        "missing": "More everyday speech data and fine-tuning of open models."},
    "mt-improve": {"teams": ["translation", "data"], "starter": ["mt_open_madlad", "mt_open_indictrans2", "mt_open_nllb", "oldi_seed", "flores_plus", "parallel_sentences"],
        "missing": "More parallel text and fine-tuning of open models, tested on the same sentences."},
    "asr-collect": {"teams": ["data", "funding", "speech"], "starter": ["cv_validated_hours", "web_text_words"],
        "missing": "Tens of hours of speech from diverse speakers, collected with informed consent under an open licence."},
    "tts-vendors": {"teams": ["tts"], "starter": ["tts_open_piper", "tts_open_cosyvoice", "tts_open_mms", "tts_open_seamless", "cv_validated_hours"],
        "missing": "Launches on the remaining services, with native speakers rating naturalness and how numbers and names are read."},
    "tts-share": {"teams": ["tts"], "starter": ["tts_open_piper", "tts_open_cosyvoice", "tts_open_mms", "tts_open_seamless", "cv_validated_hours", "cldr_coverage"],
        "missing": "Studio recordings from one or two voice talents, plus rules for reading numbers and dates aloud."},
    "kb-first": {"teams": ["keyboards", "standards"], "starter": ["font_noto", "kb_open_keyman", "kb_open_xkb", "web_text_words"],
        "missing": "A layout designed with speakers covering every letter and mark, published in CLDR Keyboards format so any platform can adopt it."},
    "asr-first": {"teams": ["speech"], "starter": ["cv_validated_hours", "asr_open_omnilingual", "asr_open_whisper", "asr_open_cohere", "asr_open_seamless", "speech_fleurs"],
        "missing": "Transcribed speech from many speakers, then a trained model and launch."},
    "tts-first": {"teams": ["tts"], "starter": ["tts_open_piper", "tts_open_cosyvoice", "tts_open_mms", "tts_open_seamless", "cv_validated_hours", "cldr_coverage"],
        "missing": "Studio recordings from one or two voice talents, plus rules for reading numbers and dates aloud."},
    "mt-first": {"teams": ["translation"], "starter": ["parallel_sentences", "oldi_seed", "mt_open_madlad", "mt_open_indictrans2", "mt_open_opusmt", "mt_open_tartunlp", "mt_open_mint", "mt_open_apertium", "mt_open_nllb", "mt_open_seamless", "flores_plus", "wikipedia_articles"],
        "missing": "Parallel sentence pairs with a major language for training, plus a test set such as FLORES+."},
    "llm-first": {"teams": ["llm", "data"], "starter": ["llm_open_aya", *OPEN_REGIONAL_LLM, "web_text_words", "wikipedia_articles", "flores_plus"],
        "missing": "Open text to train or adapt a model, and native speakers to evaluate everyday tasks."},
    "va-first": {"teams": ["assistants", "speech", "llm"], "starter": ["cv_validated_hours", "asr_open_omnilingual", "tts_open_piper", "tts_open_mms"],
        "missing": "Working speech-to-text, text-to-speech and an LLM, followed by natural spoken-command data and local names, places and services."},
    "mt-vendors": {"teams": ["translation"], "starter": ["mt_open_madlad", "mt_open_indictrans2", "mt_open_opusmt", "mt_open_tartunlp", "mt_open_mint", "mt_open_apertium", "mt_open_nllb", "mt_open_seamless", "oldi_seed", "flores_plus", "wikipedia_articles"],
        "missing": "Launches on the remaining services. NLLB-200 and SeamlessM4T v2 are non-commercial; MADLAD-400, IndicTrans2, OPUS-MT, TartuNLP and Apertium permit commercial use. FLORES+ provides a shared quality benchmark."},
    "llm-measure": {"teams": ["evaluation", "llm"], "starter": ["flores_plus", "belebele", "web_text_words"],
        "missing": "Professionally translated benchmark items (such as Global-MMLU or MMMLU) and published results for leading models."},
    "llm-apps": {"teams": ["llm", "evaluation"], "starter": ["belebele", "flores_plus"],
        "missing": "Native-speaker testing on everyday tasks, then adding the language to official app lists."},
    "mt-variety": {"teams": ["translation", "data"], "starter": ["web_text_words", "wikipedia_articles"],
        "missing": "Everyday text written in the variety with translations into the standard, plus native-speaker evaluation."},
    "kb-variety": {"teams": ["keyboards", "data"], "starter": ["web_text_words", "wikipedia_articles"],
        "missing": "Everyday messages and informal writing in the variety for word lists, predictions and autocorrect, reviewed by native speakers."},
    "llm-variety": {"teams": ["llm", "data"], "starter": ["web_text_words", "wikipedia_articles"],
        "missing": "Everyday text written in the variety, plus native-speaker evaluation on common tasks."},
    "llm-improve": {"teams": ["llm", "data"], "starter": ["web_text_words", "wikipedia_articles"],
        "missing": "More high-quality text and instruction data, evaluated by native speakers."},
    "llm-reading": {"teams": ["evaluation"], "starter": ["flores_plus"],
        "missing": "Translations of Belebele's questions. Where FLORES-200 passages already exist, only the questions need translating."},
    "cldr": {"teams": ["standards", "keyboards"], "starter": ["cldr_coverage", "sldr_locale"],
        "missing": "Native-speaker contributions through the CLDR Survey Tool to reach modern coverage."},
    "text-collect": {"teams": ["data", "funding"], "starter": ["web_text_words", "wikipedia_articles"],
        "missing": "Digitised books, news and public-sector text with clear licences (using OCR where needed)."},
    "ui-platforms": {"teams": ["standards"], "starter": ["ui_firefox", "ui_libreoffice", "ui_wordpress", "ui_mediawiki", "cldr_coverage"],
        "missing": "Translators and reviewers for the remaining platforms, plus a shared interface glossary for consistent terminology."},
    "ui-community": {"teams": ["standards"], "starter": ["ui_firefox", "ui_libreoffice", "ui_wordpress", "ui_mediawiki", "cldr_coverage"],
        "missing": "Licence clearance to reuse volunteer translations and terminology, plus paid review before launch."},
    "ui-none": {"teams": ["standards", "funding"], "starter": ["cldr_coverage", "web_text_words"],
        "missing": "A localisation community: a shared glossary, funded translators and an open project (such as a browser or office suite) to start on."},
    "ocr-vendors": {"teams": ["ocr"], "starter": ["ocr_open_tesseract", "ocr_open_easyocr", "ocr_open_surya", "web_text_words"],
        "missing": "Launches on the remaining services, tested on scanned books and phone photos of signs and forms."},
    "ocr-open": {"teams": ["ocr"], "starter": ["ocr_open_tesseract", "ocr_open_easyocr", "ocr_open_surya", "web_text_words"],
        "missing": "A production model trained on real or rendered text, evaluated on real document scans."},
    "ocr-collect": {"teams": ["ocr", "data", "funding"], "starter": ["web_text_words", "cldr_coverage"],
        "missing": "A few thousand openly licensed scanned or photographed pages with transcripts; rendered text can bootstrap an initial model."},
    "proof-vendors": {"teams": ["proofing"], "starter": ["proof_hunspell", "proof_languagetool", "web_text_words"],
        "missing": "Launches on the remaining writing tools, backed by a speaker-checked word list and grammar rules."},
    "proof-share": {"teams": ["proofing"], "starter": ["proof_hunspell", "proof_languagetool"],
        "missing": "Licence and quality review of the open dictionary with native speakers, then packaging for office suites and keyboards."},
    "proof-build": {"teams": ["proofing", "data"], "starter": ["web_text_words", "wikipedia_articles"],
        "missing": "A speaker-reviewed word list built from web text and published in Hunspell format."},
    "va-vendors": {"teams": ["assistants"], "starter": VA_KIT,
        "missing": "Launches on the remaining assistants, tested with spoken commands across main regional accents."},
    "va-ready": {"teams": ["assistants", "speech"], "starter": VA_KIT,
        "missing": "Natural spoken-command data, plus local names, places and services."},
    "va-none": {"teams": ["assistants", "speech", "llm"], "starter": VA_KIT,
        "missing": "Working speech-to-text, text-to-speech and an LLM, followed by natural spoken-command data and local names, places and services."},
    "llm-none": {"teams": ["llm", "data"], "starter": ["llm_open_aya", *OPEN_REGIONAL_LLM, "llm_app_qwen", "web_text_words", "wikipedia_articles", "flores_plus"],
        "missing": "A model trained or adapted on more text, tested by native speakers on everyday tasks, then added to official app lists."},
    "lid-none": {"teams": ["data", "evaluation"], "starter": ["web_text_words", "wikipedia_articles"],
        "missing": "A few thousand verified sentences contributed to an open language identifier's training data."},
    "wiki-community": {"teams": ["data", "funding"], "starter": ["wikipedia_articles", "wikipedia_active_editors"],
        "missing": "Editor training and outreach with universities and community groups."},
    "document": {"teams": ["data", "funding"], "starter": [],
        "missing": "Community-led documentation with consent and an open licence: everyday speech recordings with transcripts and translations, a word list, and agreed spelling conventions, deposited in a language archive."},
}

# Coverage rules: one per technology and situation, applied by the same code.
#   some  offered by some of the technology's commercial services, not all
#   open  offered by none, but an open model exists (or enough open speech: "hours")
#   none  offered by none, and no open model
# Titles and details are functions of c: n and of (services offering / checked), open (an open
# model exists), hours and sets (open transcribed speech and how many datasets it spans).
COVERAGE = {
    "kb-platform": ("keyboard", "some", "share",
        lambda c: "A keyboard layout exists but isn't on every keyboard tracked",
        lambda c: f"Ships on {c['n']} of {c['of']} tracked keyboards. Publishing the layout in CLDR Keyboards format lets any platform adopt it."),
    "kb-none": ("keyboard", "none", "share",
        lambda c: "No keyboard layout found in the sources tracked",
        lambda c: "No tracked phone keyboard or open collection has a layout. The script is encoded in Unicode, so a layout can be designed with speakers and published in CLDR Keyboards format."),
    "kb-open": ("keyboard", "open", "share",
        lambda c: "Open keyboard layouts exist, but no phone keyboard tracked",
        lambda c: "Open community layouts already exist. Converting one to CLDR Keyboards format lets phone keyboards adopt it."),
    "asr-vendors": ("speech_input", "some", "share",
        lambda c: f"Speech-to-text is offered by {c['n']} of {c['of']} services sold worldwide" if c["n"] or not c.get("reg")
        else f"Speech-to-text is offered regionally, not yet by any of the {c['of']} services sold worldwide",
        lambda c: f"Already supported by some services, with {_hours(c['hours'])} of open speech data {c['sets']}."),
    "asr-none": ("speech_input", "open", "share",
        lambda c: "No speech-to-text service found among those tracked, though open resources exist",
        lambda c: f"Open datasets hold {_hours(c['hours'])} of speech"
                  + (", and an open model lists this language" if c["open"] else "") + "."),
    "tts-vendors": ("tts", "some", "share",
        lambda c: f"Text-to-speech is offered by {c['n']} of {c['of']} services sold worldwide" if c["n"] or not c.get("reg")
        else f"Text-to-speech is offered regionally, not yet by any of the {c['of']} services sold worldwide",
        lambda c: "Already supported by some cloud services"
                  + (", and covered by an open model." if c["open"] else ".")),
    "tts-share": ("tts", "open", "share",
        lambda c: "No cloud text-to-speech voice found among those tracked, though open resources exist",
        lambda c: "No tracked cloud service offers a voice yet. "
                  + ("An open model already speaks it. " if c["open"] else "")
                  + f"Open datasets hold {_hours(c['hours'])} of voice-suited speech."),
    "ui-platforms": ("interface", "some", "share",
        lambda c: f"The interface is translated on {c['n']} of {c['of']} platforms tracked",
        lambda c: "Already translated on some phone and desktop platforms. Shared terminology speeds up localising the rest."),
    "ui-community": ("interface", "open", "share",
        lambda c: f"Volunteers translate {_and(c['open_names'])}, but no platform tracked",
        lambda c: f"Volunteers already translate {_and(c['open_names'])}, giving platforms a glossary and community to build on."),
    "ui-none": ("interface", "none", "share",
        lambda c: "Not found as an interface language on the platforms and open projects tracked",
        lambda c: "None of the tracked phone or desktop platforms offers this interface language, forcing speakers to navigate apps in a second language."),
    "ocr-vendors": ("ocr", "some", "share",
        lambda c: f"Text recognition is offered by {c['n']} of {c['of']} services sold worldwide",
        lambda c: "Some services already read printed text in this language"
                  + (", and an open OCR model covers it." if c["open"] else ".")),
    "ocr-open": ("ocr", "open", "share",
        lambda c: "An open text recognition model exists, but no service sold worldwide",
        lambda c: "An open OCR model already reads printed text here. OCR also unlocks printed books as training data for other technologies."),
    "ocr-collect": ("ocr", "none", "collect",
        lambda c: "No text recognition found, open or commercial, in the services tracked",
        lambda c: "Without OCR, printed books, signs and forms cannot be scanned by phone cameras or digitised at scale."),
    "proof-vendors": ("proofing", "some", "share",
        lambda c: f"Spelling and grammar checking is offered by {c['n']} of {c['of']} writing tools tracked",
        lambda c: "Some writing tools already check this language"
                  + (", and an open spell-checker covers it." if c["open"] else ".")),
    "proof-share": ("proofing", "open", "share",
        lambda c: "An open spell-checker exists that more writing tools could adopt",
        lambda c: "An open dictionary or grammar checker exists, but no tracked mainstream writing tool includes it yet."),
    "va-vendors": ("assistant", "some", "share",
        lambda c: f"{c['n']} of {c['of']} voice assistants tracked understand this language",
        lambda c: "At least one assistant already supports this language, proving that speech and language understanding are viable."),
}
OPEN_HOURS = {"speech_input": 20, "tts": 10}  # this much open speech also counts as an open resource

# The compact form shown on a language's page: what to do, in a few words, and the one figure that matters; each on
# one line of a card (language models as LLMs, the only way "Get listed by ..." fits)
SHORT = {
    "kb-platform": "More keyboards", "kb-open": "More keyboards", "kb-none": "Design a keyboard",
    "kb-features": "Add predictive text", "asr-vendors": "More speech-to-text", "asr-none": "Build speech-to-text",
    "asr-measure": "Test speech-to-text", "asr-improve": "Better speech-to-text", "mt-improve": "Better translation",
    "asr-collect": "Collect speech data", "tts-vendors": "More text-to-speech", "tts-share": "Build a voice",
    "mt-vendors": "More translation", "llm-measure": "Benchmark LLMs",
    "llm-apps": "Get listed by LLMs", "llm-improve": "Better LLMs", "llm-reading": "Add it to Belebele",
    "cldr": "Complete CLDR", "text-collect": "Collect text", "ui-platforms": "Translate interfaces",
    "ui-community": "More interfaces", "ui-none": "Translate an interface",
    "ocr-vendors": "More text recognition", "ocr-open": "More text recognition", "ocr-collect": "Build text recognition",
    "proof-vendors": "More spell-checkers", "proof-share": "More spell-checkers", "proof-build": "Build a spell-checker",
    "va-vendors": "More assistants", "va-ready": "Build an assistant", "va-none": "Build an assistant", "llm-none": "Build an LLM",
    "lid-none": "Add to language ID",
    "wiki-community": "Grow Wikipedia", "document": "Document it",
    "kb-first": "Design a keyboard", "asr-first": "Build speech-to-text",
    "tts-first": "Build a voice", "mt-first": "Build translation",
    "llm-first": "Build an LLM", "va-first": "Build an assistant",
    "mt-variety": "Adapt translation", "llm-variety": "Adapt LLMs", "kb-variety": "Adapt a keyboard",
}
# Data cards whose title states the gap ("Only 13 hours of open speech data found")
TITLE_GAP = {"asr-collect", "text-collect", "wiki-community", "ocr-collect"}

# Where an open model already exists, the step is bringing it to every platform, not building the first
SHORT_OPEN = {"asr-none": ("speech_input", "More speech-to-text"),
              "tts-share": ("tts", "More text-to-speech"),
              "llm-none": ("llm", "More LLMs")}


# Effort, as a T-shirt size, from what the open world already offers for the language: open models,
# open data and shared test sets. A company's own models aren't counted, since they differ by company.
SIZES = {"S": 1, "M": 2, "L": 3, "XL": 4}  # breaks ties in rank, smallest first
# Open-weight LLMs whose makers publish a list of languages (Gemma, DeepSeek and others publish none)
OPEN_LLM = ["llm_open_aya", "llm_app_qwen", "llm_app_meta", *OPEN_REGIONAL_LLM]


# Benchmarks and locale data: no card of their own; each joins the still-needed list of the first card
# for a technology it holds back
# The first-step card for each main technology, where no other rule has one: (key, what the services are, title)
FIRST = {
    "keyboard": ("kb-first", "keyboards", "No keyboard layout found in the sources tracked"),
    "speech_input": ("asr-first", "speech-to-text services", "No speech-to-text service found among those tracked"),
    "tts": ("tts-first", "text-to-speech services", "No text-to-speech voice found among those tracked"),
    "mt": ("mt-first", "translation services", "No translation service found among those tracked"),
    "llm": ("llm-first", "LLM providers", "Not in the LLM providers' language lists tracked"),
    "assistant": ("va-first", "voice assistants", "No voice assistant tracked understands this language"),
}
FOLD = {"asr-measure": ("speech_input",), "llm-measure": ("llm",), "llm-reading": ("llm",),
        "cldr": ("interface", "keyboard", "tts")}


# Cards folded only into particular ones, and kept where those don't fire: building the first speech-to-text
# model starts with collecting speech, so the data card joins it rather than repeating it
FOLD_KEYS = {"asr-collect": ("asr-none", "asr-first")}


def _fold(out: list[dict]) -> list[dict]:
    keys = {o["key"] for o in out}
    keep = [o for o in out if o["key"] not in FOLD and not keys & set(FOLD_KEYS.get(o["key"], ()))]
    for o in out:
        if o in keep:
            continue
        to = next((k for t in FOLD.get(o["key"], ()) for k in keep if k["technology"] == t), None) \
            or next((k for k in keep if k["key"] in FOLD_KEYS.get(o["key"], ())), None)
        if to:
            to.setdefault("also", []).append([o["title"], o["missing"]])  # the gap, then what's needed
            seen = {st[0] for st in to.get("steps", [])}
            to["steps"] = to.get("steps", []) + [st for st in o.get("steps", []) if st[0] not in seen]
            for k in ("checked", "evidence", "starter"):
                to[k] = list(dict.fromkeys(to[k] + o[k]))
    return keep


# Formant synthesis (eSpeak NG) reads text aloud, but robotically: not a voice a product would ship
NOT_SHIPPABLE = {"tts_open_espeak"}


def _effort_context(f: dict[str, Record]) -> dict:
    """What the open world offers for the language. An open model counts only where a company could ship
    it: its licence allows commercial use (resources.csv commercial isn't "no": not NLLB-200, MMS or Tiny
    Aya) and it isn't formant synthesis. An open speech-to-text model also needs the language tested
    (in FLEURS) or 50 hours of open speech: a model trained on a few hours (Omnilingual ASR covers 1,600
    languages) is a start, not a product."""
    tech = load_config()["dimensions"]["tech"]["technologies"]
    res = resources()
    usable = lambda i: bool(_v(f, i)) and res.get(i, {}).get("commercial") != "no" and i not in NOT_SHIPPABLE
    has = {t: any(usable(i) for i in tech[t].get("open", [])) for t in ("speech_input", "tts", "mt", "ocr")}
    hours = _v(f, "open_speech_hours")
    tested = bool(_v(f, "speech_fleurs")) or (hours or 0) >= 50
    has["speech_input"] = has["speech_input"] and tested
    return {**has, "llm": any(usable(i) for i in OPEN_LLM), "proof": any(_v(f, i) for i in ("proof_hunspell", "proof_languagetool")),
            "hours": (_v(f, "cv_validated_hours") or 0) if hours is None else hours,
            "tts_hours": max(0.0, ((_v(f, "cv_validated_hours") or 0) if hours is None else hours) - not_for_hours(f, "tts")),
            "words": _v(f, "web_text_words") or 0, "flores": bool(_v(f, "flores_plus")), "seed": bool(_v(f, "oldi_seed")),
            "belebele": bool(_v(f, "belebele")), "cldr": _v(f, "cldr_coverage") or 0,
            "editors": _v(f, "wikipedia_active_editors") or 0, "parallel": _v(f, "parallel_sentences") or 0}


def _assistant(x: dict) -> str:
    """A voice assistant joins speech-to-text, an LLM and text-to-speech: all three open is M,
    two is L, and one or none is XL."""
    return {3: "M", 2: "L"}.get(sum((x["speech_input"], x["tts"], x["llm"])), "XL")


EFFORT = {
    "kb-platform": lambda x: "S", "kb-open": lambda x: "S", "kb-none": lambda x: "M", "kb-features": lambda x: "M",
    "asr-vendors": lambda x: "S" if x["speech_input"] else "M" if x["hours"] >= 20 else "L",
    "asr-none": lambda x: "S" if x["speech_input"] else "M",
    "asr-measure": lambda x: "M",
    "asr-improve": lambda x: "M" if x["hours"] >= 20 else "L",
    "asr-collect": lambda x: "M" if x["hours"] >= 5 else "L" if x["hours"] else "XL",
    "tts-vendors": lambda x: "S" if x["tts"] else "M" if x["tts_hours"] >= 10 else "L",
    "tts-share": lambda x: "S" if x["tts"] else "M",
    "mt-vendors": lambda x: "S" if x["mt"] else "M",
    "mt-improve": lambda x: "M" if x["parallel"] >= 1e5 else "L",
    "llm-measure": lambda x: "S" if x["flores"] or x["belebele"] else "M",
    "llm-apps": lambda x: "S",
    "llm-improve": lambda x: "M" if x["words"] >= 1e8 else "L",
    "llm-reading": lambda x: "S" if x["flores"] else "M",
    "cldr": lambda x: "S" if x["cldr"] >= 1 else "M",
    "text-collect": lambda x: "M" if x["words"] >= 1e6 else "L" if x["words"] else "XL",
    "ui-platforms": lambda x: "M", "ui-community": lambda x: "S", "ui-none": lambda x: "L",
    "ocr-vendors": lambda x: "S" if x["ocr"] else "M", "ocr-open": lambda x: "S", "ocr-collect": lambda x: "L",
    "proof-vendors": lambda x: "S" if x["proof"] else "M", "proof-share": lambda x: "S", "proof-build": lambda x: "M",
    "va-vendors": _assistant, "va-ready": _assistant, "va-none": _assistant,
    "llm-none": lambda x: "S" if x["llm"] else "M" if x["words"] >= 1e9 else "L" if x["words"] >= 1e7 else "XL",
    "lid-none": lambda x: "S",
    "wiki-community": lambda x: "M" if x["editors"] >= 10 else "L",
    "document": lambda x: "XL",
    "kb-first": lambda x: "M", "asr-first": lambda x: "M" if x["hours"] >= 20 else "L" if x["hours"] else "XL",
    "tts-first": lambda x: "M" if x["tts_hours"] >= 10 else "L", "mt-first": lambda x: "M" if x["parallel"] >= 1e5 else "L",
    "llm-first": lambda x: "M" if x["words"] >= 1e9 else "L" if x["words"] >= 1e7 else "XL", "va-first": _assistant,
    "mt-variety": lambda x: "M", "llm-variety": lambda x: "M", "kb-variety": lambda x: "M",
}


# How much work each technology is to build, from 0 (least) to 1, where two have the same T-shirt size
BUILD = {"llm": 1.0, "assistant": 0.9, "speech_input": 0.8, "mt": 0.7, "data": 0.6, "tts": 0.55, "ocr": 0.5, "interface": 0.45,
         "proofing": 0.35, "langid": 0.2, "keyboard": 0.1, "locale": 0.1}


def _head_start(o: dict, x: dict) -> float:
    """How far along the language already is with an opportunity, from 0 (nothing to build on) to 1: the open data
    there is, on a log scale, or the share of services that have it, whichever is further."""
    far = lambda v, lo, hi: min(1.0, max(0.0, math.log(max(v, 1e-9) / lo) / math.log(hi / lo)))
    speech, voice, llm = far(x["hours"], 1, 50), far(x["tts_hours"], 0.5, 10), far(x["words"], 1e5, 1e9)
    data = {"speech_input": speech, "tts": voice, "llm": llm, "assistant": (speech + voice + llm) / 3,
            "mt": far(x["parallel"], 1e3, 1e6), "proofing": far(x["words"], 1e5, 1e9), "interface": min(1.0, x["cldr"])}
    own = {"text-collect": far(x["words"], 1e4, 1e8), "asr-collect": speech, "wiki-community": far(x["editors"], 1, 50)}
    return max(own.get(o.get("key"), data.get(o["technology"], 0.0)), 1 - o["gap"] if o["type"] == "share" else 0.0)


def _work(o: dict, x: dict) -> float:
    """Where an opportunity sits within its T-shirt size: 3.1 is a small L, 3.8 a large one."""
    return round(SIZES[o["size"]] + 0.9 * (BUILD.get(o["technology"], 0.5) + 1 - _head_start(o, x)) / 2, 2)


def _consumer(tech: str, key: str = "consumer") -> list[str]:
    """A technology's service list from config/services.csv, so rules follow the config."""
    return list(load_config()["dimensions"]["tech"]["technologies"][tech].get(key, []))


ASR = _consumer("speech_input")
ASR_OPEN = _consumer("speech_input", "open")
TTS = _consumer("tts")
TTS_OPEN = _consumer("tts", "open")
MT = _consumer("mt")
# Every LLM benchmark tracked, scored or not: the makers' own results still show a language has been measured
# (figures older than quality_max_age are dropped before the rules see them)
LLM = [sv["id"] for sv in services() if sv["technology"] == "llm" and sv["role"] == "measured"]
SERVICE_NAMES = {sv["id"]: sv["name"] for sv in services()}
APPS = _consumer("llm")
APPS_LISTED_ONLY = _consumer("llm", "listed_only")
VA = _consumer("assistant")
# every identifier tracked, open or commercial: language identification scores presence (any_tool)
LID = [i for k in ("consumer", "regional", "open") for i in load_config()["dimensions"]["tech"]["technologies"]["langid"].get(k, [])]
PROOF = _consumer("proofing")


# Results that are the best of several models (collectors/llm_results.py), with the mark below which models lag:
# about 10 points under the best results in English (96% on Global PIQA, 81% on MMLU-ProX)
BEST_OF = {"llm_global_piqa": ("Global PIQA", 0.86), "llm_mmlu_prox": ("MMLU-ProX", 0.71)}


def _v(f: dict[str, Record], ind: str) -> float | None:
    return f[ind].value if ind in f else None


UNIT_WORDS = ((1e9, "billion"), (1e6, "million"), (1e3, "thousand"))


def _scaled(n: float, fmt) -> str:
    """n in the largest unit it reaches, or the next one up where it rounds to 1000 ("1 million", never
    "1000 thousand"); fmt(value) writes the number."""
    for i, (size, unit) in enumerate(UNIT_WORDS):
        if n >= size or (i == len(UNIT_WORDS) - 1 and round(n) >= 1000):
            if i and float(fmt(n / size).replace(",", "")) >= 1000:
                size, unit = UNIT_WORDS[i - 1]
            return f"{fmt(n / size)} {unit}"
    return f"{n:.0f}"


def _words(n: float) -> str:
    return _scaled(n, lambda v: f"{v:.0f}")


def _hours(h: float | None) -> str:
    h = h or 0
    return f"{h:,.0f} hours" if h >= 10 else f"{h:.1f} hours"


def _and(parts: list[str]) -> str:
    return ", ".join(parts[:-1]) + " and " + parts[-1] if len(parts) > 1 else parts[0]


# The card's one line on a language's page says what exists, then what's available to build from
# What a technology's open tools are called on a card's fact line ("Only 1 open source layout collection available")
OPEN_NOUN = {"keyboard": ("open source layout collection", "open source layout collections"),
             "interface": ("volunteer translation", "volunteer translations"),
             "proofing": ("open source spell-checker", "open source spell-checkers")}
NOUN = {"keyboard": ("keyboards", "On"), "interface": ("platforms", "On"), "llm": ("providers", "Listed by"),
        "assistant": ("assistants", "Offered by")}
NEG = {"On": "Not on", "Listed by": "Not listed by", "Offered by": "Not offered by"}


OPEN_LLM_NAMES = {"llm_app_qwen": "Qwen3", "llm_open_aya": "Tiny Aya", "llm_app_meta": "Llama 4", "llm_open_afriquellm": "AfriqueLLM", "llm_open_sunflower": "Sunflower", "llm_open_inkuba": "InkubaLM", "llm_open_sealion": "SEA-LION", "llm_open_sailor": "Sailor2", "llm_open_sarvam": "Sarvam-105B"}


BENCH_NAMES = {"bench_global_mmlu": "Global-MMLU", "bench_include": "INCLUDE", "bench_mmmlu": "MMMLU",
               "bench_belebele": "Belebele", "bench_mgsm": "MGSM", "bench_xnli": "XNLI",
               "bench_irokobench": "IrokoBench", "bench_flores_plus": "FLORES+",
               "bench_global_piqa": "Global PIQA", "bench_mmlu_prox": "MMLU-ProX", "bench_alm_bench": "ALM-bench"}  # LLM benchmarks (collectors/benchmarks.py)


def _bench_note(f: dict[str, Record]) -> str:
    """Which benchmarks include the language, though the model results tracked here don't."""
    have = [n for i, n in BENCH_NAMES.items() if _v(f, i)]
    if have:
        return (f"Included in {_and(have)}, but absent from tracked published results "
                "(OpenAI MMMLU, Anthropic Global-MMLU, AfroBench, Global PIQA and MMLU-ProX).")
    return "Not yet in any tracked benchmark; reading and translation sets such as Belebele and FLORES+ are the usual start."


def _va_needs(f: dict[str, Record], x: dict, offered: dict) -> list[list[str]]:
    """A voice assistant's still-needed rows: the building blocks that are missing or weak, then the
    assistant's own data. The assistant itself isn't a row: that's what the page is about."""
    rows = []
    wers = sorted((r.value, r.note if r.unit == "WER band" else f"{r.value:.0f}% word error rate ({r.source})")
                  for i, r in f.items() if i.startswith("asr_") and i.endswith("_wer") and r.value is not None)
    # the best measured service, where any is (as the improve card), else the published figures
    best = (best_measured(f, load_config()["dimensions"]["tech"]["technologies"]["speech_input"]) or (None, None))[1]
    if not (offered.get("speech_input") or x["speech_input"]):
        rows.append(["Build speech-to-text", "No open or commercial speech-to-text model found."])
    elif best:
        if best.value < 1:
            rows.append(["Improve speech-to-text", f"The best service tested makes about {best.figure:.0f} errors per 100 "
                         f"{'words' if best.figure_unit == '% WER' else 'characters'} on {TEST_NAMES.get(best.test_set, best.test_set)}."])
    elif wers and wers[0][0] > 25:
        rows.append(["Improve speech-to-text",
                     f"Published benchmarks show low accuracy: {wers[0][1][0].lower() + wers[0][1][1:]}."])
    if not (offered.get("tts") or x["tts"]):
        rows.append(["Build a text-to-speech voice", "No open or commercial voice found."])
    elif _v(f, "tts_open_espeak") and not any(_v(f, i) for i in TTS_OPEN if i != "tts_open_espeak"):
        rows.append(["Build a natural text-to-speech voice", "Only eSpeak NG's robotic formant voice is openly available."])
    # an LLM: only where no worldwide provider lists the language (one that does is the assistant's LLM)
    llms = [OPEN_LLM_NAMES[i] for i in OPEN_LLM if _v(f, i)]
    if offered.get("llm"):
        pass
    elif not llms:
        rows.append(["Build a language model", "No tracked open LLM lists this language."])
    elif not any(_v(f, i) for i in LLM):
        rows.append(["Benchmark available open LLMs",
                     f"{_and(llms)} list{'s' if len(llms) == 1 else ''} it. " + _bench_note(f)])
    if _v(f, "massive_utterances"):
        rows.append(["Record voice assistant data",
                     f"MASSIVE provides ~{_abbr(_v(f, 'massive_utterances'))} translated text requests. "
                     "Record speakers saying these and natural local requests, including local names, places and services."])
    else:
        rows.append(["Collect voice assistant data",
                     "Record, transcribe and intent-label natural spoken requests (timers, calls, messages, questions) "
                     "with local names, places and services."])
    return rows


DOCUMENT_STEPS = [["Record speakers with consent", "Conversations, stories and word lists."],
                  ["Transcribe and translate", "Work with speakers to transcribe and translate into a major language."],
                  ["Archive openly", "Deposit in an endangered-language archive such as ELAR or PARADISEC."]]
DOCUMENT_STEPS_STAGE_B = [
    ["Review existing documentation and spelling",
     "Start from published grammars, lexicons or archive holdings in Glottolog and OLAC, and confirm spelling conventions with speakers."],
    ["Create locale data and a keyboard layout",
     "Publish a character set in SIL SLDR and a layout in Keyman or CLDR Keyboards so speakers can type."],
    ["Build a first open text and speech collection",
     "Digitise or transcribe everyday speech and texts with speakers' consent under an open licence."],
]
STAGE_B_MED = {"long_grammar", "grammar", "grammar_sketch", "phonology_or_text", "dictionary"}


class _Lang:
    """What the rules know about one language: its facts, what's offered and what's available, and the
    cards found so far (out). find() runs the rules in turn; each adds its cards with add()."""

    def __init__(self, f: dict[str, Record], std_name: str | None = None, doc: dict | None = None):
        self.f, self.std_name, self.doc, self.out = f, std_name, doc or {}, []
        self.x = _effort_context(f)
        self.tech_cfg = load_config()["dimensions"]["tech"]["technologies"]
        # Open speech datasets for this language, largest first; they replace Common Voice in starter kits
        # (not FLEURS, a test set kept out of training, as open_speech_hours leaves it out)
        self.speech_sets = sorted((i for i in f if i.startswith("speech_") and i != "speech_fleurs" and _v(f, i)),
                                  key=lambda i: -f[i].value)
        cv = _v(f, "open_speech_hours")
        self.cv = (_v(f, "cv_validated_hours") or 0) if cv is None else cv
        self.tts_cv = max(0.0, self.cv - not_for_hours(f, "tts"))  # what a voice can be built from (resources.csv not_for)
        n_sets = len(self.speech_sets) + (1 if _v(f, "cv_validated_hours") else 0)
        self.sets = f"across {n_sets} open dataset{'s' if n_sets != 1 else ''}"
        self.words = _v(f, "web_text_words") or 0
        self.parallel = _v(f, "parallel_sentences") or 0
        self.articles = _v(f, "wikipedia_articles") or 0
        # Prerequisites: text technologies and benchmarks need some written text to start from; measuring
        # speech recognition needs a model or some speech to measure
        self.has_text = bool(self.words or _v(f, "wikipedia_articles") or _v(f, "ud_treebank_words") or self.parallel)
        self.has_wiki = bool(_v(f, "wikipedia_articles") or _v(f, "wikipedia_active_editors"))
        self.offered: dict[str, int] = {}  # how many of each technology's services offer it (_rules_coverage)
        self.n_of: dict[str, int] = {}     # and how many are tracked

    def v(self, i: str):
        return _v(self.f, i)

    def expand(self, starter: list[str], tech: str = "") -> list[str]:
        """The rule's starter kit, Common Voice joined by the language's three largest other speech sets
        the technology can build from (resources.csv not_for)"""
        sets = [i for i in self.speech_sets if i not in _not_for(tech)][:3]
        return [x for i in starter for x in ([*sets, i] if i == "cv_validated_hours" else [i]) if x not in _not_for(tech)]

    def add(self, key, type_, tech, title, detail, gap, evidence, fact=""):
        """fact: the one figure that matters, for the compact card on a language's page (with SHORT[key])"""
        if gap > 0:
            rule = RULES[key]
            self.out.append({"key": key, "type": type_, "technology": tech, "title": title, "detail": detail,
                             "short": SHORT_OPEN[key][1] if key in SHORT_OPEN and self.x[SHORT_OPEN[key][0]] else SHORT[key],
                             "fact": fact,
                             # the gap in a few words, for "Still needed": what exists, or a data card's title
                             "gap_text": title if key in TITLE_GAP else fact.split(", ")[0],
                             "gap": round(min(1.0, gap), 3), "evidence": [e for e in evidence if e in self.f],
                             "checked": list(dict.fromkeys(evidence)),  # every source checked, found or not
                             "teams": rule["teams"], "missing": rule["missing"], "size": EFFORT[key](self.x),
                             "starter": [i for i in self.expand(rule["starter"], tech) if self.v(i)]})

    @property
    def llm_tested(self) -> bool:
        """No LLM provider lists it, but an independent test shows commercial models handle it (score.coverage's tested)"""
        shown = self.tech_cfg.get("llm", {}).get("shown_by")
        return bool(shown and not self.offered.get("llm") and (self.v(shown["indicator"]) or 0) >= shown["min"])

    def exists(self, name: str) -> str:
        """What exists: how many of the services tracked offer it"""
        noun, verb = NOUN.get(name, ("services", "Offered by"))
        n, k = self.offered.get(name, 0), self.n_of.get(name, 0)
        if n:
            return f"{verb} {n} of {k} {noun}"
        if any(self.v(i) for i in self.tech_cfg.get(name, {}).get("regional", [])):
            return f"{verb} regional providers only"
        return f"{NEG[verb]} " + ("the one service tracked" if k == 1 else f"any of the {k} {noun} tracked")

    def available(self, name: str, skip_open: bool = False) -> str:
        """What's available to build from: open models and data (skip_open: the data only, for line)"""
        cv, tts_cv, words, parallel = self.cv, self.tts_cv, self.words, self.parallel
        op = not skip_open and any(self.v(i) for i in self.tech_cfg.get(name, {}).get("open", []))
        names = self.open_names(name)  # the technology's open tools, by name (whenever op is true, at least one)
        have, none = {
            "speech_input": ([op and "an open model", cv and f"{_hours(cv)} of speech data"],
                             "no open model or speech data found"),
            "tts": ([op and "open text-to-speech", tts_cv and f"{_hours(tts_cv)} of speech data"], "no open text-to-speech or speech data found"),
            "keyboard": ([op and "open layouts"], "no open layout found"),
            "mt": ([op and "an open model", parallel and f"{_words(parallel)} sentence pairs"],
                   "no open model or parallel text found"),
            "ocr": ([op and "an open model"], "no open model found"),
            "proofing": ([op and "an open spell-checker", words and f"{_words(words)} words of web text"],
                         "no open spell-checker or text found"),
            "interface": ([op and f"a volunteer translation of {_and(names)}"], "no volunteer translation found"),
            # each part as the other cards count it: any open model, shippable or not
            "assistant": ([p for p, ok in (("open speech-to-text", self.open_names("speech_input")), ("open text-to-speech", self.open_names("tts")),
                                           ("an open LLM", any(self.v(i) for i in OPEN_LLM))) if ok],
                          "no open speech-to-text, text-to-speech or LLM found"),
            "llm": ([words and f"{_words(words)} words of web text"], "no web text found"),
            "langid": ([words and f"{_words(words)} words of web text"], "no web text found"),
        }[name]
        have = [h for h in have if h]
        if skip_open:
            return _and(have) if have else ""
        if not have:
            return none
        out = _and(have) + " available"
        if name == "llm":
            out += " to train a model"
        return out

    def line(self, name: str) -> str:
        """The card's fact line. Where no service offers it but open ones exist, it says how many:
        "Only 2 open source models and 572 hours of speech data available"."""
        opn = [i for i in self.tech_cfg.get(name, {}).get("open", []) if self.v(i)]
        if not self.offered.get(name) and opn and name != "assistant":
            one, many = OPEN_NOUN.get(name, ("open source model", "open source models"))
            rest = self.available(name, skip_open=True)
            return f"Only {len(opn)} {one if len(opn) == 1 else many}" + (f" and {rest}" if rest else "") + " available"
        return f"{self.exists(name)}, {self.available(name)}"

    def open_names(self, name: str) -> list[str]:
        return [SERVICE_NAMES.get(i, i) for i in self.tech_cfg.get(name, {}).get("open", []) if self.v(i)]

    def launch(self, name: str, noun: str) -> list[str]:
        n, k = self.offered.get(name, 0), self.n_of.get(name, 0)
        return [f"Launch on remaining {noun}",
                f"{k - n} of {k} tracked worldwide {noun} " + ("doesn't" if k - n == 1 else "don't") + " offer it yet." if n else
                f"None of the {k} tracked worldwide {noun} offers it yet."]


def _rules_nothing_recorded(c: _Lang) -> bool:
    """The "None recorded" tier, and languages with only traces of data: one card about documentation and first data, not a card for every
    technology the language lacks. True when that's the only card."""
    f = c.f
    data_inds = load_config()["dimensions"]["data"]["indicators"]
    services_on = any(_v(f, i) and f[i].unit == "bool" for t in c.tech_cfg.values()
                      for i in (*t.get("consumer", []), *t.get("regional", []), *t.get("open", [])))
    # A share of a few large multilingual collections that tag the language among dozens of others (a
    # Hugging Face count below one dataset) isn't data to build on
    tagged_only = 0 < (_v(f, "hf_datasets") or 0) < 1
    short_list = 0 < (_v(f, "lexicon_panlex") or 0) < data_inds["lexicon_panlex"]["min"]
    slight = {i for i, yes in (("hf_datasets", tagged_only), ("lexicon_panlex", short_list)) if yes}
    if services_on or any(_v(f, i) for i in data_inds if i not in slight):
        return False
    # what there is, too slight to build on: "a short word list and untranscribed recordings"
    held = [w for w, yes in (("a short word list", short_list), ("untranscribed recordings", _v(f, "untranscribed_hours")),
                             ("a few large multilingual collections that tag it", tagged_only)) if yes]
    held = (", ".join(held[:-1]) + " and " + held[-1]) if len(held) > 1 else "".join(held)
    so_far = f"Only {held} so far" if held else "Nothing recorded yet"
    med = c.doc.get("med")
    if med in STAGE_B_MED:
        label = c.doc.get("med_label") or "Linguistic description"
        c.add("document", "collect", "data",
              "Linguistic documentation exists, but " + ("little" if held else "no") + " open digital data "
              + ("and no tools yet" if held else "or tools yet"),
              f"Glottolog records a {label.lower()} for this language, but "
              + (f"beyond {held}, none" if held else "none")
              + " of the tracked sources holds open text, " + ("transcribed speech" if held else "speech") + " or tools. Turning existing linguistic work "
              "into an agreed orthography, locale data, a keyboard layout and an initial open text or speech "
              "collection is the fastest path to digital support.",
              1.0, [], f"{so_far} ({label})")
        for o in c.out:
            o["steps"] = DOCUMENT_STEPS_STAGE_B
    else:
        c.add("document", "collect", "data", ("Little data and no" if held else "No data or") + " technology found: start with documentation",
              (f"Beyond {held}, none" if held else "None") + " of the tracked sources records text, "
              + ("transcribed speech" if held else "speech") + " or tools for this "
              "language. Recordings and texts created with speakers are where every technology begins; some may "
              "already sit in archives outside tracked sources.", 1.0, [], so_far)
        for o in c.out:
            o["steps"] = DOCUMENT_STEPS
    return True


TEXT_RULES = {"ui-none", "ocr-collect"}  # coverage cards that need some written text


def _rules_coverage(c: _Lang) -> None:
    """Coverage across each technology's services (COVERAGE); also counts what's offered (c.offered)."""
    f = c.f
    for name, t in c.tech_cfg.items():
        # a list of an app's language setting counts only where it names the language (score.stated)
        cons = [i for i in t.get("consumer", []) if i not in t.get("listed_only", ()) or _v(f, i)]
        opn = t.get("open", [])
        n = c.offered[name] = sum(1 for i in cons if _v(f, i))
        c.n_of[name] = len(t.get("consumer", []))  # every service tracked, including app settings that don't list it
        if not cons or not any(i in f for i in cons):
            continue
        has_open = any(_v(f, i) for i in opn)
        # regional providers count together as one more service where one offers the language, as in
        # the scores (score.tech_score): a language only they offer has some services, not none
        reg = int(any(_v(f, i) for i in t.get("regional", [])))
        hrs = c.tts_cv if name == "tts" else c.cv
        ctx = {"n": n, "of": len(cons), "open": has_open, "hours": hrs, "sets": c.sets, "reg": reg, "open_names": c.open_names(name)}
        when = ("some" if n < len(cons) else None) if n or reg else \
            "open" if has_open or hrs >= OPEN_HOURS.get(name, math.inf) else "none"
        for key, (tech, w, type_, title, detail) in COVERAGE.items():
            if tech == name and w == when and (c.has_text or key not in TEXT_RULES) and \
                    (key != "kb-none" or _v(f, "script_encoded")):
                gap = (len(cons) - n) / (len(cons) + reg) if when == "some" else 1.0
                ev = cons + t.get("regional", []) + opn + (["open_speech_hours"] if name in OPEN_HOURS else [])
                c.add(key, type_, tech, title(ctx), detail(ctx), gap, ev, c.line(name))


def _rules_keyboard(c: _Lang) -> None:
    """Keyboard features"""
    feats, words = c.v("kb_apple_features"), c.words
    if c.v("kb_apple") and feats is not None and feats < 2 and words >= 1e7:
        c.add("kb-features", "share", "keyboard", "Predictive text and autocorrect could be built from web text",
              f"The iOS keyboard offers {feats:.0f} of 4 typing features. Open web corpora hold ~{_words(words)} words, "
              "enough to train word prediction.",
              (4 - feats) / 4, ["kb_apple_features", "web_text_words"],
              f"{feats:.0f} of 4 keyboard features, {_words(words)} words of web text available")


def _best_measured(c: _Lang, tech: str) -> tuple[str, Counted, list[str]] | None:
    return best_measured(c.f, c.tech_cfg[tech])


def best_measured(f: dict[str, Record], t: dict) -> tuple[str, Counted, list[str]] | None:
    """The best measured of the services that offer the language, commercial or open (quality.counted: LTDI's own
    evaluation, or a counted published figure), with every measured one: (service, its figure, all measured).
    t: the technology's config."""
    got = [(i, q) for i in dict.fromkeys([*t.get("consumer", []), *t.get("regional", []), *t.get("open", [])])
           if _v(f, i) and isinstance(q := f.get(f"{i}_quality"), Counted) and q.figure is not None]
    if not got:
        return None
    # value is the place within the bands, 0 for all below Low: ties go to the better figure (lower for error rates)
    i, q = max(got, key=lambda x: (x[1].value, -x[1].figure if x[1].figure_unit in ("% WER", "% CER") else x[1].figure))
    return i, q, [j for j, _ in got]


def _good_mark(tech: str, unit: str) -> float:
    return bands()[tech, {"% WER": "wer", "% CER": "cer"}.get(unit, "chrf_into_english")]["good"]


def _rules_speech_input(c: _Lang) -> None:
    """Speech-to-text: error rates and data. The best measured service sets the improve card; where none is
    measured, the published Whisper figure does (and its absence, the measure card)"""
    wer, cv = c.v("asr_whisper_fleurs_wer"), c.cv
    best = _best_measured(c, "speech_input")
    if best:
        _, q, ids = best
        what = "words" if q.figure_unit == "% WER" else "characters"
        if q.value < 1:  # below the Good mark
            n = len(ids)
            c.add("asr-improve", "improve", "speech_input", f"Speech-to-text makes about {q.figure:.0f} errors per 100 {what}",
                  f"The best of {n} service{'s' if n != 1 else ''} tested on {TEST_NAMES.get(q.test_set, q.test_set)}. "
                  f"Under {_good_mark('speech_input', q.figure_unit):g}% {q.figure_unit[2:]} counts as good.",
                  1 - q.value, ids, f"Best {q.figure_unit[2:]}: {q.figure:.1f}%, {c.available('speech_input')}")
            c.out[-1]["best"] = f"best {q.figure_unit[2:]}: {q.figure:.1f}%"
    elif wer is not None and wer >= 100:
        if cv or any(c.v(i) for i in ASR_OPEN):  # something to measure
            c.add("asr-measure", "measure", "speech_input", "Not in the speech-to-text error rates tracked here",
                  "Absent from tracked FLEURS error-rate tables, leaving builders without a baseline for open speech-to-text quality.",
                  1.0, ["asr_whisper_fleurs_wer"], "No published error rate")
    elif wer is not None and wer >= 25:
        c.add("asr-improve", "improve", "speech_input", f"Speech-to-text makes about {wer:.0f} errors per 100 words",
              "Measured on FLEURS with a leading open model. Under ~15% word error rate is comfortable for dictation.",
              (wer - 10) / 40, ["asr_whisper_fleurs_wer"], f"Whisper WER: {wer:.1f}%, {c.available('speech_input')}")
        c.out[-1]["best"] = f"Whisper WER: {wer:.1f}%"
    if cv < 20:
        c.add("asr-collect", "collect", "speech_input", f"Only {_hours(cv)} of open speech data found" if cv else "No open speech data found in the datasets tracked",
              "Summed across tracked open speech datasets. Image-prompted field collection has scaled well for Indian and African languages.",
              1 - cv / 20, ["open_speech_hours"], c.line("speech_input"))


def _rules_translation(c: _Lang) -> None:
    """Translation: the open model and FLORES+ make every gap a launch; the best measured service below the Good
    mark, an improve card where a service sells it (otherwise the first-steps card is the one to show)"""
    best = _best_measured(c, "mt")
    sold = c.offered["mt"] or any(c.v(i) for i in c.tech_cfg["mt"].get("regional", []))
    if best and best[1].value < 1 and sold:
        _, q, ids = best
        n = len(ids)
        c.add("mt-improve", "improve", "mt", f"Translation into English scores about {q.figure:.0f} chrF++",
              f"The best of {n} service{'s' if n != 1 else ''} tested on {TEST_NAMES.get(q.test_set, q.test_set)}. "
              f"{_good_mark('mt', q.figure_unit):g} chrF++ or more counts as good.",
              1 - q.value, ids, f"Best chrF++: {q.figure:.1f}, {c.available('mt')}")
        c.out[-1]["best"] = f"best chrF++: {q.figure:.1f}"
    mt_n, mt_reg = c.offered["mt"], int(any(c.v(i) for i in c.tech_cfg["mt"].get("regional", [])))
    if mt_n < len(MT) and (c.v("mt_open_nllb") or mt_n or mt_reg):
        c.add("mt-vendors", "share", "mt", f"Translation is offered by {mt_n} of {len(MT)} services sold worldwide" if mt_n or not mt_reg
              else f"Translation is offered regionally, not yet by any of the {len(MT)} services sold worldwide",
              "Both an open model and the FLORES+ evaluation set already cover this language, making product launch the main remaining step.",
              (len(MT) - mt_n) / (len(MT) + mt_reg), MT + ["mt_open_nllb", "flores_plus"],
              c.line("mt"))


def _rules_llms(c: _Lang) -> None:
    """LLMs: benchmark results, the providers' lists and the reading benchmark"""
    f = c.f
    llm, weak = [i for i in LLM if i in f], []
    if not llm and c.has_text:
        c.add("llm-measure", "measure", "llm", "Not in the LLM benchmark results tracked here",
              f"None of the {len(LLM)} tracked LLM benchmarks covers this language. Adding it gives builders and buyers a baseline.",
              1.0, LLM, "No benchmark results")
    else:
        rel = c.v("llm_global_mmlu_rel")
        acc = c.v("llm_mmmlu_openai")
        weak = [s for s in (f"{rel:.0f}% of English on Global-MMLU" if rel is not None and rel < 97 else None,
                            f"{acc * 100:.0f}% accuracy on MMMLU" if acc is not None and acc < 0.85 else None) if s]
        weak += [f"{c.v(i) * 100:.0f}% accuracy on {name}" for i, (name, mark) in BEST_OF.items()
                 if c.v(i) is not None and c.v(i) < mark]
        if weak:
            c.add("llm-improve", "improve", "llm", "LLMs lag behind their English performance",
                  "Benchmark results: " + "; ".join(weak) + ".", 0.5, llm, "; ".join(weak) + f", {c.available('llm')}")
    apps_n = c.offered["llm"]
    apps = [i for i in APPS if i not in APPS_LISTED_ONLY or c.v(i)]
    if c.llm_tested:
        name, pct = BEST_OF["llm_global_piqa"][0], f"{c.v('llm_global_piqa') * 100:.0f}%"
        c.add("llm-apps", "share", "llm", "Commercial LLMs handle it in independent tests, but no provider tracked lists it",
              f"The best of three commercial models scores {pct} on {name}, an independent reasoning test written in the "
              "language (guessing scores 50%). Listing it would tell speakers it is supported.",
              1.0, APPS + llm, f"{pct} on {name}, not in any provider's list")
    elif any(i in f for i in apps) and apps_n < len(apps) and (apps_n or llm):
        c.add("llm-apps", "share", "llm", (f"Listed by {apps_n} of {len(apps)} providers" if apps_n
                                          else "Not in the LLM providers' language lists tracked"),
              ("Already listed by some assistants. " if apps_n else "")
              + ("Benchmarks show models perform well here, so official listing should be straightforward."
                 if llm and not weak else "Adding it to official lists lets speakers know they can rely on it."),
              (len(apps) - apps_n) / len(apps), APPS + llm, c.line("llm"))
    elif any(i in f for i in apps) and not apps_n and c.has_text:
        c.add("llm-none", "share", "llm", "Not in the LLM providers' language lists tracked",
              "No tracked worldwide LLM provider lists this language, and no tracked benchmark evaluates it yet.",
              1.0, APPS + OPEN_LLM + LLM, c.line("llm"))
    if not c.v("belebele") and c.has_text:
        c.add("llm-reading", "measure", "llm", "Not in Belebele, the reading-comprehension benchmark tracked here",
              "Belebele, the broadest multilingual reading benchmark, does not include this language yet.",
              0.5, ["belebele"], "Not in Belebele yet")


def _rules_proofing(c: _Lang) -> None:
    """Spelling and grammar: nothing open either, but enough text for a word list"""
    words = c.words
    if any(i in c.f for i in PROOF) and not any(c.v(i) for i in PROOF) \
            and not (c.v("proof_hunspell") or c.v("proof_languagetool")) and words >= 1e7:
        c.add("proof-build", "share", "proofing", "A spell-checker could be built from web text",
              f"No spell-checker found in tracked sources. Open web corpora hold ~{_words(words)} words, enough for an initial word list.",
              1.0, PROOF + ["proof_hunspell", "web_text_words"], c.line("proofing"))


def _rules_assistant(c: _Lang) -> None:
    """Voice assistants: none yet, but speech recognition and a voice exist"""
    f, offered = c.f, c.offered
    if any(i in f for i in VA) and not offered["assistant"] and offered["speech_input"] and offered["tts"]:
        c.add("va-ready", "share", "assistant", "The building blocks for a voice assistant exist",
              "Commercial speech-to-text and text-to-speech both exist, yet no tracked voice assistant supports spoken requests.",
              1.0, VA + ASR + TTS, f"{c.exists('assistant')}, commercial speech-to-text and text-to-speech available")
    elif any(i in f for i in VA) and not offered["assistant"] and (c.cv or any(c.v(i) for i in ASR + ASR_OPEN)):
        c.add("va-none", "share", "assistant", "No voice assistant tracked understands this language",
              f"None of the {len(VA)} tracked voice assistants supports spoken requests here, and commercial speech-to-text or text-to-speech is also missing.",
              1.0, VA + ASR_OPEN + TTS_OPEN + OPEN_LLM, c.line("assistant"))


def _rules_langid(c: _Lang) -> None:
    """Language identification: no identifier tracked, open or commercial, recognises it"""
    if any(i in c.f for i in LID) and not any(c.v(i) for i in LID) and c.words:
        c.add("lid-none", "share", "langid", "Not recognised by the language identifiers tracked",
              "Web-scale collection starts with language identification, so pages in this language are dropped from open corpora.",
              1.0, LID + ["web_text_words"], f"Not identified by any of the {len(LID)} identifiers tracked, {c.available('langid')}")


def _rules_locale(c: _Lang) -> None:
    """Writing system: Unicode CLDR's locale data"""
    cldr = c.v("cldr_coverage")
    if cldr is not None and cldr < 3 and c.has_text:
        if cldr:
            title = f"Locale data in Unicode CLDR is {['', 'basic', 'moderate'][int(cldr)]}"
        elif "below basic" in (c.f["cldr_coverage"].note or ""):
            title = "Unicode CLDR's locale is below basic coverage"  # in CLDR: complete it
        elif c.v("sldr_locale"):
            title = "A locale in SIL's SLDR, none in Unicode CLDR"  # SIL's is a start: bring it into CLDR
        else:
            title = "No locale in Unicode CLDR"  # add one
        c.add("cldr", "standardise", "locale", title,
              "Complete CLDR data (names, dates, numbers and character sets) underpins interface localisation, "
              "keyboards and reading numbers aloud in text-to-speech.",
              (3 - cldr) / 3, ["cldr_coverage", *(["sldr_locale"] if c.v("sldr_locale") else [])],
              f"{['', 'Basic', 'Moderate'][int(cldr)]} coverage" if cldr
              else "Below basic coverage" if "below" in title else "SIL locale only" if "SLDR" in title else "No locale yet")


def _rules_text_data(c: _Lang) -> None:
    """Text data and the Wikipedia community"""
    words, articles = c.words, c.articles
    if words and words < 1e8:
        c.add("text-collect", "collect", "data", f"Only about {_words(words)} words of open web text found",
              "Scarce online text limits language models and predictive typing. Digitising books and news archives is often the fastest route.",
              1 - math.log10(max(words, 1e4) / 1e4) / 4, ["web_text_words"],
              f"{_words(words)} words of web text" + (f" and {articles:,.0f} Wikipedia articles" if articles else "") + " available")
    elif not c.has_text and "web_text_words" in c.f:
        c.add("text-collect", "collect", "data", "No web text found in the sources tracked",
              "Keyboards, spell-checkers, translation and LLMs all start from text. Digitising books, news, community writing "
              "and transcripts under an open licence is the first step.", 1.0, ["web_text_words", "wikipedia_articles"], "No web text or Wikipedia found")
        c.out[-1]["short"] = "Collect text"
    editors = c.v("wikipedia_active_editors")
    if editors is not None and editors < 100 and c.has_wiki:
        c.add("wiki-community", "collect", "data", f"Wikipedia has {editors:.0f} active editors",
              "A small editing community limits new online text. Edit-a-thons and university translation drives have helped grow communities elsewhere.",
              1 - editors / 100, ["wikipedia_active_editors"], f"{editors:.0f} active editors, {articles:,.0f} articles")


def _rules_first_steps(c: _Lang) -> None:
    """Every gap gets a card: a main technology that some commercial service tracked doesn't offer, and that
    no rule above has a card for (the rules look for a starting point: a service, an open model, some data),
    gets the first step towards it"""
    acted = {o["technology"] for o in c.out if o["type"] in ("share", "improve")}
    for name, (key, noun, title) in FIRST.items():
        t = c.tech_cfg[name]
        cons = [i for i in t.get("consumer", []) if i not in t.get("listed_only", ()) or c.v(i)]
        if name in acted or not any(i in c.f for i in cons) or c.offered[name] >= len(cons):
            continue
        n = c.offered[name]
        regional = [i for i in t.get("regional", []) if c.v(i)]
        c.add(key, "share", name, title,
              f"None of the {len(cons)} tracked worldwide {noun} offers this language"
              + (f"; {_and([SERVICE_NAMES.get(i, i) for i in regional])} {'does' if len(regional) == 1 else 'do'}"
                 if regional and not n else "")
              + ".", (len(cons) - n) / len(cons), cons + t.get("regional", []) + t.get("open", []), c.line(name))


def _rules_varieties(c: _Lang, own: dict[str, Record] | None) -> None:
    """A spoken variety served through its written standard: keyboards, translation and LLMs that handle it as
    written (a keyboard's prediction and autocorrect trained on the standard fight the variety's own spellings)"""
    std_name = c.std_name
    if own is None or not std_name:
        return
    for tech, key, what in (("keyboard", "kb-variety", f"Speakers can use keyboards for {std_name}, but no tracked keyboard "
                             "lists this variety, so predictions and autocorrect fight informal spellings."),
                            ("mt", "mt-variety", f"Translation works for {std_name}, but no tracked service "
                             "lists this variety, so everyday spoken-style writing is poorly handled."),
                            ("llm", "llm-variety", f"LLMs support {std_name}, but no tracked provider lists "
                             "this variety, so models may misread everyday messages and informal posts.")):
        ids = _consumer(tech) + _consumer(tech, "regional")
        if any(c.v(i) for i in ids) and not any(_v(own, i) for i in ids):
            c.add(key, "improve", tech, f"Offered in {std_name}, not for this variety", what, 0.5, ids, f"Offered in {std_name} only")


# What it takes, as practical steps (shown under "Still needed"): what to collect, build, test and ship,
# given what the language already has. Folded cards add theirs (_fold). One function per rule family.
def _steps_asr(c: _Lang, key: str) -> list[list[str]]:
    cv, s = c.cv, []
    if key != "asr-measure" and (key in ("asr-first", "asr-none", "asr-collect", "asr-improve") or cv < 100):
        s.append(["Collect diverse speech data",
                  "Transcribed recordings across ages, regions and accents, with consent and an open licence. "
                  + (f"{_hours(cv)} found in open datasets so far." if cv else "None found in tracked open datasets yet.")])
    if key == "asr-collect":
        return s
    # already measured here (LTDI's own results, shown on the card): no step to measure it again
    if not _best_measured(c, "speech_input"):
        s.append(["Test on FLEURS", "FLEURS provides read speech in this language as a shared benchmark for word error rate."]
                 if c.v("speech_fleurs") else
                 ["Create a test set", "A few hours of held-out speech from separate speakers to measure word error rate."])
    if key == "asr-measure":
        return s
    if key == "asr-improve":
        s.append(["Retrain and compare", "Compare against the baseline on the same test set across accents and topics."])
        return s
    names = c.open_names("speech_input")
    s.append(["Train and test a model",
              "Fine-tuning an open multilingual model" + (f" ({_and(names)} already lists it)" if names else "")
              + " is the usual start. Under ~15% word error rate is comfortable for dictation."])
    s.append(c.launch("speech_input", "speech-to-text services"))
    return s


def _steps_tts(c: _Lang, key: str) -> list[list[str]]:
    names = c.open_names("tts")
    return [["Record studio speech", "Several hours from one or two voice talents, licensed for commercial use."],
            ["Write text normalisation rules", "Rules for reading numbers, dates, currencies and abbreviations aloud"
             + (", starting from CLDR locale data." if c.x["cldr"] else ".")],
            ["Train and evaluate a voice", "Native-speaker listening tests for naturalness and pronunciation"
             + (f"; {_and(names)} provides a baseline." if len(names) == 1 else f"; {_and(names)} provide a baseline." if names else ".")],
            c.launch("tts", "text-to-speech services")]


def _steps_variety(c: _Lang, key: str) -> list[list[str]]:
    tech, std_name = key.split("-")[0], c.std_name
    if tech == "kb":
        ids = _consumer("keyboard") + _consumer("keyboard", "regional")
        return [["Collect informal text", "Messages and social media written the way people speak."],
                ["Build word list and predictions", f"Keep {std_name}'s layout, but train prediction and autocorrect on the variety's spellings."],
                ["Test with native speakers", "Measure unwanted autocorrections on everyday typing."],
                ["List on keyboards", f"None of the {len(ids)} tracked keyboards lists it yet (they list {std_name})."]]
    ids = _consumer(tech) + _consumer(tech, "regional")
    return [["Collect informal text", "Messages, social media and transcribed speech"
             + (f", paired with translations into {std_name}." if tech == "mt" else ".")],
            ["Create a test set", "Held-out sentences in the variety, translated by native speakers."]
            if tech == "mt" else ["Test with native speakers", "Rate accuracy and fluency on everyday tasks in the variety."],
            ["Adapt a model", f"Fine-tune a multilingual model covering {std_name} on the variety's text, then re-evaluate."],
            ["List in products", f"None of the {len(ids)} tracked services lists it yet (they list {std_name})."]]


def _steps_mt(c: _Lang, key: str) -> list[list[str]]:
    parallel = c.parallel
    if key == "mt-improve":
        return [["Collect sentence pairs", "Parallel sentences with English or another major language, across everyday topics. "
                 + (f"{_words(parallel)} found so far." if parallel else "None found so far.")],
                ["Retrain and compare", "Fine-tune an open model and compare against the best service on the same test set."]]
    return [["Collect sentence pairs", "Parallel sentences with English or another major language. "
             + (f"{_words(parallel)} found so far" if parallel else "None found so far")
             + ("; OLDI-Seed's 6,000 professional sentences are a clean start" if c.x["seed"] else "")
             + "; a million or more builds a reliable model."],
            *([] if _best_measured(c, "mt") else  # already measured here: no step to measure it again
              [["Test on FLORES+", "FLORES+ provides professionally translated sentences as a shared quality benchmark."] if c.x["flores"] else
               ["Create a test set", "A few thousand professionally translated held-out sentences."]]),
            ["Train and test a model", "Fine-tuning an open multilingual model is the usual start"
             + (" (NLLB-200 covers it under a non-commercial licence)." if c.v("mt_open_nllb") else ".")],
            c.launch("mt", "translation services")]


def _steps_llm(c: _Lang, key: str) -> list[list[str]]:
    words, offered, n_of, s = c.words, c.offered, c.n_of, []
    if key in ("llm-none", "llm-first", "llm-improve"):
        s.append(["Collect open text", (f"{_words(words)} words of web text found. " if words else "No web text found. ")
                  + "Openly licensed books, news and transcripts add clean training data."])
    if key in ("llm-none", "llm-first", "llm-measure") or not any(c.v(i) for i in LLM):
        s.append(["Benchmark models", _bench_note(c.f)])
    elif key == "llm-reading":
        s.append(["Translate Belebele questions", "Belebele asks multiple-choice questions on FLORES passages"
                  + (" (already available in FLORES+)." if c.x["flores"] else " (the passages need translating too).")])
    if key in ("llm-measure", "llm-reading"):
        return s
    s.append(["Test with native speakers", "Rate accuracy and fluency on everyday tasks (questions, writing, summarising)."])
    if key in ("llm-none", "llm-first", "llm-improve"):
        s.append(["Adapt a multilingual model", "Add more text during pretraining or fine-tuning, then re-evaluate."])
    s.append(["Add to official lists", f"{n_of['llm'] - offered['llm']} of {n_of['llm']} tracked worldwide LLM providers "
              + ("doesn't" if n_of['llm'] - offered['llm'] == 1 else "don't") + " list it yet." if offered["llm"] else f"None of the {n_of['llm']} tracked worldwide LLM providers lists it yet"
              + (", though commercial models handle it in tests." if c.llm_tested else ".")])
    return s


def _steps_kb(c: _Lang, key: str) -> list[list[str]]:
    s = []
    if key == "kb-features":
        return [["Build a word list", f"Combine web text ({_words(c.words)} words found) and dictionaries."],
                ["Add predictive text and autocorrect", "Ship predictions on keyboards that already offer a layout."]]
    if key in ("kb-none", "kb-first"):
        if not c.v("script_encoded"):
            s.append(["Encode the script in Unicode", "Every character must be in Unicode before platforms can build a layout."])
        s.append(["Design a layout with speakers", "Cover every letter and mark, tested for everyday typing."])
    s.append(["Publish in CLDR Keyboards format", "The open interchange format any platform can adopt."])
    s.append(c.launch("keyboard", "keyboards"))
    return s


def _steps_proof(c: _Lang, key: str) -> list[list[str]]:
    s = []
    if key == "proof-build":
        s.append(["Build a word list", f"Compile from web text ({_words(c.words)} words found) and dictionaries, reviewed by speakers."
                  if c.words else "Compile from dictionaries and texts, reviewed by speakers."])
        s.append(["Publish an open dictionary", "Package in Hunspell format for browsers and word processors."])
    s.append(c.launch("proofing", "writing tools"))
    return s


# Steps that don't depend on the rule within the family, by family or by rule key
_FIXED_STEPS = {
    "ui": lambda c: [["Agree terminology", "Create a shared glossary of common UI terms with speakers and translators."],
                     ["Translate the interface", "Localise menus and messages, reviewed by native speakers."],
                     c.launch("interface", "platforms")],
    "ocr": lambda c: [["Collect scanned pages and transcripts", "Printed books, newspapers and forms in everyday fonts."],
                      ["Train and evaluate OCR", "Measure character error rate on held-out scans."],
                      c.launch("ocr", "text recognition services")],
    "lid": lambda c: [["Collect example sentences", "A few thousand verified sentences across varied domains and scripts."],
                      ["Submit to language identifiers", "GlotLID and CLD3 accept new languages from sample text."]],
    "cldr": lambda c: [["Complete CLDR locale data", "Contribute month, day, number and format data via the CLDR Survey Tool."]],
    "text-collect": lambda c: [["Digitise printed text", "Books, newspapers and community writing, with permission."],
                               ["Publish under an open licence", "Makes the text reusable across every technology."]],
    "wiki-community": lambda c: [["Run edit-a-thons and translation drives", "Partner with universities, libraries and community groups."],
                                 ["Support new editors", "Provide onboarding and mentoring in the first months."]],
    "document": lambda c: list(DOCUMENT_STEPS),
}
_STEPS = {"asr": _steps_asr, "tts": _steps_tts, "mt": _steps_mt, "llm": _steps_llm, "kb": _steps_kb, "proof": _steps_proof}


def _steps(c: _Lang, key: str) -> list[list[str]]:
    if key in ("mt-variety", "llm-variety", "kb-variety"):
        return _steps_variety(c, key)
    fam = key.split("-")[0]
    if fam in _STEPS:
        return _STEPS[fam](c, key)
    fixed = _FIXED_STEPS.get(fam) or _FIXED_STEPS.get(key)
    return fixed(c) if fixed else []


# The rules after the coverage cards, in the order their cards are listed
_RULES = (_rules_keyboard, _rules_speech_input, _rules_translation, _rules_llms, _rules_proofing, _rules_assistant,
          _rules_langid, _rules_locale, _rules_text_data, _rules_first_steps)


def find(f: dict[str, Record], fold: bool = True, own: dict[str, Record] | None = None,
         std_name: str | None = None, doc: dict | None = None) -> list[dict]:
    """All opportunities for one language's facts, each with a rule key, type, technology, title,
    detail, gap, evidence, teams, starter kit (indicators of open resources) and what's still missing.
    For a spoken variety served through the standard its speakers write, f has the standard's text
    technologies; own (its own facts) and std_name (the standard's name) add translation and LLM cards
    where no service lists the variety itself."""
    c = _Lang(f, std_name, doc)
    if _rules_nothing_recorded(c):
        return c.out
    _rules_coverage(c)
    for rule in _RULES:
        rule(c)
    _rules_varieties(c, own)
    for o in c.out:
        o["steps"] = _va_needs(f, c.x, c.offered) + [c.launch("assistant", "voice assistants")] \
            if o["technology"] == "assistant" else _steps(c, o["key"])
    return _fold(_merge_improve(c.out)) if fold else c.out  # fold=False: every rule that fired, for tests of the rules themselves


# A technology with both a "more" card (services still to launch) and an "improve" card (the best measured below
# Good) gets one card: the "more" card, with the best figure beside the services that offer it, and the improve
# card's steps (collect, retrain and compare) before the launch
MERGE_IMPROVE = {"asr-improve": "asr-vendors", "mt-improve": "mt-vendors"}


def _merge_improve(out: list[dict]) -> list[dict]:
    by = {o["key"]: o for o in out}
    gone = set()
    for imp, more in MERGE_IMPROVE.items():
        i, m = by.get(imp), by.get(more)
        if not (i and m):
            continue
        if i.get("best"):
            m["fact"] = f"{m['gap_text']}, {i['best']}"
        m["steps"] = i["steps"] + [st for st in m["steps"] if st[0].startswith("Launch on")]
        for k in ("checked", "evidence", "starter", "teams"):
            m[k] = list(dict.fromkeys(m[k] + i[k]))
        m["size"] = max(m["size"], i["size"], key="S M L XL".split().index)  # its steps now include the improve card's
        gone.add(imp)
    return [o for o in out if o["key"] not in gone]


VOICE = {"speech_input", "tts", "assistant"}  # usable without reading or writing


def users(lang: dict, facts: dict[str, Record], technology: str) -> dict:
    """Potential users of a technology: all speakers, online now, and online in five years (every
    technology counts everyone online). Falls back to all speakers where connectivity data is missing.
    """
    sp = float(lang.get("speakers") or 0)
    kind = "voice" if technology in VOICE else "text"
    now, later = facts.get("reach_voice_share"), facts.get("reach_voice_share_5y")
    growth = facts["speaker_growth_5y"].value if "speaker_growth_5y" in facts else 1.0
    if now is None or later is None:
        return {"speakers": sp, "now": sp, "5y": sp, "kind": kind, "estimated": False}
    return {"speakers": sp, "now": sp * now.value, "5y": sp * growth * later.value, "kind": kind, "estimated": True}


def _reach(n: float) -> float:
    """log10(people) - 4: 10K scores 0, 1 billion scores 5."""
    return max(0.0, math.log10(max(n, 1)) - 4)


def rank(lang: dict, opps: list[dict], scores: dict, facts: dict[str, Record] | None = None,
         floors: dict[str, float] | None = None) -> list[dict]:
    """Priority = reach x gap x need x weight: the impact if the technology existed, computed three ways.

    priority     reach from all speakers
    priority_now reach from speakers who can use the technology today (see users)
    priority_5y  reach from those expected to in five years, times momentum:
                 1 + log2(growth in users) / 2, capped at 2, so a user base set to
                 double scores 1.5x and one set to quadruple scores 2x
    need:  1 minus the language's current score for that technology (from commercial and regional
           services alone on share and improve cards) (or its overall LTDI where unmeasured), floored at 0.1, so the same gap matters
           more where support is weakest. Open models don't lower it: licensing and legal risk keep
           companies from shipping them, so they train their own. A spoken variety counts its share of
           its standard's score where the standard serves it in part (text-to-speech: [written_standard] partial).
    weight: the technology's weight in the index (voice assistants, language identification and locale
           data count half), 1 for data collection.
    Effort (the T-shirt size) breaks ties, smallest first.
    """
    from .score import tech_score
    facts = facts or {}
    tech = scores["dimensions"]["tech"]["indicators"]
    techs = load_config()["dimensions"]["tech"]["technologies"]
    weights = {k: t.get("weight", 1) for k, t in techs.items()}
    effort = _effort_context(facts)
    for o in opps:
        o["work"] = _work(o, effort)
        t = TYPES[o["type"]]
        spec = techs.get(o["technology"], {})
        if o["type"] != "collect" and o["technology"] in tech and spec.get("consumer") and facts:
            current = tech_score(facts, {**spec, "open": []}) or 0.0  # commercial and regional services only
        elif o["technology"] in tech:
            current = tech[o["technology"]]
        elif o["technology"] == "data":
            current = scores["dimensions"]["data"]["score"]
        else:
            current = scores["ltdi"]
        current = max(current, (floors or {}).get(o["technology"], 0.0))  # a spoken variety's share of its standard's
        need = max(0.1, 1 - current)
        weight = weights.get(o["technology"], 1)
        base = o["gap"] * need * weight
        u = users(lang, facts, o["technology"])
        momentum = min(2.0, 1 + math.log2(u["5y"] / u["now"]) / 2) if u["now"] > 0 and u["5y"] > u["now"] else 1.0
        o["users"] = {k: (round(v) if isinstance(v, float) else v) for k, v in u.items()}
        o["need"] = round(need, 3)
        o["weight"] = weight
        o["reach"] = {"speakers": round(_reach(u["speakers"]), 3), "now": round(_reach(u["now"]), 3),
                      "5y": round(_reach(u["5y"]), 3)}
        o["momentum"] = round(momentum, 3)
        o["priority"] = round(_reach(u["speakers"]) * base, 3)
        o["priority_now"] = round(_reach(u["now"]) * base, 3)
        o["priority_5y"] = round(_reach(u["5y"]) * base * momentum, 3)
        o["workstream"] = t["workstream"]
    return sorted(opps, key=lambda o: (-o["priority_5y"], SIZES[o["size"]], o.get("key", "")))  # then rule name, so output is stable


@lru_cache(maxsize=1)
def resources() -> dict[str, dict]:
    return {r["indicator"]: r for r in read_csv(CONFIG / "resources.csv")}


def not_for_hours(f: dict[str, Record], tech: str) -> float:
    """Open speech hours a technology can't build from (resources.csv not_for): for text-to-speech, sets
    whose terms rule it out (Swivuriso) and YODAS2's YouTube audio (music, sound effects, loose subtitles)."""
    return math.fsum(_v(f, i) or 0 for i in _not_for(tech))


@functools.cache
def _not_for(tech: str) -> tuple[str, ...]:
    return tuple(i for i, r in resources().items()
                 if tech in r.get("not_for", "").split() and (i.startswith("speech_") or i.startswith("cv_")))


def _abbr(n: float) -> str:
    """275M, 10K, 1.2B: compact counts for the starter kit"""
    for size, unit in ((1e9, "B"), (1e6, "M"), (1e3, "K")):
        if n >= size:
            v = n / size
            return (f"{v:.1f}".rstrip("0").rstrip(".") if v < 10 else f"{v:.0f}") + unit
    return f"{n:.1f}" if 0 < n < 10 and n != int(n) else f"{n:.0f}"


def _size(fact: Record) -> str:
    v, u = fact.value, fact.unit
    if u == "hours":
        return _abbr(v) + (" hour" if _abbr(v) == "1" else " hours") + " of speech data"
    if u in ("words", "articles", "sentence pairs", "utterances"):
        return f"{_abbr(v)} {u}"
    if u == "editors":
        return f"{v:.0f} active editors"
    if u == "level 0-3":
        return ["no locale data", "basic coverage", "moderate coverage", "modern coverage"][int(v)]
    return "covers this language"


def _people(n: float) -> str:
    return _scaled(n, lambda v: f"{v:.0f}" if v >= 10 else f"{v:.1f}")


# A test set LTDI has run services on: the best result for the language, in place of its size ("Best WER: 15.3%")
_TEST_OF = {"speech_fleurs": ("speech_input", "FLEURS"), "flores_plus": ("mt", "FLORES+"), "test_bouquet": ("mt", "BOUQuET"),
            "test_ntrex": ("mt", "NTREX-128"), "test_salt31": ("mt", "SALT-31"), "test_gigaspeechbench": ("speech_input", "GigaSpeechBench")}
# the other test sets with results (LTDI's own, or published and counted, as GigaSpeechBench): a row of their own,
# with their best result, on any card for that technology
_MORE_TESTS = {"flores_plus": ("test_bouquet", "test_ntrex", "test_salt31"), "speech_fleurs": ("test_gigaspeechbench",)}


def _best_size(code: str | None, indicator: str, facts: dict | None = None) -> str | None:
    """The best figure on a test set among the services that offer the language: the same counted figures the
    improve card and the language page use (one per service), so the two never disagree"""
    if not facts or indicator not in _TEST_OF:
        return None
    tech, name = _TEST_OF[indicator]
    qs = [q for k, q in facts.items() if k.endswith("_quality") and isinstance(q, Counted) and q.figure is not None
          and q.test_set == name and k.startswith(_TECH_PREFIX[tech]) and _v(facts, k[:-len("_quality")])]
    if not qs:
        return None
    unit = qs[0].figure_unit
    if unit in ("% WER", "% CER"):
        return f"Best {unit[2:]}: {min(q.figure for q in qs):.1f}%"
    return f"Best chrF++: {max(q.figure for q in qs):.1f}"


_TECH_PREFIX = {"speech_input": "asr_", "mt": "mt_"}


def starter_kit(o: dict, facts: dict[str, Record], code: str | None = None, offered: dict[str, Record] | None = None) -> list[dict]:
    """offered: the facts the card itself was found from (which services offer the language), for test-set results"""
    res = resources()
    row = lambda i, size: {"indicator": i, "name": res[i]["name"], "what": res[i]["what"], "licence": res[i]["licence"],
                           "commercial": res[i].get("commercial", ""), "link": res[i]["link"], "size": size}
    # a test set's best result only on a card for the technology it measures (not FLORES+ on a language-model card)
    best = lambda i: _best_size(code, i, offered or facts) if _TEST_OF.get(i, ("",))[0] == o.get("technology") else None
    out = [row(i, best(i) or _size(facts[i])) for i in o["starter"] if i in res and i in facts
           and o.get("technology") not in res[i].get("not_for", "").split()]  # its terms or recordings rule out that use
    for main in (i for i in RULES.get(o["key"], {}).get("starter", o["starter"]) if i in _MORE_TESTS):  # after the main test set, or last where it doesn't cover the language
        at = next((n + 1 for n, k in enumerate(out) if k["indicator"] == main), len(out))
        out[at:at] = [row(i, b) for i in _MORE_TESTS[main] if (b := best(i))]
    return out


def explain(lang: dict, o: dict, facts: dict[str, Record]) -> str:
    """One plain sentence or three on why this opportunity matters."""
    u = o.get("users", {})
    name = lang["name"]
    if u.get("estimated"):
        who = "online"
        if u["5y"] > u["now"] * 1.05:
            people = (f"About {_people(u['now'])} {name} speakers are {who} today, and that should reach "
                      f"{_people(u['5y'])} within five years.")
        else:
            people = f"About {_people(u['now'])} {name} speakers are {who} today."
    elif lang.get("speakers"):
        people = f"{name} has about {_people(lang['speakers'])} speakers."
    else:
        people = f"No speaker count for {name}, so this can't be ranked by reach yet."
    kit = [k for k in starter_kit(o, facts, lang.get("code")) if k["indicator"] not in ("kb_gboard", "wikipedia_active_editors")]
    ready = ""
    if kit and o["type"] != "collect":
        ready = " Ready to use: " + "; ".join(f"{k['name']} ({k['size']})" for k in kit[:2]) + "."
    return f"{people}{ready}"


def reach_by_country(lang: dict, countries: dict[str, dict[str, float]]) -> list[dict]:
    rows = []
    for c in lang["countries"]:
        d = countries.get(c["code"], {})
        if not c.get("speakers") or "internet" not in d:
            continue
        rows.append({"code": c["code"], "name": c["name"], "speakers": c["speakers"],
                     "online": round(d["internet"] / 100, 3),
                     "online_5y": round(d.get("internet_5y", d["internet"]) / 100, 3)})
    return sorted(rows, key=lambda r: -r["speakers"])[:6]
