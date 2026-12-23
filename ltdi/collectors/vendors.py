"""Commercial language support, read from each company's own published lists.

One indicator per service (asr_google, kb_apple, ...), 1 if the service lists the language and 0
otherwise, plus depth indicators for services that publish more than a yes or no (Azure speech
features, Google voice types, Windows full or partial translation, ...). Pages that give language
codes are read by code; pages that give only names are resolved with ltdi.names, and names that
resolve to nothing are printed so config/language_names.csv can grow.

Run:  python -m ltdi.collectors vendors   (needs the vendors' documentation sites)
"""

from __future__ import annotations

from functools import lru_cache

import json
import html
import re
from collections import defaultdict

from .. import DATA
from ..crosswalk import _speech, to_ltdi
from ..htmltables import tables, text
from ..http import fetch
from ..names import resolve
from ..records import Record, read_records
from ._common import ltdi_codes

UNRESOLVED: dict[str, set[str]] = defaultdict(set)


# Pages that couldn't be read this run, or no longer have the list they had: their lists keep their last records
# (collect), so one broken page doesn't stop the other vendors
BROKEN: set[str] = set()


def page(url: str) -> str:
    try:
        return fetch(url).decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001 - any failure to read a page is reported and skipped
        print(f"  warning: could not read {url}: {e}", flush=True)
        BROKEN.add(url)
        return ""


def table(url: str, heading: str | None = None, first: str | None = None) -> list[dict]:
    """Rows (as {header: cell}) of the tables on a page whose heading or first header matches."""
    out = []
    for t in tables(page(url)):
        rows = t["rows"]
        if not rows or (heading and not t["heading"].startswith(heading)) or (first and rows[0][0] != first):
            continue
        out += [dict(zip(rows[0], r)) for r in rows[1:]]
    return out


def code(label: str, speech: bool = False, name: str = "") -> str | None:
    """LTDI code for a code cell; a cell can give alternatives ("iw or he"). speech=True for speech
    locales, where a country locale is the variety spoken there: ar-EG is Egyptian Arabic (see
    crosswalk.to_ltdi). name, the source's own wording for the row, is no longer needed."""
    # "zh-HK (yue-HK)": the code in brackets is the more specific one (Amazon Transcribe's Cantonese)
    label = re.sub(r"^\s*([A-Za-z-]+)\s*\(([A-Za-z]{2,3}-[A-Za-z]{2,4})\)\s*$", r"\2 or \1", label)
    for part in re.split(r"\s+or\s+|,", label):
        part = part.strip().replace("_", "-")
        if not part:
            continue
        c = to_ltdi(part, speech)
        if c:
            return c
    return None


def row_text(r: dict) -> str:
    return " ".join(str(v) for v in r.values())


@lru_cache(maxsize=1)
def _country_codes() -> dict[str, str]:
    from ..backbone import country_names

    return {name.lower(): cc for cc, name in country_names().items()}


def spoken(n: str) -> str | None:
    """For a speech service's 'Language (Country)' name, the variety spoken there, where a speech
    locale names one: 'Arabic (United Arab Emirates)' is Gulf Arabic (crosswalk.to_ltdi, speech=True)."""
    m = re.match(r"(.+?)\s*\((.+)\)$", n)
    if not m:
        return None
    lang, cc = resolve(m.group(1)), _country_codes().get(m.group(2).strip().lower())
    if not (lang and cc and f"{lang}-{cc}" in _speech()):
        return None
    return to_ltdi(f"{lang}-{cc}", speech=True)


# How many entries each company's list has (a language often has several: English (India), English (UK);
# Sindhi in two scripts), so a page can show "916 entries, 633 languages". named() and _codes() count the
# entries they read, and mark() credits them to the indicator it marks.
ENTRIES: dict[str, int] = defaultdict(int)
_read: set[str] = set()


@lru_cache(maxsize=1)
def _standard() -> dict[str, str]:
    """Variety a speech locale can name -> the standard language its country locales write: arz -> ar."""
    return {v: s for label, v in _speech().items() if (s := to_ltdi(label)) and s != v}


