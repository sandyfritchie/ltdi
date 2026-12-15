"""Regional providers: language lists from each provider's official documentation.

These pages aren't reachable by the collectors' fetcher, so the lists are transcribed from them on
the retrieval date; check them against the pages each edition. Languages are given as the provider
gives them (codes where it lists codes, names where it lists names), and mapped to LTDI's codes by
the crosswalk. Constructed, historical and joke entries (Klingon, Elvish, Emoji, Old English) are
left out. Beta services count; "coming soon" ones don't.

Russia and Central Asia
  Yandex Translate     yandex.com/support/translate-app-android/supported-langs.html
  Yandex SpeechKit     aistudio.yandex.ru/docs/en/speechkit/stt/models (recognition),
                       aistudio.yandex.ru/en/docs/speechkit/tts/voices (synthesis)
East Asia
  Baidu Translate      ai.baidu.com/ai-doc/MT/4kqryjku9 (Baidu's own codes, mapped to ISO below)
  Alibaba Cloud MT     alibabacloud.com/help/en/machine-translation/developer-reference/machine-translation-language-code-list
                       (general Machine Translation, 214 entries) unioned with Qwen-MT regional Arabic/European varieties
                       (alibabacloud.com/help/en/model-studio/machine-translation); from method 2.3 a major service
  Naver Papago         api.ncloud-docs.com/docs/en/ai-naver-papagonmt-translation
Europe
  Tilde                help.tilde.ai/tilde-mt/language-support (TildeOpen proprietary LLM: 33 European languages;
                       the General NMT tier is left out since its list mirrors Azure Translator)
India
  Bhashini             bhashini.gov.in/ulca/model/explore-models: the Government of India's language platform; its
                       model registry (ULCA), read through the registry's public search (POST
                       meity-auth.ulcacontrib.org/ulca/apis/v0/model/search with each task), lists the published,
                       hosted models and each one's language. Test entries (submitter "tester") are left out.
  Sarvam AI            docs.sarvam.ai/api-reference-docs/getting-started/models (Saaras speech
                       recognition, Bulbul v3 speech synthesis, Sarvam-Translate)
  Reverie              docs.reverieinc.com/usage-guides/{localization,speech-to-text,text-to-speech}
Africa
  Lelapa AI Vulavula   docs.lelapa.ai/overview/language-support
  GhanaNLP Khaya       khaya-sdk.readthedocs.io/en/latest/languages/ (the Khaya-AI organisation's SDK)
  Sunbird AI           docs.sunbird.ai/languages (Uganda)
  Intron Sahara        docs.voice.intron.io/docs/stt/supported-languages and
                       docs.voice.intron.io/docs/tts/supported-languages-and-accents (Nigeria)
  Lesan AI             lesan.ai/services.html (Translation API for Ethiopian and Eritrean languages)
"""

from __future__ import annotations

from ..crosswalk import to_ltdi
from ..names import resolve
from ..records import Record
from ._common import ltdi_codes

RETRIEVED = "2026-11-12"
RETRIEVED_BY = {
    "bhashini": "2026-11-23", "intron": "2026-11-23",
    "alibaba": "2026-12-08", "tilde": "2026-12-08", "reverie": "2026-12-08", "lesan": "2026-12-08",
}  # lists read later than the rest


def _codes(s: str) -> list[str]:
    return [c.strip() for c in s.replace("\n", " ").split(",") if c.strip()]


