"""Open-source language tools, read from their public language lists.

  ui_firefox          Firefox: shipped interface translations (browser/locales/all-locales)
  ui_libreoffice      LibreOffice: shipped interface translations (solenv/inc/langlist.mk) at least UI_COMPLETE %
                      translated on its development branch (its Weblate's statistics)
  ui_wordpress        WordPress: shipped core interface language packs (api.wordpress.org/translations/core/1.0/),
                      built only once a locale's front end is 90% translated and its admin 75%
  ocr_open_tesseract  Tesseract OCR: trained models in tessdata_best
  ocr_open_easyocr    EasyOCR: supported recognition languages (easyocr/config.py)
  ocr_open_surya      Surya OCR: 91 evaluated languages (static/docs/multilingual.md)
  proof_hunspell      Spell-check dictionaries shipped with LibreOffice (Hunspell format)
  proof_languagetool  LanguageTool: grammar and style checker language modules
  lid_glotlid         GlotLID v3: open language identification model (labels with test scores)
  lid_cld3            CLD3: compact open language identification model
  lid_afrolid         AfroLID: open neural language identification for 517 African languages
  kb_open_keyman      Keyman: open keyboard layouts (language tags in each package's .kps file)
  kb_open_xkb         Linux XKB: standard and extra keyboard layouts (xkeyboard-config)
  mt_open_madlad      MADLAD-400 MT (Google): open translation model; only the languages its paper evaluates
                      (FLORES-200, NTREX and Gatones tables) and that are in MADLAD-400, as its authors note
                      they could evaluate only some of the 400+ it was trained on
  mt_open_indictrans2 IndicTrans2 (AI4Bharat): open translation model for 22 scheduled Indian languages and English
  mt_open_seamless    SeamlessM4T v2 (Meta): open multilingual text translation (95 languages)
  mt_open_apertium    Apertium: open rule-based machine translation (shipped APy language pairs)
  asr_open_seamless   SeamlessM4T v2 (Meta): open multilingual speech recognition (95 languages)
  asr_open_cohere     Cohere Transcribe 2: open-weight 2B speech recognition model (14 languages)
  tts_open_espeak     eSpeak NG: open text-to-speech (docs/languages.md), the voices of the NVDA screen reader and
                      many others
  tts_open_piper      Piper: open neural text-to-speech voices (VOICES.md)
  tts_open_seamless   SeamlessM4T v2 (Meta): open multilingual text-to-speech (36 languages)
  tts_open_cosyvoice  CosyVoice 2 (Alibaba FunAudioLLM): open neural text-to-speech (9 languages)

Run:  python -m ltdi.collectors open_tools   (reads four repos with git; needs git)
"""

from __future__ import annotations

import ast
import json
import re
import sys

from ..crosswalk import to_ltdi
from ..http import fetch_json, fetch_text, request
from ..records import Record
from . import present
from ._common import git_files, git_tree, presence