def with_standard(indicator: str, codes) -> set[str]:
    """A text-to-speech list's languages, plus the standard of each variety in it: a country's voice
    (ar-EG) speaks with that country's accent but mostly reads the standard written language, so it
    counts for both Egyptian Arabic and Arabic. Other technologies' lists are unchanged."""
    codes = set(codes)
    return codes | {_standard()[c] for c in codes if c in _standard()} if indicator.startswith("tts_") else codes


def named(names, indicator: str, speech: bool = False) -> set[str]:
    out = set()
    _read.update(n.strip() for n in names if n.strip())
    for n in names:
        n = n.strip()
        if not n:
            continue
        c = (speech and spoken(n)) or resolve(n)
        if c:
            out.add(c)
        elif c is None:
            UNRESOLVED[indicator].add(n)
    return out


def between(url: str, start: str, end: str) -> list[str]:
    """Lines of a page's text after the first `start` line and before the next `end` line; none if the page
    couldn't be read or no longer has them, so its list keeps its last records (collect)."""
    lines = [l.strip() for l in text(page(url)).split("\n") if l.strip()]
    i = lines.index(start) + 1 if start in lines else len(lines)
    j = next((k for k in range(i, len(lines)) if lines[k].startswith(end)), None)
    if j is None:
        if lines:
            print(f"  warning: no list from {start!r} to {end!r} on {url}; its page may have changed", flush=True)
            BROKEN.add(url)
        return []
    return lines[i:j]


# --- Apple ---------------------------------------------------------------------------------------

APPLE = "https://www.apple.com/ios/feature-availability/"
YOUTUBE = "https://support.google.com/youtube/answer/6373554?hl=en"
# Siri lists countries; a country named without languages means its main language
SIRI_COUNTRY = {"Australia": "en", "Austria": "de", "Brazil": "pt", "Chile": "es", "Denmark": "da",
                "France": "fr", "Germany": "de", "Italy": "it", "Japan": "ja", "Mexico": "es",
                "Netherlands": "nl", "New Zealand": "en", "Norway": "nb", "Russia": "ru", "South Korea": "ko",
                "Spain": "es", "Sweden": "sv", "Thailand": "th", "Türkiye": "tr", "United Kingdom": "en"}


def apple(section: str) -> list[str]:
    h = page(APPLE)
    i = h.find(f'<section id="{section}"')
    if i < 0:
        if h:
            print(f"  warning: no {section} section on {APPLE}; its page may have changed", flush=True)
        return []
    j = h.find("<section", i + 10)
    return [re.sub(r"<[^>]+>", "", li).strip() for li in re.findall(r"(?s)<li[^>]*>(.*?)</li>", h[i:j])]


def siri() -> set[str]:
    out = set()
    for item in apple("siri"):
        m = re.match(r"(.*?)\s*\((.*)\)$", item)
        if m:  # "Country (Language, Language)": as a speech locale, the language as spoken in that country
            out |= named([f"{l.strip()} ({m.group(1)})" for l in m.group(2).split(",")], "va_siri", speech=True)
        elif item in SIRI_COUNTRY:
            out.add(SIRI_COUNTRY[item])
        else:
            UNRESOLVED["va_siri"].add(item)
    return out


# --- Collect ------------------------------------------------------------------------------------

GOOGLE_STT = "https://docs.cloud.google.com/speech-to-text/docs/languages"
# Google's text-to-speech is every product it sells for it: Cloud Text-to-Speech's voices (Chirp 3 HD and Gemini-TTS
# among them) and the Gemini API's TTS models, whose list is longer
GOOGLE_TTS = ["https://docs.cloud.google.com/text-to-speech/docs/voices",
              "https://docs.cloud.google.com/text-to-speech/docs/chirp3-hd",
              "https://docs.cloud.google.com/text-to-speech/docs/gemini-tts",
              "https://ai.google.dev/gemini-api/docs/speech-generation.md.txt"]