YANDEX_TRANSLATE = "https://yandex.com/support/translate-app-android/supported-langs.html"
YANDEX_TRANSLATE_NAMES = """Azerbaijani, Albanian, Amharic, English, Arabic, Armenian, Afrikaans, Basque, Bashkir,
Belarusian, Bengali, Burmese, Bulgarian, Bosnian, Welsh, Hungarian, Vietnamese, Haitian Creole, Galician, Hill Mari,
Greek, Georgian, Gujarati, Danish, Hebrew, Yiddish, Indonesian, Irish, Icelandic, Spanish, Italian, Kazakh, Kannada,
Catalan, Kyrgyz, Chinese, Korean, Xhosa, Khmer, Lao, Latin, Latvian, Lithuanian, Luxembourgish, Macedonian, Malagasy,
Malay, Malayalam, Maltese, Maori, Marathi, Meadow Mari, Mongolian, German, Nepali, Dutch, Norwegian, Ossetian, Punjabi,
Papiamento, Persian, Polish, Portuguese, Romanian, Russian, Cebuano, Serbian, Sinhala, Slovak, Slovenian, Swahili,
Sundanese, Tagalog, Tajik, Thai, Tamil, Tatar, Telugu, Turkish, Udmurt, Uzbek, Ukrainian, Urdu, Finnish, French, Hindi,
Croatian, Czech, Chuvash, Swedish, Scottish Gaelic, Esperanto, Estonian, Javanese, Yakut, Japanese"""
# The page's "Mari" is Meadow Mari, "Farsi" Persian, "Sinhalese" Sinhala, "Scottish (Gaelic)" Scottish Gaelic;
# "Elvish (Sindarin)" and "Emoji" are left out

YANDEX_STT = "https://aistudio.yandex.ru/docs/en/speechkit/stt/models"
YANDEX_STT_CODES = "de-DE, en-US, es-ES, fi-FI, fr-FR, he-IL, it-IT, kk-KZ, nl-NL, pl-PL, pt-PT, pt-BR, ru-RU, sv-SE, tr-TR, uz-UZ"
YANDEX_TTS = "https://aistudio.yandex.ru/en/docs/speechkit/tts/voices"
YANDEX_TTS_CODES = "de-DE, en-US, he-IL, kk-KZ, ru-RU, uz-UZ"

