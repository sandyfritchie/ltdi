"""More services, so that each technology counts every major provider that publishes a language list
for it, not only the first one tracked. Each is read from its provider's own page:

  Google      Chrome's spell checker: the languages Chromium ships dictionaries for
              (kSupportedSpellCheckerLanguages in components/spellcheck; Google Docs' spelling and
              grammar suggestions cover six of them)
  Apple       spelling correction on the Mac (macOS feature availability: Autocorrection), and Apple
              Intelligence (iOS feature availability: Writing Tools, its core language feature)
  Grammarly   the languages its writing support covers (the FAQ on its languages page)
  Mistral AI  Voxtral 3's transcription and text-to-speech languages
  Alibaba     Model Studio's speech recognition (Qwen-Audio ASR, Fun-ASR, Qwen3-ASR, Paraformer) and
              speech synthesis (Qwen-Audio TTS, CosyVoice, Qwen3-TTS) languages: a language counts if any
              of its models lists it. Varieties of Chinese the lists name (Cantonese, Wu, Hokkien, ...)
              count for themselves; regional accents of Mandarin don't
  Amazon      Textract's text detection languages (its Category 3, which DetectDocumentText uses), the
              15 languages Amazon Nova is optimized for (it accepts 200 but names only these), and
              Comprehend's language detection
  Samsung     Galaxy AI: Writing Assist (an LLM writing tool, like Apple Intelligence's Writing Tools),
              from its Galaxy AI page, and the translating features (Live Translate, Interpreter), from
              its October 2026 announcement
  Google      also the Gemini Live API's languages (its developer guide's table), standing in for Gemini Live
              in the Gemini app, which publishes none (as Cloud Speech-to-Text stands in for Google's speech
              recognition)
  Meta        Muse Voice Transcribe, its speech-to-text API (the 25 languages its docs name)
  Microsoft   Copilot Voice's spoken languages (as a voice assistant; the Copilot row under LLMs already
              counts them), and Azure AI Language's language detection
  xAI         the Grok app's languages (its App Store listing: the app's interface languages, like the
              ChatGPT and Claude language settings, so they count where they name a language only)

DeepL Write is read with DeepL's other languages (deepl.py). Like docs_vendors.py, some of these hosts
aren't reachable from every machine; the monthly collectors refresh them.
"""

from __future__ import annotations

import base64
import re

from ..htmltables import text as page_text
from ..http import fetch
from ..records import Record
from ._common import ltdi_codes
from .vendors import COPILOT, UNRESOLVED, _read, between, code, named, save_entries, table, with_standard

CHROME = "https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/common/spellcheck_common.cc?format=TEXT"
CHROME_PAGE = "https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/common/spellcheck_common.cc"
MACOS = "https://www.apple.com/macos/feature-availability/"
IOS = "https://www.apple.com/ios/feature-availability/"
GRAMMARLY = "https://www.grammarly.com/languages"
VOXTRAL = "https://docs.mistral.ai/studio/audio/specs-and-limits/languages.md"
ALIBABA_ASR = "https://www.alibabacloud.com/help/en/model-studio/asr-model"
ALIBABA_TTS = "https://www.alibabacloud.com/help/en/model-studio/tts-model"
TEXTRACT = "https://docs.aws.amazon.com/textract/latest/dg/supported-languages.md"
GEMINI_LIVE = "https://ai.google.dev/gemini-api/docs/live-guide.md.txt"
MUSE_STT = "https://dev.meta.ai/docs/speech-to-text"
# Muse Voice Transcribe's 25 supported languages, read by hand: the docs page is drawn by script (December 2026)
MUSE_STT_LANGUAGES = ["Arabic", "Bengali", "Dutch", "English", "French", "German", "Hebrew", "Hindi", "Indonesian", "Italian",
                      "Japanese", "Kannada", "Korean", "Malay", "Mandarin Chinese", "Marathi", "Polish", "Portuguese", "Spanish",
                      "Tagalog", "Tamil", "Telugu", "Thai", "Turkish", "Vietnamese"]