GOOGLE_OCR = "https://cloud.google.com/vision/docs/languages"
GBOARD = "https://support.google.com/gboard/answer/6380730"
GEMINI = "https://support.google.com/gemini/answer/13575153?hl=en"
# Google's voice assistant is counted from the Gemini Live API's list (more_vendors.py): Gemini is replacing
# Google Assistant, whose list on support.google.com/googlenest/answer/7550584 no longer changes, and every
# language there and in Gemini for Home's list is in the Live API's.
AZURE_SPEECH = "https://learn.microsoft.com/azure/ai-services/speech-service/language-support"
AZURE_MT = "https://learn.microsoft.com/azure/ai-services/Translator/language-support"
AZURE_OCR = "https://learn.microsoft.com/azure/ai-services/computer-vision/language-support"
SWIFTKEY = "https://support.microsoft.com/en-us/swiftkey-keyboard/what-languages-are-currently-supported-for-microsoft-swiftkey-keyboard"
COPILOT = "https://support.microsoft.com/en-us/Microsoft-Copilot/supported-regions-and-languages-in-microsoft-copilot"
OFFICE = "https://support.microsoft.com/en-us/office/language-accessory-pack-for-microsoft-365-82ee1236-0f9a-45ee-9c72-05b026ee809f"
WINDOWS = "https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/available-language-packs-for-windows"
TRANSCRIBE = "https://docs.aws.amazon.com/transcribe/latest/dg/supported-languages.html"
POLLY = "https://docs.aws.amazon.com/polly/latest/dg/supported-languages.html"
AMAZON_MT = "https://docs.aws.amazon.com/translate/latest/dg/what-is-languages.html"
ALEXA = "https://developer.amazon.com/en-US/docs/alexa/custom-skills/develop-skills-in-multiple-languages.html"
# Alexa+ is replacing Alexa, in early access in most countries. Amazon has no language list for it, so these
# are the languages its own announcements name, or a country's main language where they name only the
# country (as for Siri). Checked November 2026; a language counts if either Alexa or Alexa+ has it.
ALEXA_PLUS_SOURCES = {
    "https://aboutamazon.com/news/devices/alexa-plus-international-launch":
        # US, UK, Australia and Canada (English and French); Mexico and Spain; Italy; Germany and Austria;
        # France; Brazil; Japan (updated 28 October 2026)
        ["en", "fr", "es", "it", "de", "pt", "ja"],
    "https://www.aboutamazon.in/news/device-and-alexa/things-to-try-new-alexa-plus":
        ["en", "hi"],  # "English, Hindi, and Hinglish" (16 September 2026)
}
ALEXA_PLUS = sorted({c for cs in ALEXA_PLUS_SOURCES.values() for c in cs})