BAIDU = "https://ai.baidu.com/ai-doc/MT/4kqryjku9"
# Baidu's own code -> ISO 639 code, for every entry on the page except constructed and historical
# languages (Klingon kli, Lojban loj, Interlingua ina, Ido ido, Ancient Greek gra, Old English eno,
# Middle French frm, Classical Chinese wyw), regional spellings of a language already listed
# (Brazilian Portuguese pot, Canadian French frn, Traditional Chinese cht, Serbian in Cyrillic src),
# and the groupings Berber (ber) and Serbo-Croatian (sec)
BAIDU_CODES = {
    "ara": "ar", "gle": "ga", "oci": "oc", "alb": "sq", "arq": "arq", "aka": "ak", "arg": "an", "amh": "am",
    "asm": "as", "aym": "ay", "aze": "az", "ast": "ast", "oss": "os", "est": "et", "oji": "oj", "ori": "or",
    "orm": "om", "pl": "pl", "per": "fa", "bre": "br", "bak": "ba", "baq": "eu", "bel": "be", "pam": "pam",
    "bul": "bg", "sme": "se", "ped": "nso", "bem": "bem", "bli": "byn", "bis": "bi", "bal": "bal", "ice": "is",
    "bos": "bs", "bho": "bho", "chv": "cv", "tso": "ts", "dan": "da", "de": "de", "tat": "tt", "sha": "shn",
    "tet": "tet", "div": "dv", "log": "nds", "ru": "ru", "fra": "fr", "fil": "fil", "fin": "fi", "san": "sa",
    "fri": "fur", "ful": "ff", "fao": "fo", "gla": "gd", "kon": "kg", "ups": "hsb", "hkm": "km", "kal": "kl",
    "geo": "ka", "guj": "gu", "grn": "gn", "kor": "ko", "nl": "nl", "hup": "hup", "hak": "cnh", "ht": "ht",
    "mot": "cnr", "hau": "ha", "kir": "ky", "glg": "gl", "cat": "ca", "cs": "cs", "kab": "kab", "kan": "kn",
    "kau": "kr", "kah": "csb", "cor": "kw", "xho": "xh", "cos": "co", "cre": "cr", "cri": "crh", "hrv": "hr",
    "que": "qu", "kas": "ks", "kok": "kok", "kur": "ku", "lat": "la", "lao": "lo", "rom": "ro", "lag": "ltg",
    "lav": "lv", "lim": "li", "lin": "ln", "lug": "lg", "ltz": "lb", "ruy": "rue", "kin": "rw", "lit": "lt",
    "roh": "rm", "ro": "rom", "may": "ms", "bur": "my", "mar": "mr", "mg": "mg", "mal": "ml", "mac": "mk",
    "mah": "mh", "mai": "mai", "glv": "gv", "mau": "mfe", "mao": "mi", "ben": "bn", "mlt": "mt", "hmn": "hmn",
    "nor": "no", "nea": "nap", "nbl": "nr", "afr": "af", "sot": "st", "nep": "ne", "pt": "pt", "pan": "pa",
    "pap": "pap", "pus": "ps", "nya": "ny", "twi": "tw", "chr": "chr", "jp": "ja", "swe": "sv", "srd": "sc",
    "sm": "sm", "srp": "sr", "sol": "son", "sin": "si", "epo": "eo", "nob": "nb", "sk": "sk", "slo": "sl",
    "swa": "sw", "som": "so", "sco": "sco", "th": "th", "tr": "tr", "tgk": "tg", "tam": "ta", "tgl": "tl",
    "tir": "ti", "tel": "te", "tua": "aeb", "tuk": "tk", "ukr": "uk", "wln": "wa", "wel": "cy", "ven": "ve",
    "wol": "wo", "urd": "ur", "spa": "es", "heb": "he", "el": "el", "hu": "hu", "fry": "fy", "sil": "szl",
    "hil": "hil", "los": "dsb", "haw": "haw", "nno": "nn", "nqo": "nqo", "snd": "sd", "sna": "sn", "ceb": "ceb",
    "syr": "syr", "sun": "su", "en": "en", "hi": "hi", "id": "id", "it": "it", "vie": "vi", "yid": "yi",
    "ach": "ace", "ing": "inh", "ibo": "ig", "yor": "yo", "arm": "hy", "iku": "iu", "zh": "zh", "yue": "yue",
    "zaz": "zza", "zul": "zu", "jav": "jv",
}

ALIBABA = "https://www.alibabacloud.com/help/en/machine-translation/developer-reference/machine-translation-language-code-list"
# General Machine Translation table (214 rows, updated 2026-06-02; leaving out constructed languages tlh/jbo/vo/ie/lfn/io/ia,
# family/macro groupings ber/hbs, and duplicate script zh-tw) unioned with Qwen-MT regional varieties (arz/acm/ary/ars/apc/ajp/acq/aeb/vec/nb/nn)
ALIBABA_CODES = """ab, sq, ak, ar, an, am, as, az, ast, nch, ee, ay, ga, et, oj, oc, or, om, os, tpi, ba, eu, be, bm, pag,
bg, se, bem, byn, bi, bal, is, pl, bs, fa, bho, br, ch, cbk, cv, ts, tt, da, shn, tet, de, nds, sco, dv, kdx, dtp, ru,
fo, fr, sa, fil, fj, fi, fur, fvr, kg, km, ngu, kl, ka, gos, gu, gn, kk, ht, ko, ha, nl, cnr, hup, gil, rn, quc, ky, gl,
ca, cs, kab, kn, kr, csb, kha, kw, xh, co, mus, crh, qu, ks, ku, la, ltg, lv, lo, lt, li, ln, lg, lb, rue, rw, ro, rm,
rom, mg, gv, mt, mr, ml, ms, chm, mk, mh, kek, mai, mfe, mi, mn, bn, my, hmn, umb, nv, af, ne, niu, no, pmn, pap, pa,
pt, ps, ny, tw, chr, ja, sv, sm, sg, si, hsb, eo, sl, sw, so, sk, tl, tg, ty, te, ta, th, to, toi, ti, tvl, tyv, tr, tk,
wa, war, cy, ve, wo, udm, ur, uz, es, fy, szl, he, hil, haw, el, sd, hu, sn, ceb, syr, su, hy, ace, iba, ig, ilo, iu,
it, yi, hi, id, inh, en, yo, vi, zza, jv, zh, yue, zu,
arz, acm, ary, ars, apc, ajp, acq, aeb, vec, nb, nn, hr, scn, sr, uk"""