# Every source is pinned to the commit read (update a pin deliberately, and re-run the collector)
FIREFOX = "https://raw.githubusercontent.com/mozilla-firefox/firefox/6beeccd5eef3aa453b1a9bd267f6410b0f38121e/browser/locales/all-locales"
LIBREOFFICE = "https://raw.githubusercontent.com/LibreOffice/core/9d1a20a4ec164b14171fa055c594c62422a72178/solenv/inc/langlist.mk"
TESSERACT, TESSERACT_COMMIT = "https://github.com/tesseract-ocr/tessdata_best", "e12c65a915945e4c28e237a9b52bc4a8f39a0cec"
EASYOCR = "https://raw.githubusercontent.com/JaidedAI/EasyOCR/2f77e2e8125d666af859a57d49014731ecbf40c6/easyocr/config.py"
DICTIONARIES, DICTIONARIES_COMMIT = "https://github.com/LibreOffice/dictionaries", "c0865a85eb67dc377f2cf8e8fe2c4fa9e53f0dcb"
LANGUAGETOOL, LANGUAGETOOL_COMMIT = "https://github.com/languagetool-org/languagetool", "108f3543d4e413413700e1c9259a81460a7f05a5"
GLOTLID = "https://raw.githubusercontent.com/cisnlp/GlotLID/8e1992af81842155d2a48d9087b223bca66b1f13/languages-v3.md"
CLD3 = "https://raw.githubusercontent.com/google/cld3/b48dc46512566f5a2d41118c8c1116c4f96dc661/README.md"
ESPEAK = "https://raw.githubusercontent.com/espeak-ng/espeak-ng/ee9fa7cc4704d683020526f47a9655f14c8d5f4c/docs/languages.md"
PIPER = "https://raw.githubusercontent.com/rhasspy/piper/73c04d81d5590ecc46e522de3601ce7fb29fc2be/VOICES.md"
XKB_COMMIT = "2ec770a0085bf776de749e185ca40e50213fb21f"
XKB_BASE = f"https://gitlab.freedesktop.org/xkeyboard-config/xkeyboard-config/-/raw/{XKB_COMMIT}/rules/base.xml"
XKB_EXTRAS = f"https://gitlab.freedesktop.org/xkeyboard-config/xkeyboard-config/-/raw/{XKB_COMMIT}/rules/base.extras.xml"
MINT = "https://cxserver.wikimedia.org/v2/list/mt"
TARTUNLP = "https://api.tartunlp.ai/translation/v2"
OPUSMT = "https://huggingface.co/api/models?author=Helsinki-NLP&search=opus-mt-&limit=1000"
MADLAD_MT = "https://arxiv.org/abs/2309.04662"
MADLAD_MT_DAY = "2026-11-23"
# Read from the paper's evaluation tables (appendix, ar5iv.labs.arxiv.org/html/2309.04662) and its language table;
# Berber (ber, a family label) is left out. Regional and script variants are listed as the paper gives them.
# English is added: every evaluated pair translates to or from it, so the tables don't list it on its own.
MADLAD_MT_CODES = """ace, ady, af, ak, am, ar, ar_MA, as, av, awa, ay, az, ba, ban, bbc, bci, be, bew, bg, bho, bm, bn, bo, bs,
ca, ce, ceb, chr, cjk, ckb, cs, cv, cy, da, de, din, doi, dv, dyu, dz, ee, el, en, eo, es, es_MX, et, eu, fa,
fa_AF, ff, fi, fil, fj, fo, fon, fr, fr_CA, ga, gd, gl, gn, gom, gu, ha, he, hi, hmn, hne, hr, ht, hu, hy,
id, ig, ilo, is, iso, it, ja, jv, ka, kac, kbp, kg, kk, kl, km, kmb, kn, ko, kri, ks, ku, ky, lb, lg, ln, lo,
lt, ltg, lus, lv, mad, mag, mai, meo, mey, mg, mi, min, mk, ml, mn, mni, mr, ms, mt, my, nd, ne, nl, no, nso,
ny, oc, om, or, pa, pag, pap, pl, ps, pt, pt_PT, qu, quc, quy, rn, ro, ru, rw, sa, sd, sg, shn, si, sk, skr,
sl, sm, sn, so, sq, sr, ss, st, su, sv, sw, ta, te, tg, th, ti, tiv, tk, tn, to, tpi, tr, ts, tt, ug, uk, ur,
uz, ve, vec, vi, war, wo, xh, yi, yo, yua, yue, zh, zu, zza"""
KEYMAN, KEYMAN_COMMIT = "https://github.com/keymanapp/keyboards", "87aca49ac813fd7ff68a2c9ef030440e99b49af8"
INDICTRANS2 = "https://raw.githubusercontent.com/AI4Bharat/IndicTrans2/4f08e39cc6bf13cd62e2445dc725f22bff1a9219/README.md"
INDICTRANS2_PAGE = "https://github.com/AI4Bharat/IndicTrans2"
SEAMLESS = "https://raw.githubusercontent.com/facebookresearch/seamless_communication/bbef466fb2071367c67b9b4e0e48d51952b464f5/demo/m4tv2/lang_list.py"
SEAMLESS_PAGE = "https://github.com/facebookresearch/seamless_communication"
APERTIUM = "https://apertium.org/apy/listPairs"
SURYA = "https://raw.githubusercontent.com/datalab-to/surya/6fc90ac40405ff0128f77df0a839d6abc82cc8d5/static/docs/multilingual.md"
SURYA_PAGE = "https://github.com/datalab-to/surya"
WORDPRESS = "https://api.wordpress.org/translations/core/1.0/"
# A language can be in LibreOffice's build list with only a small part of its interface translated: it counts only
# from this share of its strings (Firefox's list is of locales it ships; WordPress builds a pack only for a locale
# mostly translated). The statistics are for the development branch, which holds strings added since the last
# release, so a maintained translation sits a little below its shipped one (Arabic 73%, Korean 76%)
UI_COMPLETE = 70
# LibreOffice build tags whose Weblate code differs
LIBREOFFICE_WEBLATE = {"zh-cn": ["zh-hans", "zh-cn"], "zh-tw": ["zh-hant", "zh-tw"], "nb": ["nb-no", "nb"], "pa-in": ["pa", "pa-in"]}
LIBREOFFICE_STATS = "https://translations.documentfoundation.org/api/projects/libo_ui-master/languages/"