# indicator: (unit, source, url)
META = {
    "asr_google": ("bool", "Google Cloud Speech-to-Text", GOOGLE_STT),
    "asr_azure": ("bool", "Azure AI Speech (speech-to-text)", AZURE_SPEECH + "?tabs=stt"),
    "asr_azure_features": ("features of 10", "Azure speech-to-text features", AZURE_SPEECH + "?tabs=stt"),
    "asr_apple": ("bool", "Apple iOS dictation", APPLE + "#dictation"),
    "asr_amazon": ("bool", "Amazon Transcribe", TRANSCRIBE),
    "asr_youtube": ("bool", "YouTube automatic captions", YOUTUBE),
    "tts_apple": ("bool", "Apple iOS VoiceOver voices", APPLE + "#accessibility-voiceover"),
    "mt_apple": ("bool", "Apple Translate app", APPLE + "#translate-translate-app"),
    "tts_google": ("bool", "Google Cloud Text-to-Speech", " ".join(GOOGLE_TTS)),
    "tts_google_voice_types": ("types of 9", "Google Cloud TTS voice types", " ".join(GOOGLE_TTS)),
    "tts_azure": ("bool", "Azure AI Speech (text-to-speech)", AZURE_SPEECH + "?tabs=tts"),
    "tts_amazon": ("bool", "Amazon Polly", POLLY),
    "mt_amazon": ("bool", "Amazon Translate", AMAZON_MT),
    "mt_azure": ("bool", "Azure AI Translator", AZURE_MT),
    "mt_azure_features": ("features of 6", "Azure Translator language features", AZURE_MT),
    "kb_gboard": ("bool", "Gboard (Android)", GBOARD),
    "kb_swiftkey": ("bool", "Microsoft SwiftKey (Android)", SWIFTKEY),
    "kb_apple": ("bool", "Apple iOS QuickType keyboard", APPLE + "#quicktype-keyboard-language-support"),
    "kb_apple_features": ("features of 4", "Apple iOS QuickType keyboard features", APPLE + "#quicktype-keyboard-autocorrection"),
    "llm_app_gemini": ("bool", "Gemini web app", GEMINI),
    "llm_app_copilot": ("bool", "Microsoft Copilot app (text and voice)", COPILOT),
    "ui_ios": ("bool", "Apple iOS system language", APPLE + "#system-language-system-language"),
    "ui_windows": ("bool", "Windows display language", WINDOWS),
    "ui_windows_level": ("levels of 2", "Windows display language", WINDOWS),
    "ui_office": ("bool", "Microsoft 365 display language", OFFICE),
    "ui_office_level": ("levels of 2", "Microsoft 365 display language", OFFICE),
    "proof_office": ("bool", "Microsoft 365 proofing tools", OFFICE),
    "ocr_google": ("bool", "Google Cloud Vision OCR", GOOGLE_OCR),
    "ocr_google_level": ("levels of 2", "Google Cloud Vision OCR", GOOGLE_OCR),
    "ocr_azure": ("bool", "Azure AI Vision OCR (printed text)", AZURE_OCR),
    "ocr_azure_handwriting": ("bool", "Azure AI Vision OCR (handwriting)", AZURE_OCR),
    "ocr_apple": ("bool", "Apple iOS Live Text", APPLE + "#live-text-live-text"),
    "va_siri": ("bool", "Apple Siri", APPLE + "#siri"),
    "va_alexa": ("bool", "Amazon Alexa or Alexa+", " ".join([ALEXA, *ALEXA_PLUS_SOURCES])),
}
DEPTH = {"asr_azure_features", "tts_google_voice_types", "mt_azure_features", "kb_apple_features",
         "ui_windows_level", "ui_office_level", "ocr_google_level"}
TICK = ("✅", "✔", "Yes")
VOICE_TYPE = {"Standard": "Standard", "Wavenet": "WaveNet", "Neural2": "Neural2", "Studio": "Studio",
              "Polyglot": "Polyglot", "News": "News", "Chirp-HD": "Chirp HD", "Chirp3-HD": "Chirp3-HD"}


def _codes(rows, col, speech: bool = False) -> set[str]:
    _read.update(r.get(col, "").strip() for r in rows if r.get(col, "").strip())
    return {c for c in (code(r.get(col, ""), speech, row_text(r)) for r in rows) if c}


class Found:
    """What the pages say: each indicator's languages and values, with a note on some."""

    def __init__(self):
        self.value: dict[str, dict[str, float]] = defaultdict(dict)
        self.note: dict[str, dict[str, str]] = defaultdict(dict)

    def mark(self, indicator: str, codes, note: str | None = None) -> None:
        """The languages a list has, and how many entries it has (those read since the last mark)."""
        ENTRIES[indicator] += len(_read)
        _read.clear()
        # a country's voice (ar-EG) speaks with that country's accent but mostly reads the standard
        # written language, so it counts for both the variety and the standard
        for c in with_standard(indicator, codes):
            self.value[indicator][c] = 1
            if note:
                self.note[indicator].setdefault(c, note)

    def level(self, name: str, c: str, level: int, note: str = "") -> None:
        """A language's support at a level (2 full, 1 partial); the highest the page gives counts."""
        self.value[name][c] = 1
        if level > self.value[name + "_level"].get(c, 0):
            self.value[name + "_level"][c] = level
            self.note[name + "_level"][c] = note

    def features(self, indicator: str, by_lang: dict[str, set[str]], weights: dict | None = None) -> None:
        _read.clear()  # names read for features aren't a list's entries
        for c, feats in by_lang.items():
            self.value[indicator][c] = sum((weights or {}).get(f, 1) for f in feats)
            self.note[indicator][c] = "Has: " + ", ".join(sorted(feats)) if feats else "None counted"


PENDING: dict[str, int] = {}  # each list's entries, saved once the records pass the drop check (after_write)


def after_write() -> None:
    save_entries(PENDING)