PAPAGO = "https://api.ncloud-docs.com/docs/en/ai-naver-papagonmt-translation"
PAPAGO_CODES = "ko, en, ja, zh-CN, vi, th, id, fr, es, ru, de, it"

SARVAM = "https://docs.sarvam.ai/api-reference-docs/getting-started/models"
SARVAM_23 = """hi, bn, kn, ml, mr, or, pa, ta, te, en, gu, as, ur, ne, kok, ks, sd, sa, sat, mni, brx, mai, doi"""
SARVAM_TTS = "hi, bn, ta, te, gu, en, kn, ml, mr, pa, or"   # Bulbul v3 (the page's Odia code is od-IN)

LELAPA = "https://docs.lelapa.ai/overview/language-support"
LELAPA_ASR = "zul, eng, sot, afr, fra"                        # production ready and beta
LELAPA_MT = "zul, eng, sot, afr, swh, yor, hau, xho, nso, sna"  # production ready and beta; Shona from the translation codes table

KHAYA = "https://khaya-sdk.readthedocs.io/en/latest/languages/"
KHAYA_MT = "en, dag, ee, fat, gaa, gur, ki, mer, kus, luo, tw, yo"
KHAYA_ASR = """eng, fra, atw, bwu, dga, dag, ada, ewe, fat, gaa, gjn, gur, hau, ibo, xsm, kik, kin, xon, kri, kus, luo,
maw, men, mer, pcm, nzi, sna, swa, tem, twi, wlx, wol, yor"""
KHAYA_TTS = """atw, twi, dga, dag, ada, eng, ewe, fat, fra, gaa, gjn, gur, hau, ibo, xsm, kik, lxn, xon, kri, kus, luo,
maw, men, mer, nzi, pcm, sna, swa, tem, wlx, wol, yor"""

SUNBIRD = "https://docs.sunbird.ai/languages"
SUNBIRD_TTS = """ach, afr, teo, eng, ewe, ful, hau, ibo, kik, kin, lin, lug, luo, nyn, swa, xho, yor"""  # with voices
SUNBIRD_ASR = """ach, afr, aka, amh, teo, bam, bem, nya, dga, dag, eng, ewe, fra, ful, hau, ibo, kpo, kab, kln, kau,
kik, kin, rwm, led, lin, lgg, lug, luy, myx, luo, xog, mlg, nbl, pcm, orm, cgg, koo, nyn, ruc, ttj, sot, tsn, sna, som,
swa, lth, wol, xho, yor, zul"""
SUNBIRD_MT = """ach, afr, aka, alz, amh, luc, teo, bam, bfa, bem, nya, dga, dag, din, eng, ewe, ful, hau, ibo, ikx, adh,
kab, keo, kln, kau, kdj, kik, kin, run, kdi, kpz, rwm, laj, led, lin, tlj, lgg, rub, gwr, lug, luy, myx, nuj, luo, xog,
mhi, mlg, nbl, pcm, orm, pko, cgg, koo, nyn, nyo, ruc, ttj, lsm, sot, tsn, sna, som, swa, wol, xho, yor, zul"""
# Sunbird's docs write Pokot as "pok" (ISO 639-3 pok is Pokangá, Brazil); Pokot is pko