def _tag(t: str) -> str:
    return t.replace("_", "-").lower()


def weblate_complete(data) -> set[str]:
    """Tags at least UI_COMPLETE % translated in a Weblate project's language statistics."""
    rows = data if isinstance(data, list) else data.get("results", [])
    return {_tag(r["code"]) for r in rows if (r.get("translated_percent") or 0) >= UI_COMPLETE}


def _weblate_stats(url: str) -> tuple[set[str], dict[str, float]]:
    """(tags at least UI_COMPLETE % translated, {tag: % translated})"""
    rows, data = [], fetch_json(url)
    rows += data if isinstance(data, list) else data.get("results", [])
    while isinstance(data, dict) and data.get("next"):  # a paginated response
        data = fetch_json(data["next"])
        rows += data.get("results", [])
    return weblate_complete(rows), {_tag(r["code"]): r.get("translated_percent") or 0 for r in rows}
AFROLID = "https://raw.githubusercontent.com/UBC-NLP/afrolid/61c3e07bb92dfee8ceaad6fdeffd0e22db5c924d/supported-languages"
AFROLID_PAGE = "https://github.com/UBC-NLP/afrolid"
COSYVOICE_API = "https://huggingface.co/api/models/FunAudioLLM/CosyVoice2-0.5B"
COSYVOICE_PAGE = "https://huggingface.co/FunAudioLLM/CosyVoice2-0.5B"
COHERE_ASR_API = "https://huggingface.co/api/models/CohereLabs/cohere-transcribe-2.0"
COHERE_ASR_PAGE = "https://huggingface.co/CohereLabs/cohere-transcribe-2.0"

# EasyOCR uses non-ISO codes in devanagari/cyrillic/other lists: mah=Magahi, ang=Angika (not Marshallese/Old English)
EASYOCR_ALIAS = {"mah": "mag", "ang": "anp", "ch_sim": "cmn", "ch_tra": "cmn",
                 "rs_cyrillic": "sr", "rs_latin": "sr", "tjk": "tg"}

SOURCES = {
    "ui_firefox": ("Firefox interface translations", FIREFOX),
    "ui_libreoffice": ("LibreOffice interface translations", LIBREOFFICE),
    "ui_wordpress": ("WordPress core interface translations", WORDPRESS),
    "ocr_open_tesseract": ("Tesseract OCR (tessdata_best)", TESSERACT),
    "ocr_open_easyocr": ("EasyOCR", EASYOCR),
    "ocr_open_surya": ("Surya OCR", SURYA_PAGE),
    "proof_hunspell": ("LibreOffice spelling dictionaries (Hunspell)", DICTIONARIES),
    "proof_languagetool": ("LanguageTool language modules", LANGUAGETOOL),
    "lid_glotlid": ("GlotLID v3", GLOTLID),
    "lid_cld3": ("CLD3", CLD3),
    "lid_afrolid": ("AfroLID", AFROLID_PAGE),
    "kb_open_keyman": ("Keyman keyboards", KEYMAN),
    "kb_open_xkb": ("Linux XKB keyboard layouts (xkeyboard-config)", XKB_BASE),
    "tts_open_espeak": ("eSpeak NG voices", ESPEAK),
    "tts_open_piper": ("Piper neural TTS voices", PIPER),
    "tts_open_seamless": ("SeamlessM4T v2 TTS", SEAMLESS_PAGE),
    "tts_open_cosyvoice": ("CosyVoice 2", COSYVOICE_PAGE),
    "asr_open_seamless": ("SeamlessM4T v2 ASR", SEAMLESS_PAGE),
    "asr_open_cohere": ("Cohere Transcribe 2", COHERE_ASR_PAGE),
    "mt_open_mint": ("Wikimedia MinT (open hosted translation)", MINT),
    "mt_open_tartunlp": ("TartuNLP Neurotõlge (open Uralic/Finno-Ugric MT)", TARTUNLP),
    "mt_open_opusmt": ("OPUS-MT (Helsinki-NLP)", "https://huggingface.co/Helsinki-NLP"),
    "mt_open_indictrans2": ("IndicTrans2 (AI4Bharat)", INDICTRANS2_PAGE),
    "mt_open_seamless": ("SeamlessM4T v2 MT", SEAMLESS_PAGE),
    "mt_open_apertium": ("Apertium", APERTIUM),
}