def save_entries(entries: dict[str, int]) -> None:
    """Record how many entries each list has, beside the other collectors' counts (data/list_entries.json)."""
    path = DATA / "list_entries.json"
    have = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    have.update(entries)
    path.write_text(json.dumps(dict(sorted(have.items())), indent=1) + "\n", encoding="utf-8")


def google_tts(found: Found) -> None:
    types: dict[str, set[str]] = defaultdict(set)
    for r in table(GOOGLE_TTS[0], first="Language"):  # the type is in the voice name: en-US-Neural2-A
        if (c := code(r.get("Language code", ""), speech=True, name=row_text(r))):
            m = re.match(r"[a-z]{2,3}-[A-Za-z]{2,4}-(.+)-[^-]+$", r["Voice name"])
            t = VOICE_TYPE.get(m.group(1)) if m else "Gemini-TTS"  # Gemini voices have bare names
            if t:
                types[c].add(t)
    for r in table(GOOGLE_TTS[1], heading="Language availability"):
        if (c := code(r.get("BCP-47 Code", ""), speech=True, name=row_text(r))):
            types[c].add("Chirp3-HD")
    for r in table(GOOGLE_TTS[2], heading="Available languages"):
        if (c := code(r.get("BCP-47 code", ""), speech=True, name=row_text(r))):
            types[c].add("Gemini-TTS" + ("" if r.get("Launch readiness") == "GA" else " (preview)"))
    # the Gemini API's TTS models: a Markdown table of language names, ticked for each model
    body = re.search(r"## Supported languages(.*?)\n## ", page(GOOGLE_TTS[3]), flags=re.S)
    if not body:
        BROKEN.add(GOOGLE_TTS[3])
        return
    for c in named(re.findall(r"^\|\s*([^|\n]+?)\s*\|\s*\u2714", body.group(1), flags=re.M), "tts_google", speech=True):
        types[c].add("Gemini-TTS")
    found.mark("tts_google", types)
    found.features("tts_google_voice_types", {c: {t.replace(" (preview)", "") for t in ts} for c, ts in types.items()})


def google_ocr(found: Found) -> None:
    for heading, level, note in (("Supported languages", 2, ""), ("Experimental languages", 1, "Experimental")):
        for r in table(GOOGLE_OCR, heading=heading):
            if (c := code(r["languageHints code"])):
                if note and c not in found.value["ocr_google"]:
                    found.note["ocr_google"][c] = note
                found.level("ocr_google", c, level, note)


def google(found: Found) -> None:
    """Google Translate (mt_google) is its language menu, read by hand: translate_app.py."""
    found.mark("asr_google", _codes(table(GOOGLE_STT, first="Location"), "BCP-47", speech=True))
    google_tts(found)
    google_ocr(found)
    found.mark("kb_gboard", named(between(GBOARD, "Find supported languages", "Android phone"), "kb_gboard"))
    gemini = [n for t in tables(page(GEMINI)) if t["heading"].startswith("Supported languages")
              for row in t["rows"] for cell in row for n in cell.split("\n")]
    found.mark("llm_app_gemini", named(gemini, "llm_app_gemini"))
    # YouTube: automatic captions, Google's speech recognition on videos and Shorts
    t = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", page(YOUTUBE))))
    m = re.search(r"Automatic captions are available in (.*?)\. ", t)
    if m:
        names = [n.strip() for n in re.split(r",\s*", m.group(1).replace(" and ", ", ")) if n.strip()]
        found.mark("asr_youtube", named([{"Cantonese/Hong Kong": "Cantonese (Hong Kong)"}.get(n, n) for n in names],
                                        "asr_youtube", speech=True))


# Azure's speech-to-text table: its columns, and the words its custom-speech column can hold
AZURE_STT = {"Real-time transcription support": "real-time", "Batch transcription support": "batch",
             "Monolingual post-stream refinement support": "monolingual refinement",
             "Multilingual post-stream refinement support": "multilingual refinement",
             "Fast transcription support": "fast transcription", "Azure LLM Speech transcription support": "LLM speech"}
AZURE_CUSTOM = {"Labeled audio": "custom speech with labeled audio", "Pronunciation": "custom pronunciation",
                "Output format": "display format"}