BHASHINI = "https://bhashini.gov.in/ulca/model/explore-models"
BHASHINI_ASR = """as, bho, bn, brx, doi, en, gom, gu, hi, hne, kn, kok, ks, mai, ml, mni, mr, ne, or, pa, sa, sat, sd, ta,
te, ur"""
BHASHINI_TTS = """as, bhb, bho, bn, brx, doi, en, gom, gu, hi, kn, ks, mag, mai, ml, mni, mr, ne, or, pa, raj, sa, sat, saz,
sd, ta, te, ur"""
BHASHINI_MT = """as, awa, bho, bn, bra, brx, doi, en, gom, gon, gu, hi, hoc, kha, kn, ks, lus, mag, mai, ml, mni, mr, ne, or,
pa, sa, sat, sd, si, ta, tcy, te, ur, xnr"""   # every one paired with the other 33

INTRON_STT = "https://docs.voice.intron.io/docs/stt/supported-languages"
INTRON_TTS = "https://docs.voice.intron.io/docs/tts/supported-languages-and-accents"
# The page's own codes; its European languages are listed too. ff (Fulani) is listed beside seven Fulfulde varieties.
INTRON_ASR = """af, ak, am, ar, bem, bg, cs, da, de, el, en, es, et, fi, fr, ff, fuc, fuf, fub, fuv, fuq, fue, ffm, gaa, ha,
hr, hu, ig, it, lt, lv, lg, mt, nl, nso, nyn, om, pcm, pl, pt, ro, ru, rw, sk, sl, sn, st, sv, sw, tn, tw, uk, wo, xh,
yo, zu, luo, kr, ki, nup, ti"""
INTRON_TTS_CODES = "af, am, en, ha, ig, rw, lg, om, pcm, sn, sw, wo, yo"

TILDE = "https://help.tilde.ai/tilde-mt/language-support"
# TildeOpen proprietary model (33 European languages; Tilde's code "me" is Montenegrin cnr)
TILDE_MT = "bg, cs, de, en, et, fi, fr, hu, is, it, lt, lv, nl, pl, pt, ro, ru, sk, sl, es, sr, sv, tr, uk, sq, bs, hr, da, ga, mk, mt, cnr, no"

REVERIE_MT_URL = "https://docs.reverieinc.com/usage-guides/localization/supported-languages"
REVERIE_STT_URL = "https://docs.reverieinc.com/usage-guides/speech-to-text/supported-languages"
REVERIE_TTS_URL = "https://docs.reverieinc.com/usage-guides/text-to-speech/supported-speakers"
REVERIE_MT = "hi, en, as, bn, gu, kn, kok, ml, mr, mai, or, pa, ta, te, ne, ur"
REVERIE_ASR = "en, hi, bn, gu, kn, ml, mr, pa, ta, te, as, or"  # code-switched *_en entries left out
REVERIE_TTS = "hi, bn, kn, ml, ta, te, gu, or, as, mr, pa, en"

LESAN = "https://lesan.ai/services.html"
LESAN_MT = "am, ti, en"  # Translation API ("amharic and tigrinya", paired with English)