KEYBOARDS: dict[str, int] = {}  # Keyman packages per language, filled by lists()


def _opusmt() -> set[str]:
    url, tags = OPUSMT, set()
    for _ in range(5):
        body, headers = request(url, timeout=60)
        rows = json.loads(body)
        for m in rows:
            name = m["id"].split("/", 1)[-1]
            if not name.startswith("opus-mt-"):
                continue
            rest = name.removeprefix("opus-mt-").removeprefix("tc-big-").removeprefix("tc-base-")
            parts = rest.split("-")
            if len(parts) == 2:
                tags.update(parts)
        nxt = re.search(r'<([^>]+)>;\s*rel="next"', headers.get("Link", ""))
        if not nxt or len(rows) < 1000:
            break
        url = nxt.group(1)
    return present(tags)


# Each group's lists: {indicator: LTDI codes}

def speech_tags(tags) -> set[str]:
    """As present(), with a country's locale read as the variety spoken there (crosswalk.to_ltdi)."""
    return {c for t in tags if (c := to_ltdi(t, speech=True))}


def card_languages(api: str) -> list[str]:
    """The languages a Hugging Face model's card names."""
    return (fetch_json(api).get("cardData") or {}).get("language") or []


def keyboards() -> dict[str, set[str]]:
    KEYBOARDS.clear()
    for text in git_files(KEYMAN, "/release/**/*.kps", KEYMAN_COMMIT).values():
        # Braille packs (malar_braille tags a hundred languages -Brai) and scripts Unicode doesn't encode (-Zzzz)
        # don't give a language a keyboard for writing it
        tags = {t for t in re.findall(r'<Language ID="([^"]+)"', text) if not re.search(r"-(brai|zzzz|qa[a-b][a-x])\b", t, re.I)}
        for code in present(tags):
            KEYBOARDS[code] = KEYBOARDS.get(code, 0) + 1
    xkb = re.findall(r"<iso639Id>([^<]+)</iso639Id>", fetch_text(XKB_BASE) + fetch_text(XKB_EXTRAS))
    return {"kb_open_keyman": set(KEYBOARDS), "kb_open_xkb": present(xkb)}


def libreoffice() -> set[str]:
    """The locales LibreOffice is built with that are at least UI_COMPLETE % translated, and English."""
    done, pct = _weblate_stats(LIBREOFFICE_STATS)
    built = [x.strip() for x in re.findall(r"^\s*([a-zA-Z]{2,3}(?:-[A-Za-z0-9]+)*)\s*\\?$", fetch_text(LIBREOFFICE), re.M)]
    weblate = {t: next((w for w in LIBREOFFICE_WEBLATE.get(_tag(t), [_tag(t)]) if w in pct), None) for t in built}
    print("  LibreOffice translated: " + ", ".join(f"{t} {pct[w]:.0f}%" if w else f"{t} (no statistics)" for t, w in weblate.items()),
          file=sys.stderr)
    return present([t for t, w in weblate.items() if w in done] + ["en"])


def interfaces() -> dict[str, set[str]]:
    wp = [x["language"].replace("_", "-") for x in fetch_json(WORDPRESS).get("translations", [])]
    wordpress = {"cmn" if t.lower().startswith("zh-") else c for t in wp if (c := to_ltdi(t) or to_ltdi(t.split("-")[0]))}
    return {"ui_firefox": present(fetch_text(FIREFOX).split()), "ui_libreoffice": libreoffice(), "ui_wordpress": wordpress | {"en"}}


def ocr() -> dict[str, set[str]]:
    tess = [n.removesuffix(".traineddata") for n in git_tree(TESSERACT, TESSERACT_COMMIT) if n.endswith(".traineddata")]
    easy = [tok for _, body in re.findall(r"(\w+_lang_list)\s*=\s*(\[[^\]]+\])", fetch_text(EASYOCR), re.S) for tok in re.findall(r"'([^']+)'", body)]
    return {"ocr_open_tesseract": present(n for n in tess if n not in ("osd", "equ")),  # orientation and equation models, not languages
            "ocr_open_easyocr": present(EASYOCR_ALIAS.get(tok, tok) for tok in easy),
            "ocr_open_surya": present(re.findall(r"^\|\s*`([a-z]{2,3}(?:-[A-Za-z]+)?)`\s*\|", fetch_text(SURYA), flags=re.M))}