AZURE_MT_FEATURES = ("Custom Translator", "Auto Language Detection", "Dictionary", "LLM translation",
                     "Adaptive custom translation")


def azure_speech(found: Found) -> None:
    stt = defaultdict(set)
    for r in table(AZURE_SPEECH + "?tabs=stt", first="Locale (BCP-47)"):
        c = code(r["Locale (BCP-47)"], speech=True, name=row_text(r))
        if c:
            stt[c] |= {feat for col, feat in AZURE_STT.items() if r.get(col, "").startswith(TICK)}
            stt[c] |= {feat for word, feat in AZURE_CUSTOM.items() if word in r.get("Custom speech support", "")}
    for r in table(AZURE_SPEECH + "?tabs=stt", heading="MAI-Transcribe"):
        if (c := code(r["Language code"], speech=True, name=row_text(r))) and any(v.startswith(TICK) for v in r.values()):
            stt[c].add("MAI-Transcribe")
    asr = {c for c, f in stt.items() if f & {"real-time", "batch", "fast transcription", "MAI-Transcribe"}}
    found.mark("asr_azure", asr)
    found.features("asr_azure_features", {c: stt[c] for c in asr})
    found.mark("tts_azure", _codes(table(AZURE_SPEECH + "?tabs=tts", heading="Text to speech voices"),
                                   "Locale (BCP-47)", speech=True))


def azure_mt(found: Found) -> None:
    def language(r: dict, col: str) -> str | None:
        c = code(r[col])
        return "ckb" if c == "ku" and "Central" in r.get("Language", "") else c  # Azure's "ku" is Sorani; Kurmanji is "kmr"

    mt = {}
    for r in table(AZURE_MT, heading="Translation"):
        c = language(r, "Language code")
        if c and r.get("Cloud – Text translation and Document translation", "").startswith(TICK):
            mt.setdefault(c, set()).update(col.lower() for col in AZURE_MT_FEATURES if r.get(col, "").startswith(TICK))
    for r in table(AZURE_MT, heading="Document translation"):
        c = language(r, "Language Code")
        if c in mt:
            if r.get("Supported for target language?") == "Yes":
                mt[c].add("scanned documents")
            elif r.get("Supported for source language?") == "Yes":
                mt[c].add("scanned documents (source only)")
    found.mark("mt_azure", mt)
    found.features("mt_azure_features", mt, {"scanned documents (source only)": 0.5})


def azure_ocr(found: Found) -> None:
    for heading, ind in (("Printed text", "ocr_azure"), ("Handwritten text", "ocr_azure_handwriting")):
        for t in tables(page(AZURE_OCR)):
            if t["heading"].startswith(heading):
                # "Punjabi (Arabic) | pa" is Shahmukhi Punjabi, whatever its code says
                found.mark(ind, {("pnb" if c == "pa" and "Arabic" in n else c) for r in t["rows"][1:]
                                 for n, c in zip(r[0::2], map(code, r[1::2])) if c})


def office(found: Found) -> None:
    seen = set()
    for t in tables(page(OFFICE)):  # one table per language, for each Office version; the first set is current
        rows = t["rows"]
        if len(rows) < 2 or rows[0][:2] != ["Language", "Culture (ll-cc)"]:
            continue
        if t["heading"] in seen:
            break
        seen.add(t["heading"])
        r = dict(zip(rows[0], rows[1]))
        c = code(r["Culture (ll-cc)"])
        if not c:
            continue
        extent, desc = r["Extent of localization"], r["Description"]
        if extent == "Proofing Tools only" or "roofing" in desc and "not include proofing" not in desc.lower():
            found.value["proof_office"][c] = 1
        if extent == "Full":
            found.level("ui_office", c, 2)
        elif extent == "Partial":
            found.level("ui_office", c, 1, "Partial: some apps and menus stay in another language")


def windows(found: Found) -> None:
    for t in tables(page(WINDOWS)):
        if not t["rows"] or t["rows"][0][:2] != ["Language/region", "Language/region tag"]:
            continue
        full = t["heading"].startswith("Language Packs")
        for r in t["rows"][1:]:
            if (c := code(r[1])):
                found.level("ui_windows", c, 2 if full else 1,
                            "" if full else "Language interface pack: partly translated, over a base language")