# (indicator, source, url, labels, labels are names rather than codes)
LISTS = [
    ("mt_yandex", "Yandex Translate", YANDEX_TRANSLATE, _codes(YANDEX_TRANSLATE_NAMES), True),
    ("asr_yandex", "Yandex SpeechKit", YANDEX_STT, _codes(YANDEX_STT_CODES), False),
    ("tts_yandex", "Yandex SpeechKit", YANDEX_TTS, _codes(YANDEX_TTS_CODES), False),
    ("mt_baidu", "Baidu Translate", BAIDU, list(BAIDU_CODES.values()), False),
    ("mt_alibaba", "Alibaba Cloud Machine Translation and Qwen-MT", ALIBABA, _codes(ALIBABA_CODES), False),
    ("mt_papago", "Naver Papago", PAPAGO, _codes(PAPAGO_CODES), False),
    ("mt_tilde", "Tilde (TildeOpen)", TILDE, _codes(TILDE_MT), False),
    ("asr_sarvam", "Sarvam AI Saaras", SARVAM, _codes(SARVAM_23), False),
    ("tts_sarvam", "Sarvam AI Bulbul", SARVAM, _codes(SARVAM_TTS), False),
    ("mt_sarvam", "Sarvam-Translate", SARVAM, _codes(SARVAM_23), False),
    ("mt_reverie", "Reverie Localization API", REVERIE_MT_URL, _codes(REVERIE_MT), False),
    ("asr_reverie", "Reverie Speech-to-Text", REVERIE_STT_URL, _codes(REVERIE_ASR), False),
    ("tts_reverie", "Reverie Text-to-Speech", REVERIE_TTS_URL, _codes(REVERIE_TTS), False),
    ("asr_lelapa", "Lelapa AI Vulavula", LELAPA, _codes(LELAPA_ASR), False),
    ("mt_lelapa", "Lelapa AI Vulavula", LELAPA, _codes(LELAPA_MT), False),
    ("mt_khaya", "GhanaNLP Khaya", KHAYA, _codes(KHAYA_MT), False),
    ("asr_khaya", "GhanaNLP Khaya", KHAYA, _codes(KHAYA_ASR), False),
    ("tts_khaya", "GhanaNLP Khaya", KHAYA, _codes(KHAYA_TTS), False),
    ("mt_sunbird", "Sunbird AI Sunflower", SUNBIRD, _codes(SUNBIRD_MT), False),
    ("asr_sunbird", "Sunbird AI", SUNBIRD, _codes(SUNBIRD_ASR), False),
    ("tts_sunbird", "Sunbird AI", SUNBIRD, _codes(SUNBIRD_TTS), False),
    ("asr_bhashini", "Bhashini (ULCA model registry)", BHASHINI, _codes(BHASHINI_ASR), False),
    ("tts_bhashini", "Bhashini (ULCA model registry)", BHASHINI, _codes(BHASHINI_TTS), False),
    ("mt_bhashini", "Bhashini (ULCA model registry)", BHASHINI, _codes(BHASHINI_MT), False),
    ("asr_intron", "Intron Sahara", INTRON_STT, _codes(INTRON_ASR), False),
    ("tts_intron", "Intron Sahara", INTRON_TTS, _codes(INTRON_TTS_CODES), False),
    ("mt_lesan", "Lesan AI Translation API", LESAN, _codes(LESAN_MT), False),
]
SPEECH = ("asr_", "tts_")  # speech locales name the variety spoken there (crosswalk.to_ltdi)
# Provider codes that mean something else in ISO 639-3: Khaya's atw is Akuapem Twi (ISO atw is Atsugewi,
# California) and Khaya's lxn is Konkomba (Likoonli, ISO xon)
PROVIDER_CODES = {"atw": "tw", "lxn": "xon"}


def resolved(labels: list[str], names: bool, speech: bool) -> tuple[set[str], list[str]]:
    have, missing = set(), []
    for label in labels:
        c = resolve(label) if names else to_ltdi(PROVIDER_CODES.get(label, label), speech)
        if c:
            have.add(c)
        else:
            missing.append(label)
    return have, missing


def collect() -> list[Record]:
    from .vendors import with_standard
    codes = ltdi_codes()
    out = []
    for ind, source, url, labels, names in LISTS:
        have, missing = resolved(labels, names, ind.startswith(SPEECH))
        have = with_standard(ind, have)
        if missing:
            print(f"  {ind}: not matched {missing}")
        day = next((d for k, d in RETRIEVED_BY.items() if ind.endswith("_" + k)), RETRIEVED)
        out += [Record(c, ind, int(c in have), "bool", source, url, day, "manual") for c in codes]
    return out