def proofing() -> dict[str, set[str]]:
    dicts = [n for n in git_tree(DICTIONARIES, DICTIONARIES_COMMIT, dirs=True) if not n.startswith(".") and n != "util"]
    lt = [n for n in git_tree(LANGUAGETOOL, LANGUAGETOOL_COMMIT, "languagetool-language-modules", dirs=True) if n != "all"]
    return {"proof_hunspell": present(dicts), "proof_languagetool": present(lt)}


def detection() -> dict[str, set[str]]:
    return {"lid_glotlid": present(re.findall(r"^\|\s*\d+\s*\|\s*([a-z]{3}_[A-Z][a-z]{3})\s*\|", fetch_text(GLOTLID), flags=re.M)),
            "lid_cld3": present(re.findall(r"^\|?\s*([a-z]{2,3}(?:-Latn)?)\s*\|", fetch_text(CLD3), flags=re.M)),
            "lid_afrolid": present(line.split("\t")[0].strip() for line in fetch_text(AFROLID).splitlines()[1:] if line.strip())}


def synthesis() -> dict[str, set[str]]:
    espeak = re.findall(r"^\|[^|]*\|\s*`([a-z]{2,3}(?:-[A-Za-z0-9-]+)?)`\s*\|", fetch_text(ESPEAK), flags=re.M)
    piper = re.findall(r"`([a-z]{2,3}_[A-Z]{2})`", fetch_text(PIPER))
    return {"tts_open_espeak": present(espeak), "tts_open_piper": speech_tags(t.replace("_", "-") for t in piper),
            "tts_open_cosyvoice": present(card_languages(COSYVOICE_API))}


def seamless() -> dict[str, set[str]]:
    """Meta's SeamlessM4T, from the lists its demo's lang_list.py defines."""
    lists_ = {n.targets[0].id: [e.value for e in n.value.elts if isinstance(e, ast.Constant)]
              for n in ast.parse(fetch_text(SEAMLESS)).body if isinstance(n, ast.Assign) and isinstance(n.value, ast.List)}
    text = lists_["text_source_language_codes"]
    return {"tts_open_seamless": speech_tags(lists_["s2st_target_language_codes"]), "asr_open_seamless": speech_tags(text),
            "mt_open_seamless": present(text)}


def translation() -> dict[str, set[str]]:
    mint = fetch_json(MINT).get("MinT", {})
    tartu = {x for d in fetch_json(TARTUNLP).get("domains", []) for pair in d.get("languages", []) for x in pair.split("-")}
    it2 = fetch_text(INDICTRANS2).split("Here is the list of languages supported by the IndicTrans2 models:", 1)[1].split("</table>", 1)[0]
    apertium = {p[k].split("_")[0] for p in fetch_json(APERTIUM).get("responseData") or [] for k in ("sourceLanguage", "targetLanguage")}
    return {"mt_open_mint": present(set(mint) | {t for ts in mint.values() for t in ts}), "mt_open_tartunlp": present(tartu),
            "mt_open_opusmt": _opusmt(), "mt_open_indictrans2": present(re.findall(r"\(([a-z]{3})_[A-Z][a-z]{3}\)", it2)),
            "mt_open_apertium": present(apertium)}


def lists() -> dict[str, set[str]]:
    out = {"asr_open_cohere": present(card_languages(COHERE_ASR_API))}
    for group in (keyboards, interfaces, ocr, proofing, detection, synthesis, seamless, translation):
        out |= group()
    return out


def madlad_mt() -> list[Record]:
    from ._common import ltdi_codes
    have = set()
    for c in (c.strip() for c in MADLAD_MT_CODES.replace("\n", " ").split(",")):
        code = to_ltdi(c.replace("_", "-")) or to_ltdi(c.split("_")[0])
        if code:
            have.add(code)
    return [Record(c, "mt_open_madlad", int(c in have), "bool", "MADLAD-400 MT (languages its paper evaluates)", MADLAD_MT,
                   MADLAD_MT_DAY, "manual") for c in ltdi_codes()]


def collect() -> list[Record]:
    have = lists()
    notes = {"kb_open_keyman": {c: f"{n} keyboard packages" for c, n in KEYBOARDS.items()}}
    return [r for ind in SOURCES for r in presence(ind, have[ind], *SOURCES[ind], notes=notes.get(ind))] + madlad_mt()