NOVA = "https://docs.aws.amazon.com/nova/latest/userguide/what-is-nova.md"
COMPREHEND = "https://docs.aws.amazon.com/comprehend/latest/dg/how-languages.md"
GALAXY_AI = "https://www.samsung.com/sa_en/galaxy-ai/"
# Samsung's October 2026 announcement (docs_vendors.py reads Bixby's languages from it): the translating
# features' languages, newer than the Galaxy AI page's
GALAXY_NEWS = "https://news.samsung.com/ca/samsung-expands-language-support-across-ai-experiences-on-galaxy"
AZURE_LID = "https://learn.microsoft.com/en-us/azure/ai-services/language-service/language-detection/language-support"
GROK = "https://apps.apple.com/us/app/grok-ai-chat-video/id6670324846"

META = {  # indicator: (source, url, fewest languages a healthy read gives)
    "proof_google": ("Google Chrome spell check (Chromium's dictionaries)", CHROME_PAGE, 35),
    "proof_apple": ("Apple macOS spelling correction", MACOS + "#keyboard-autocorrection", 20),
    "proof_grammarly": ("Grammarly supported languages", GRAMMARLY, 15),
    "asr_mistral": ("Mistral Voxtral 3 transcription", VOXTRAL, 40),
    "tts_mistral": ("Mistral Voxtral TTS 3", VOXTRAL, 25),
    "asr_alibaba": ("Alibaba Cloud Model Studio speech recognition", ALIBABA_ASR, 40),
    "tts_alibaba": ("Alibaba Cloud Model Studio speech synthesis", ALIBABA_TTS, 40),
    "llm_app_apple": ("Apple Intelligence (Writing Tools)", IOS + "#apple-intelligence-writing-tools", 10),
    "llm_app_grok": ("Grok app languages (App Store)", GROK, 25),
    "llm_app_amazon": ("Amazon Nova optimized languages", NOVA, 12),
    "llm_app_samsung": ("Samsung Galaxy AI Writing Assist", GALAXY_AI, 25),
    "mt_samsung": ("Samsung Galaxy AI Live Translate and Interpreter", GALAXY_NEWS, 15),
    "ocr_amazon": ("Amazon Textract text detection", TEXTRACT, 30),
    "va_copilot_voice": ("Microsoft Copilot Voice languages", COPILOT, 40),
    "va_gemini_live": ("Gemini Live API languages", GEMINI_LIVE, 80),
    "asr_meta": ("Meta Muse Voice Transcribe", MUSE_STT, 20),
    "lid_amazon": ("Amazon Comprehend language detection", COMPREHEND, 80),
    "lid_azure": ("Azure AI Language language detection", AZURE_LID, 80),
}


def text(url: str) -> str:
    return fetch(url).decode("utf-8", "replace")


def lines(url: str) -> str:
    return re.sub(r"\n\s*\n+", "\n", page_text(text(url)))


def split(names: str) -> list[str]:
    """'A, B, and C.' -> [A, B, C]; commas inside brackets don't split."""
    out, depth, cur = [], 0, ""
    for ch in names:
        depth += ch == "("
        depth -= ch == ")"
        if ch == "," and not depth:
            out.append(cur)
            cur = ""
        else:
            cur += ch
    out.append(cur)
    # "..., Filipino and Gujarati": the last two are often joined by "and" alone
    out = [p for n in out for p in (re.split(r"\s+and\s+", n) if "(" not in n else [n])]
    return [re.sub(r"^\s*and\s+", "", n).strip(" .") for n in out if n.strip(" .")]


def gemini_live() -> tuple[set[str], int]:
    """The Live API guide's table of supported languages: 'Name | `code`' twice to a row, a row's cell sometimes
    giving several codes ('`en`, `en-US`, ...')."""
    body = text(GEMINI_LIVE)
    body = body[body.index("## Supported languages"):]
    body = body[:body.index("\n## ", 5)]
    pairs = re.findall(r"\|\s*([^|`]+?)\s*\|\s*((?:`[^`]+`(?:,\s*)?)+)", body)
    found = {c for n, cc in pairs if (c := code(cc.replace("`", ""), True, n) or next(iter(named([n], "va_gemini_live", speech=True)), None))}
    return found, len(pairs)