def microsoft(found: Found) -> None:
    azure_speech(found)
    azure_mt(found)
    azure_ocr(found)
    found.mark("kb_swiftkey", named(between(SWIFTKEY, "The following list is regularly updated.", "(* = no Flow)"),
                                    "kb_swiftkey"))
    copilot = between(COPILOT, "What languages are currently supported in Microsoft Copilot prompts and responses?",
                      "Copilot Voice languages")
    # Copilot Voice: spoken conversations with Copilot, in languages its text list doesn't always name
    voice = between(COPILOT, "The following spoken languages are supported for voice conversations with Copilot in a personal Microsoft account.",
                    "What causes an unsupported-language error?")
    found.mark("llm_app_copilot", named([n for n in copilot + voice if "accounts" not in n], "llm_app_copilot"))
    office(found)
    windows(found)


def apple_ios(found: Found) -> None:
    for ind, section, speech in (("asr_apple", "dictation", True),
                                 ("kb_apple", "quicktype-keyboard-language-support", False),
                                 ("ocr_apple", "live-text-live-text", False),
                                 # VoiceOver reads the screen aloud in each of these voices: text-to-speech on iPhone
                                 ("tts_apple", "accessibility-voiceover", True),
                                 ("mt_apple", "translate-translate-app", False),
                                 ("ui_ios", "system-language-system-language", False)):
        found.mark(ind, named(apple(section), ind, speech=speech))
    feats = defaultdict(set)
    for section, feat in (("quicktype-keyboard-autocorrection", "Autocorrection"),
                          ("quicktype-keyboard-predictive-typing", "Predictive typing"),
                          ("quicktype-keyboard-multilingual-typing", "Multilingual typing"),
                          ("quicktype-keyboard-quickpath", "QuickPath")):
        for c in named(apple(section), "kb_apple_features"):
            feats[c].add(feat)
    found.features("kb_apple_features", {c: feats.get(c, set()) for c in found.value["kb_apple"]})
    found.mark("va_siri", siri())


def amazon(found: Found) -> None:
    found.mark("asr_amazon", _codes(table(TRANSCRIBE, heading="Supported languages"), "Language code", speech=True))
    found.mark("tts_amazon", _codes(table(POLLY, first="Language"), "Language code", speech=True))
    found.mark("mt_amazon", _codes(table(AMAZON_MT, heading="Supported languages"), "Language code"))
    found.mark("va_alexa", _codes(table(ALEXA, first="Locale code"), "Locale code", speech=True))
    found.mark("va_alexa", ALEXA_PLUS, "Also Alexa+ (early access in most countries)")


def collect() -> list[Record]:
    # this collector's own unplaced names and entries, not those of collectors run before it that read through named()
    UNRESOLVED.clear()
    _read.clear()
    ENTRIES.clear()
    BROKEN.clear()
    found = Found()
    for company in (google, microsoft, apple_ios, amazon):
        company(found)

    for ind, names in sorted(UNRESOLVED.items()):
        print(f"  {ind}: {len(names)} names not resolved, e.g. {', '.join(sorted(names)[:12])}")
    unread = {ind for ind, (_, _, url) in META.items()
              if not found.value.get(ind) or any(u.split("#")[0] in BROKEN for u in url.split())}
    PENDING.clear()
    PENDING.update({ind: n for ind, n in ENTRIES.items() if n and ind in META and ind not in unread})
    out = []
    path = DATA / "records" / "vendors.csv"
    last = read_records(path, ltdi_codes()) if path.exists() else []
    for ind, (unit, source, url) in META.items():
        if ind in unread:
            kept = [r for r in last if r.indicator == ind]
            if not kept:
                raise RuntimeError(f"{ind}: nothing read from {url}; has the page changed?")
            print(f"  warning: {ind}: nothing read from {url}; keeping its last records ({kept[0].retrieved})", flush=True)
            out += kept
            continue
        langs = sorted(found.value[ind]) if ind in DEPTH else ltdi_codes()
        out += [Record(c, ind, found.value[ind].get(c, 0), unit, source, url, method="scrape",
                       note=found.note[ind].get(c, "")) for c in langs]
    return out