def chrome() -> tuple[set[str], int]:
    src = base64.b64decode(fetch(CHROME)).decode("utf-8")
    body = src[src.index("kSupportedSpellCheckerLanguages[]"):]
    body = body[:body.index("};")]
    pairs = re.findall(r'\{"([^"]+)",\s*"([^"]+)"\}', body)
    out = set()
    for lang, _ in pairs:
        _read.add(lang)
        if lang == "sh":  # Serbo-Croatian
            out |= {"hr", "sr", "bs"} & set(ltdi_codes())
        elif (c := code(lang)):
            out.add(c)
    return out, len({l.split("-")[0] for l, _ in pairs})


def apple_section(url: str, section: str) -> list[str]:
    h = text(url)
    i = h.index(f'<section id="{section}"')
    j = h.find("<section", i + 10)
    j = len(h) if j == -1 else j  # the last section runs to the end of the page
    items = [re.sub(r"<[^>]+>", "", li).strip() for li in re.findall(r"(?s)<li[^>]*>(.*?)</li>", h[i:j])]
    # "Chinese (Simplified) - not available in China mainland"
    return [re.sub(r"\s+[-–]\s+.*$", "", i) for i in items if i]


def grammarly() -> list[str]:
    m = re.search(r"Grammarly offers writing support for (.+?)\.\s", lines(GRAMMARLY))
    return split(m.group(1)) if m else []


def voxtral() -> tuple[list[tuple[str, str]], list[tuple[str, str]]]:
    t = text(VOXTRAL)

    def rows(start):
        part = t[t.index(start):]
        out = []
        for line in part.split("\n")[1:]:
            m = re.match(r"\|\s*([^|`]+?)\s*\|\s*`([A-Za-z_-]+)`", line)
            if m:
                out.append((m.group(1), m.group(2)))
            elif out and not line.startswith("|"):
                break
        return out
    return rows("#### STT languages"), rows("#### TTS languages")


def chinese_varieties(name: str, indicator: str) -> list[str]:
    """'Chinese (Mandarin, Cantonese, Wu; plus regional accents ...)' -> the varieties named before any
    'plus regional accents'; regional accents of Mandarin (Northeastern, Henan, ...) resolve to nothing."""
    m = re.match(r"Chinese\s*\((.*)\)$", name)
    if not m:
        return [name]
    inner = re.split(r";|—| - ", m.group(1))[0]
    out = []
    for v in split(inner):
        if v in ("Mandarin",) or (resolve_quiet(v)):
            out.append(v)
    return out or ["Chinese"]


def resolve_quiet(name: str) -> str | None:
    from ..names import resolve
    return resolve(name)


def alibaba(url: str, start: str, end: str, indicator: str) -> tuple[set[str], int]:
    """Each model's (or voice type's) list in the languages section: "model-a, model-b: Chinese (...),
    English, ..." or, under a voice type, the list alone."""
    t = lines(url)
    t = t[t.index(start):]
    t = t[:t.index(end)] if end in t else t
    names = []
    for line in t.split("\n"):
        line = line.strip()
        if any(s in line.lower() for s in ("not supported", "such as", "see ", "note ")):
            continue
        m = re.match(r"(?:[^:]*\):\s*|[a-z0-9][\w.\-, /]*:\s*)?((?:Chinese|[A-Z][a-z]+)\b.*)$", line)
        lst = m.group(1) if m else ""
        if not ("," in lst or lst.startswith("Chinese (")):
            continue
        for n in split(lst):
            n = re.sub(r"\s*\((?:dialects|varies)[^)]*\)$", "", n)
            names += chinese_varieties(n, indicator)
    return named(names, indicator, speech=True), len(set(names))


def textract() -> list[str]:
    m = re.search(r"\|\s*Category\s3\s*\|\s*([^|`]+?)\s*\|", text(TEXTRACT))
    names = split(m.group(1)) if m else []
    out = []
    for n in names:  # "Chinese (Simplified and Traditional)"
        out.append(re.sub(r"\s*\(Simplified and Traditional\)", "", n))
    return out


def nova() -> list[str]:
    m = re.search(r"Optimized for these \d+ languages:\s*(.+?)\.\*", text(NOVA))
    return split(m.group(1)) if m else []


def comprehend() -> tuple[set[str], int]:
    pairs = re.findall(r"^\|\s*([a-z]{2,3}(?:-[A-Za-z]+)?)\s*\|\s*([^|]+?)\s*\|", text(COMPREHEND), flags=re.M)
    out = set()
    for c, n in pairs:
        _read.add(n)
        got = code(c) or next(iter(named([n], "lid_amazon")), None)
        if got:
            out.add(got)
    return out, len(pairs)


def galaxy_ai(feature: str) -> list[str]:
    m = re.search(re.escape(feature) + r" supported languages:\s*([^\n]+)", lines(GALAXY_AI))
    return split(m.group(1)) if m else []


def galaxy_translation() -> list[str]:
    """Footnote 1: "Galaxy AI supports 24 languages: Arabic, Chinese (China mainland, Hong Kong, Taiwan), ...";
    the regions in brackets aren't separate languages."""
    m = re.search(r"Galaxy AI supports \d+ languages:\s*(.+?)\.\s*Regions in parentheses", lines(GALAXY_NEWS))
    return split(re.sub(r"\s*\([^)]*\)", "", m.group(1))) if m else []


def azure_lid() -> tuple[set[str], int]:
    rows = table(AZURE_LID, heading="Languages supported by Language Detection")
    out = set()
    for r in rows:
        c, n = r.get("Language Code", ""), r.get("Language", "")
        _read.add(n)
        got = code(c) or next(iter(named([n], "lid_azure")), None)
        if got:
            out.add(got)
    return out, len(rows)


def grok() -> list[str]:
    m = re.search(r'"title":"Languages","summary":"[^"]*","items":\[\{.*?"rawText":"([^"]+)"', text(GROK))
    return split(m.group(1)) if m else []


def collect() -> list[Record]:
    _read.clear()
    UNRESOLVED.clear()  # what this collector couldn't place, not what an earlier one in the same run couldn't
    found, entries = {}, {}

    def by_names(ind, names, speech=False):
        found[ind] = named(names, ind, speech)
        entries[ind] = len(names)

    found["proof_google"], entries["proof_google"] = chrome()
    by_names("proof_apple", apple_section(MACOS, "keyboard-autocorrection"))
    by_names("proof_grammarly", grammarly())
    stt, tts = voxtral()
    for ind, pairs in (("asr_mistral", stt), ("tts_mistral", tts)):
        found[ind] = {c for n, cc in pairs if (c := code(cc.replace("_", "-"), True, n) or next(iter(named([n], ind, speech=True)), None))}
        entries[ind] = len(pairs)
    found["asr_alibaba"], entries["asr_alibaba"] = alibaba(ALIBABA_ASR, "Models and languages", "Thank you!", "asr_alibaba")
    found["tts_alibaba"], entries["tts_alibaba"] = alibaba(ALIBABA_TTS, "Languages and dialects \n", "Thank you!", "tts_alibaba")
    by_names("llm_app_apple", apple_section(IOS, "apple-intelligence-writing-tools"))
    by_names("llm_app_grok", grok())
    by_names("llm_app_amazon", nova())
    by_names("llm_app_samsung", galaxy_ai("Writing Assist"))
    by_names("mt_samsung", galaxy_translation())
    by_names("ocr_amazon", textract())
    by_names("va_copilot_voice", between(
        COPILOT, "The following spoken languages are supported for voice conversations with Copilot in a personal Microsoft account.",
        "What causes an unsupported-language error?"), speech=True)
    found["va_gemini_live"], entries["va_gemini_live"] = gemini_live()
    by_names("asr_meta", MUSE_STT_LANGUAGES, speech=True)
    found["lid_amazon"], entries["lid_amazon"] = comprehend()
    found["lid_azure"], entries["lid_azure"] = azure_lid()
    save_entries(entries)
    found = {ind: with_standard(ind, cs) for ind, cs in found.items()}
    out = []
    for ind, (source, url, least) in META.items():
        if len(found[ind]) < least:
            raise RuntimeError(f"{ind}: only {len(found[ind])} languages read from {url}; has the page changed?")
        out += [Record(c, ind, int(c in found[ind]), "bool", source, url, method="scrape") for c in ltdi_codes()]
    for ind, names in UNRESOLVED.items():
        print(f"  unresolved for {ind or 'more vendors'}: {sorted(names)}")
    return out
