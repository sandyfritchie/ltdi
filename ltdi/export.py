"""The LTDI database: every data point the Index records, as plain tables for analysis and for sourcing
data, without the Index's own scores. Written when the site is published (pages.yml runs
python -m ltdi.export), from the committed data and config, to

    site/data/ltdi-database-<edition>.zip      the tables as CSV, with README.md and datapackage.json
    site/data/ltdi-database-<edition>.sqlite   the same tables in one SQLite file

Tables (README.md, written below, describes every column):
    languages           one row per language or variety
    varieties           each language's dialects and regional varieties (GRN's Registry of Language
                        Varieties and Glottolog, as one list)
    technologies        the technologies tracked
    services            each product, open model or benchmark checked
    service_languages   which service offers or measures which language, with its source
    datasets            each dataset: what it holds, its licence, whether it's open and counted
    dataset_languages   how much of each dataset each language has, how that was obtained, and where
                        to get it (repository, subset, URL)
    language_facts      every other recorded value (Wikipedia, Hugging Face, fonts, service features, ...)
    not_collected       values the Index didn't collect for a language (so their absence means nothing)
    indicators          what each value in language_facts and the other tables means

A language missing from service_languages or dataset_languages has nothing recorded there: the
service's list was checked and doesn't include it, or the dataset has none of it, unless not_collected
says the value wasn't collected for that language.
"""

from __future__ import annotations

import csv
import io
import json
import re
import sqlite3
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlparse

from . import regions as M49, read_csv
from . import CONFIG, DATA, ROOT

LICENCE = "CC BY-SA 4.0"  # as the site's data: its scripts come from QQ (CC BY-SA 4.0)
SITE = "https://langtechindex.org"

# name, columns: (name, type, description)
TABLES: dict[str, list[tuple[str, str, str]]] = {
    "languages": [
        ("code", "string", "LTDI code: ISO 639-1 where available, else ISO 639-3 or a variety code"),
        ("name", "string", "English name"), ("autonym", "string", "Name in the language itself, where known"),
        ("iso_639_3", "string", "ISO 639-3 code"), ("glottocode", "string", "Glottolog code"),
        ("scope", "string", "LinguaMeta scope (LANGUAGE, MACROLANGUAGE, etc.)"),
        ("speakers", "integer", "Total speakers, L1 + L2 where available (LinguaMeta, fallback Wikipedia)"),
        ("region", "string", "UN M49 region of its main country (Africa, Americas, Asia, Europe, Oceania)"),
        ("sub_region", "string", "UN M49 sub-region of its main country (or intermediate region, in Africa and Latin America), by its everyday name: West Africa, South Asia"), ("countries", "string", "Countries where spoken (ISO 3166 codes, semicolon-separated)"),
        ("scripts", "string", "Scripts used (ISO 15924 codes, semicolon-separated)"),
        ("endangerment", "string", "Endangerment level (LinguaMeta, fallback Glottolog)"),
        ("written_standard", "string", "Code of the written standard, for spoken varieties"),
        ("members", "string", "Member language codes for a macrolanguage (semicolon-separated)"),
        ("other_names", "string", "Alternate names (semicolon-separated)"), ("extinct", "boolean", "No living speakers recorded"),
        ("engineering", "string", "Writing traits that raise engineering effort, from every script it is written in (semicolon-separated): rtl, shaping, nospace, ime, scripts, lookalike"),
        ("lookalike_letters", "string", "Cross-script look-alike pairs as used>intended (semicolon-separated)"),
        ("script_behaviours", "string", "Rendering requirements of the main script from SIL WSTR (semicolon-separated): diacritics, contextual forms, complex positioning, reordering, split graphs, required or optional ligatures"),
        ("word_spaces", "string", "How the main script separates words (SIL): between words, between phrases, discretionary or none"),
        ("better_supported_relatives", "string", "Up to three higher-scoring relatives in the same main script from the same or parent Glottolog group (≤100 languages), best first (semicolon-separated)"),
        ("varieties", "integer", "Distinct dialects and regional varieties in the varieties table"),
    ],
    "varieties": [
        ("language", "string", "languages.code"), ("name", "string", "Variety name"),
        ("iso_639_3", "string", "ISO 639-3 code assigned by the source"),
        ("country", "string", "Primary country (ISO 3166 code, GRN)"),
        ("location", "string", "Primary location (GRN)"),
        ("other_names", "string", "Alternate names and spellings (semicolon-separated, GRN)"),
        ("rolv_code", "string", "GRN Registry of Language Varieties code"),
        ("language_tag", "string", "BCP 47 tag (GRN)"),
        ("glottocode", "string", "Glottolog code"),
        ("sources", "string", "Source (rolv, glottolog or both, semicolon-separated)"),
    ],
    "technologies": [
        ("id", "string", "Technology ID"), ("name", "string", "Display name"),
        ("group", "string", "foundations or capabilities"),
    ],
    "services": [
        ("id", "string", "Service ID"), ("name", "string", "Product, model or benchmark name"),
        ("technology", "string", "technologies.id"), ("provider", "string", "Company or project"),
        ("role", "string", "consumer (worldwide product), regional, open (open model/tool) or measured (benchmark)"),
        ("kind", "string", "Product or list type"),
        ("listed_only", "boolean", "True for app interface lists where absence doesn't imply lack of support"),
        ("source_url", "string", "Primary URL of the service's language list"),
        ("quality_measure", "string", "Linked quality indicator ID (indicators.id), if any"),
        ("quality_test_set", "string", "Evaluation test set for the quality measure"),
        ("note", "string", "Notes on how the listing is read"),
    ],
    "service_languages": [
        ("service", "string", "services.id"), ("language", "string", "languages.code"),
        ("listing", "string", "listed (named in the service's list or locale) or result (benchmark score)"),
        ("result", "number", "Benchmark or quality score, if applicable"), ("result_unit", "string", "Unit of result"),
        ("quality_year", "integer", "Year measured"),
        ("quality_by", "string", "independent or own (provider-reported)"),
        ("source_url", "string", "Source URL(s), space-separated"), ("retrieved", "date", "Download date"), ("note", "string", "Notes"),
    ],
    "quality_results": [
        ("language", "string", "languages.code"), ("technology", "string", "technologies.id"),
        ("service", "string", "services.id, or the language model's name for a published result"),
        ("provider", "string", "Company, or open for an open model or tool"), ("model", "string", "Model or version tested"),
        ("evaluated_by", "string", "LTDI, or who published the result"),
        ("test_set", "string", "flores (FLORES+), bouquet (BOUQuET), ntrex (NTREX-128), salt31 (SALT-31), fleurs (FLEURS) or global_piqa (Global PIQA)"),
        ("measure", "string", "chrf_into_english, wer, cer, f1 or accuracy"), ("value", "number", "Score (chrF++, %, F1 or % correct)"),
        ("margin_95", "number", "Margin of error at 95% confidence, where measured"),
        ("measure_2", "string", "Second measure: chrf_into_language, wer_no_marks or cer_no_marks (tone and vowel marks ignored) or recall"),
        ("value_2", "number", "Second score"), ("margin_95_2", "number", "Its margin of error at 95% confidence"),
        ("items", "integer", "Test items scored"), ("item_unit", "string", "What an item is: sentences or clips"),
        ("quality", "string", "Good, Fair or Low (bands in About), or empty for a measure without bands"),
        ("run_date", "date", "When the evaluation was run, or the year a published result appeared"),
        ("source_url", "string", "Results file"),
    ],
    "datasets": [
        ("id", "string", "Dataset ID"), ("name", "string", "Name"), ("organisation", "string", "Creator or steward"),
        ("category", "string", "speech, web text, parallel text, treebank, lexicon, encyclopedia or benchmark"),
        ("speech_type", "string", "Speech category: read, spontaneous or broadcast"), ("description", "string", "Contents"),
        ("licence", "string", "Licence"), ("commercial_use", "string", "yes, no or varies"),
        ("access", "string", "open (free download, possibly gated) or licence (paid or restricted agreement)"),
        ("counted", "boolean", "Counted in LTDI open-data scores (licensed datasets are excluded)"),
        ("url", "string", "Dataset homepage"),
    ],
    "dataset_languages": [
        ("dataset", "string", "datasets.id"), ("language", "string", "languages.code"),
        ("amount", "number", "Quantity for this language"), ("unit", "string", "Unit (hours, words, sentence pairs, etc.)"),
        ("how_counted", "string", "measured (all files), sampled (scaled sample), published (stated by makers), listing (catalogue text) or counted (source files)"),
        ("repository", "string", "Host: huggingface:<owner>/<name>, commonvoice, openslr, mozilladatacollective or website"),
        ("subset", "string", "Language identifier on the host (config, folder, locale or URL; space-separated)"),
        ("access_url", "string", "Direct access page"), ("source_url", "string", "Source URL(s) for the count, space-separated"),
        ("retrieved", "date", "Download date"), ("note", "string", "Notes"),
    ],
    "language_facts": [
        ("language", "string", "languages.code"), ("indicator", "string", "indicators.id"),
        ("value", "number", "Recorded value (empty if uncollected)"), ("unit", "string", "Unit"),
        ("source", "string", "Source name"), ("source_url", "string", "Source URL(s), space-separated"), ("retrieved", "date", "Download date"),
        ("note", "string", "Notes"),
    ],
    "not_collected": [
        ("language", "string", "languages.code"), ("indicator", "string", "indicators.id"), ("note", "string", "Reason"),
    ],
    "indicators": [
        ("id", "string", "Indicator ID"), ("label", "string", "Description"), ("unit", "string", "Unit"),
        ("table", "string", "Table holding this indicator's values"),
    ],
}

PROVIDERS = {"google": "Google", "microsoft": "Microsoft", "amazon": "Amazon", "openai": "OpenAI", "anthropic": "Anthropic",
             "apple": "Apple", "meta": "Meta", "deepl": "DeepL", "mistral": "Mistral AI", "alibaba": "Alibaba",
             "elevenlabs": "ElevenLabs", "deepgram": "Deepgram", "assemblyai": "AssemblyAI", "speechmatics": "Speechmatics",
             "abbyy": "ABBYY", "cohere": "Cohere", "grammarly": "Grammarly", "xai": "xAI", "samsung": "Samsung", "open": "Open source", "yandex": "Yandex",
             "baidu": "Baidu", "naver": "Naver", "sarvam": "Sarvam AI", "lelapa": "Lelapa AI", "ghananlp": "GhanaNLP",
             "sunbird": "Sunbird AI", "bhashini": "Bhashini", "intron": "Intron",
             "tilde": "Tilde", "reverie": "Reverie", "lesan": "Lesan AI", "mcgill": "McGill NLP",
             "aisingapore": "AI Singapore", "sea": "Sea AI Lab"}

LABELS = {  # indicators the site labels in its own text
    "open_speech_hours": "Open transcribed speech across all datasets, deduplicated (hours)",
    "web_text_words": "Web text: largest of FineWeb-2, MADLAD-400 and HPLT 3.0 (words)",
    "asr_azure_features": "Azure AI Speech: features offered",
    "kb_apple_features": "iOS keyboard: features offered", "mt_azure_features": "Azure Translator: features offered",
    "mt_deepl_features": "DeepL: features offered", "ocr_azure_handwriting": "Azure OCR handwriting support",
    "ocr_google_level": "Google Cloud Vision OCR: support level", "tts_google_voice_types": "Google Cloud TTS: voice types",
    "ui_office_level": "Microsoft 365 display language: level", "ui_windows_level": "Windows display language: level",
    "font_noto": "Noto font renders the language's main script", "script_encoded": "Main script encoded in Unicode",
    "cldr_coverage": "Unicode CLDR locale coverage level", "hf_datasets": "Hugging Face Hub datasets (weighted)",
    "hf_models": "Hugging Face Hub models", "wiktionary_entries": "Entries in the Wiktionary edition written in the language",
    "token_ratio": "Token cost: tokens per text as a multiple of English (median of open tokenizers)", "hf_model_downloads": "Hugging Face model downloads (30 days)",
    "web_text_bible_share": "Share of FineWeb-2 documents from Bible sites", "wikipedia_pageviews": "Wikipedia page views (12 months)",
    "massive_utterances": "MASSIVE virtual assistant requests (text)",
    "untranscribed_hours": "MMS ulab v2 recordings without transcripts (hours of speech)",
    "wordlist_corpuscrawler": "Corpus Crawler word-frequency list (tokens)",
    "reach_voice_share": "Estimated share of speakers online (World Bank, country-weighted)",
    "speaker_growth_5y": "Projected 5-year population growth where spoken (World Bank)",
    "mobile_android_share": "Android share of mobile page views where spoken (StatCounter, country-weighted)",
    "mobile_ios_share": "iOS share of mobile page views where spoken (StatCounter, country-weighted)",
}
SKIP = {"belebele", "flores_plus", "eval_benchmarks", "reach_voice_share_5y"}  # repeats, or the Index's own projections

META = {  # datasets with no row in config/resources.csv: organisation, licence, commercial use, url
    "parallel_sentences": ("OPUS (University of Helsinki)", "varies by corpus", "varies", "https://opus.nlpl.eu/"),
    "ud_treebank_words": ("Universal Dependencies contributors", "varies by treebank", "varies", "https://universaldependencies.org/"),
    "lexicon_panlex": ("PanLex", "CC0 1.0", "yes", "https://panlex.org/"),
    "bench_belebele": ("Meta AI", "", "", "https://github.com/facebookresearch/belebele"),
    "bench_flores_plus": ("Open Language Data Initiative", "", "", "https://huggingface.co/datasets/openlanguagedata/flores_plus"),
    "bench_fleurs": ("Google Research", "CC BY 4.0", "yes", "https://huggingface.co/datasets/google/fleurs"),
}

TEXT = {  # datasets counted outside the speech and benchmark lists: indicator -> (id, category, unit)
    "parallel_sentences": ("opus", "parallel text"), "ud_treebank_words": ("universal_dependencies", "treebank"),
    "lexicon_panlex": ("panlex", "lexicon"), "wikipedia_articles": ("wikipedia", "encyclopedia"),
}


def _url(url: str, code: str) -> str:
    return (url or "").replace("{lang}", code)  # several pages, where a value draws on more than one, separated by spaces


def _csv_rows(path: Path) -> list[dict]:
    if not path.exists():
        return []
    return read_csv(path, comments=True)


KIN_MAX = 100  # the largest Glottolog group looked in for relatives, as the site's language pages did


def relatives(languages: list[dict]) -> dict[str, list[str]]:
    """{code: up to three better-scored relatives}: from the closest group that has any (its own or the one
    above it, of up to KIN_MAX languages), writing the same main script."""
    from .families import paths
    gp, _ = paths(languages)
    score = {l["code"]: l["ltdi"] for l in languages}
    extinct = {l["code"] for l in languages if l.get("extinct")}  # never suggested: no speakers to learn from
    members: dict[str, list[str]] = {}
    for code, p in gp.items():
        for g in p:
            members.setdefault(g, []).append(code)
    # only close relatives (in its own group or the one above it) that write the same main script: a model,
    # keyboard or word list for one can start the other
    script = {l["code"]: (l.get("scripts") or [None])[0] for l in languages}
    out = {}
    for l in languages:
        if l.get("extinct") or l["code"] not in gp:
            continue
        for g in list(reversed(gp[l["code"]]))[:2]:
            group = members[g]
            if len(group) > KIN_MAX:
                break
            better = sorted((c for c in group if c != l["code"] and c not in extinct and score[c] > l["ltdi"]
                             and script[c] and script[c] == script[l["code"]]), key=lambda c: -score[c])[:3]
            if better:
                out[l["code"]] = better
                break
    return out


def build(scores: dict) -> dict[str, list[dict]]:
    from .build_site import SPEECH_KIND  # the speech datasets' kinds, as the Plan tab uses them

    from .engineering import all_flags
    langs = {l["code"]: l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}
    eng = all_flags(scores["languages"])
    rel = relatives(scores["languages"])
    beh = {r["script"]: r for r in _csv_rows(CONFIG / "script_behaviours.csv")}  # SIL's, by script
    facts: dict[str, dict] = scores["facts"]
    res = scores["resources"]
    orgs = {r["id"]: r for r in _csv_rows(CONFIG / "organisations.csv")}
    access = {(r["indicator"], r["language"]): r for r in _csv_rows(DATA / "dataset_access.csv")}
    techs = scores["config"]["dimensions"]["tech"]["technologies"]
    out: dict[str, list[dict]] = {t: [] for t in TABLES}
    from .varieties import read as read_varieties
    scored = {l["code"] for l in scores["languages"]}
    varieties = {c: v for c, v in read_varieties().items() if c in scored}
    used: set[str] = set()  # indicators exported in a table of their own

    for l in scores["languages"]:
        m = langs.get(l["code"], {})
        out["languages"].append({
            "code": l["code"], "name": l["name"], "autonym": l.get("autonym") or "", "iso_639_3": l.get("iso_639_3") or "",
            "glottocode": l.get("glottocode") or "", "scope": l.get("scope") or "", "speakers": l.get("speakers") or "",
            "region": M49.top(l.get("region")) or "",
            "sub_region": next((M49.country_regions(c["code"])[0] for c in l.get("countries") or [] if M49.country_regions(c["code"])), ""),
            "countries": ";".join(c["code"].upper() for c in l.get("countries") or []),
            "scripts": ";".join(s.title() for s in l.get("scripts") or []), "endangerment": l.get("endangerment") or "",
            "written_standard": l.get("written_in") or "", "members": ";".join(l.get("members") or []),
            "other_names": ";".join(m.get("alt_names") or l.get("alt_names") or []), "extinct": bool(l.get("extinct")),
            "engineering": ";".join(eng.get(l["code"], {}).get("flags", [])),
            "lookalike_letters": ";".join(f"{a}>{b}" for a, b in eng.get(l["code"], {}).get("lookalikes", [])),
            "script_behaviours": beh.get(((l.get("scripts") or [""])[0]), {}).get("behaviour", ""),
            "word_spaces": beh.get(((l.get("scripts") or [""])[0]), {}).get("word_spaces", ""),
            "better_supported_relatives": ";".join(rel.get(l["code"], [])),
            "varieties": len({v["name"] for v in varieties.get(l["code"], [])})})
    for code in sorted(varieties):
        for v in varieties[code]:
            out["varieties"].append({k: v[k].replace("; ", ";") if k in ("sources", "other_names") else v[k] for k, _, _ in TABLES["varieties"]})

    listed_only = set()
    for t, spec in techs.items():
        out["technologies"].append({"id": t, "name": spec["label"], "group": spec.get("group", "capabilities")})
        listed_only |= set(spec.get("listed_only", []))
    svc_ids = set()
    quality = {}  # quality indicator -> service
    svc_notes = {r["id"]: r["note"] for r in _csv_rows(CONFIG / "services.csv")}
    for s in scores["services"]:
        sid = s["id"]
        svc_ids.add(sid)
        urls = Counter(_url(f[sid]["url"], code) for code, f in facts.items() if sid in f and f[sid]["value"])
        out["services"].append({"id": sid, "name": s["name"], "technology": s["technology"],
                                "provider": PROVIDERS.get(s.get("provider") or "", s.get("provider") or ""),
                                "role": s["role"], "kind": s.get("kind") or "", "listed_only": sid in listed_only,
                                "source_url": urls.most_common(1)[0][0] if urls else "", "quality_measure": s.get("quality") or "",
                                "quality_test_set": s.get("test_set") or "", "note": svc_notes.get(sid, "")})
        if s.get("quality"):
            quality[s["quality"]] = s
    used |= svc_ids | set(quality)
    for code, fs in facts.items():
        for s in scores["services"]:
            sid, f = s["id"], fs.get(s["id"])
            q = fs.get(s.get("quality") or "")
            if f and f["value"] and s["role"] != "measured":
                out["service_languages"].append({
                    "service": sid, "language": code, "listing": "listed",
                    # a measured 0 (a perfect word error rate) is a result too
                    "result": q["value"] if q and q["value"] is not None else "", "result_unit": q["unit"] if q and q["value"] is not None else "",
                    "quality_year": s.get("quality_year") or "" if q and q["value"] is not None else "",
                    "quality_by": s.get("quality_by") or "" if q and q["value"] is not None else "",
                    "source_url": _url(f["url"], code), "retrieved": f["retrieved"], "note": f["note"]})
            elif f and f["value"] is not None and s["role"] == "measured":
                out["service_languages"].append({
                    "service": sid, "language": code, "listing": "result", "result": f["value"],
                    "result_unit": f["unit"], "quality_year": s.get("quality_year") or "", "quality_by": s.get("quality_by") or "",
                    "source_url": _url(f["url"], code), "retrieved": f["retrieved"], "note": f["note"]})

    # Datasets: speech (resources.csv), the Data Collective's one by one, the licensed ones, text and benchmarks
    def dataset(id_, name, org, category, speech_type, description, licence, commercial, acc, counted, url):
        out["datasets"].append({"id": id_, "name": name, "organisation": org, "category": category, "speech_type": speech_type,
                                "description": description, "licence": licence, "commercial_use": commercial, "access": acc,
                                "counted": counted, "url": url})

    def row(ds, code, amount, unit, how, ind, f=None, note="", src="", acc=None, retrieved=""):
        if f and "nominal" in f["note"]:  # English's placeholder in FineWeb-2 and OPUS, not a count
            return
        a = acc or access.get((ind, code), {})
        out["dataset_languages"].append({
            "dataset": ds, "language": code, "amount": amount, "unit": unit, "how_counted": how,
            "repository": a.get("repository", ""), "subset": a.get("subset", ""), "access_url": a.get("url", ""),
            "source_url": src or (_url(f["url"], code) if f else ""), "retrieved": retrieved or (f["retrieved"] if f else ""),
            "note": note or (f["note"] if f else "")})

    speech_ids = [i for i in res if i.startswith(("speech_", "cv_")) and not i.startswith("speech_mdc")]
    for i in speech_ids:
        r, o = res[i], orgs.get(i, {})
        dataset(i, r["name"], o.get("organisation", ""), "speech", SPEECH_KIND.get(i, ""), r["what"], r["licence"],
                r["commercial"], "open", True, r["link"])
        for code, fs in facts.items():
            f = fs.get(i)
            if f and f["value"]:
                how = "published" if i.startswith("cv_") else f["method"] if f["method"] in ("measured", "sampled", "published", "listing") else "counted"
                row(i, code, f["value"], f["unit"], how, i, f)
    used |= set(speech_ids) | {i for i in res if i.startswith("speech_mdc")} | {"open_speech_hours"}
    mdc_ids = {}
    for r in _csv_rows(DATA / "mdc_datasets.csv"):
        did = "mdc_" + r["url"].rstrip("/").split("/")[-1]
        if did not in mdc_ids:
            mdc_ids[did] = r
            dataset(did, r["name"], r["steward"], "speech", SPEECH_KIND.get(r["indicator"], ""), "Shared on the Mozilla Data Collective",
                    r["licence"], "no" if r["indicator"].endswith("_nc") else "yes", "open", True, r["url"])
        row(did, r["language"], float(r["hours"]), "hours", "listing", "", note="", src=r["url"],
            acc={"repository": "mozilladatacollective", "subset": "", "url": r["url"]})
    from .licensed import rows as licensed_rows
    for r in licensed_rows():
        did = r["id"]
        mdc = r["distributor"] == "the Mozilla Data Collective"
        if did not in mdc_ids:
            mdc_ids[did] = r
            dataset(did, r["name"], r["steward"], "speech", "", f"For {r['task']}; {'on' if mdc else 'from'} {r['distributor']}",
                    r["licence"], "varies", "licence", False, r["url"])
        row(did, r["language"], float(r["hours"]) if r["hours"] else "", "hours", "listing", "",
            note="for a fee" if r["paid"] == "yes" else "under a data licence agreement", src=r["url"],
            acc={"repository": "mozilladatacollective" if mdc else r["distributor"].lower(), "subset": "", "url": r["url"]})

    # Web text: FineWeb-2 and MADLAD-400, each with its own count (the Index uses the larger, never both)
    dataset("fineweb2", "FineWeb-2", "Hugging Face", "web text", "", "Filtered web text from Common Crawl", "ODC-By 1.0", "yes", "open", True,
            "https://huggingface.co/datasets/HuggingFaceFW/fineweb-2")
    dataset("madlad400", "MADLAD-400 (clean)", "Google", "web text", "", "Audited web text from Common Crawl; counted where it holds more than FineWeb-2",
            "CC BY 4.0", "yes", "open", True, "https://huggingface.co/datasets/allenai/MADLAD-400")
    for code, fs in facts.items():
        f = fs.get("web_text_words")
        if not f or not f["value"]:
            continue
        if not f["source"].startswith("FineWeb"):  # MADLAD-400 or HPLT counted instead
            m = re.search(r"FineWeb-2's ([\d,]+) words", f["note"])
            if m and int(m.group(1).replace(",", "")):
                row("fineweb2", code, int(m.group(1).replace(",", "")), "words", "published", "web_text_fineweb2",
                    note="Train split, all scripts summed", src="https://huggingface.co/datasets/HuggingFaceFW/fineweb-2",
                    retrieved=f["retrieved"])
        else:
            row("fineweb2", code, f["value"], "words", "published", "web_text_fineweb2", f)
    dataset("hplt3", "HPLT 3.0", "HPLT project (EU Horizon consortium)", "web text", "",
            "Web text from the Internet Archive and Common Crawl; counted where it holds more than FineWeb-2 and MADLAD-400",
            "CC0 1.0 (packaging; see its terms of use)", "yes", "open", True, "https://hplt-project.org/datasets/v3.0")
    hplt = defaultdict(list)
    for r in _csv_rows(CONFIG / "hplt_words.csv"):
        hplt[r["language"]].append(r)
    for code, rs in sorted(hplt.items()):
        n = sum(int(r["words"]) for r in rs)
        if not n:
            continue
        row("hplt3", code, n, "words", "sampled", "", src="https://hplt-project.org/datasets/v3.0",
            note="; ".join(f"{r['label']}: {int(r['characters']):,} characters, {float(r['in_language_share']):.0%} in the language "
                           f"in {r['docs_checked']} documents checked" for r in rs),
            acc={"repository": "data.hplt-project.org", "subset": " ".join(r["label"] for r in rs),
                 "url": f"https://data.hplt-project.org/three/sorted/{rs[0]['label']}/"})
    madlad = defaultdict(list)  # a language can have several MADLAD labels (qu and quy), summed as the Index sums them
    for r in _csv_rows(CONFIG / "madlad_words.csv"):
        madlad[r["language"]].append(r)
    for code, rs in madlad.items():
        notes = [f"{r['label']}: {int(r['documents']):,} documents" + (f", auditors' note: {r['audit_note']}" if r["audit_note"] else "")
                 for r in rs]
        row("madlad400", code, sum(int(r["words"]) for r in rs), "words", "measured", "web_text_madlad",
            note="; ".join(notes) if len(rs) > 1 else notes[0].split(": ", 1)[1], src="https://huggingface.co/datasets/allenai/MADLAD-400")
    used |= {"web_text_words"}
    for ind, (did, cat) in TEXT.items():
        r = res.get(ind, {})
        sample = next((fs[ind] for fs in facts.values() if ind in fs and fs[ind]["value"]), None)
        m = META.get(ind, ("", "", "", ""))
        dataset(did, (r.get("name") or (sample or {}).get("source") or did), orgs.get(ind, {}).get("organisation", "") or m[0], cat, "",
                r.get("what", "") or LABELS.get(ind) or scores.get("labels", {}).get(ind, ""), r.get("licence", "") or m[1],
                r.get("commercial", "") or m[2], "open", True, r.get("link", "") or m[3])
        for code, fs in facts.items():
            f = fs.get(ind)
            if f and f["value"]:
                u = _url(f["url"], code)
                if ind == "wikipedia_articles":
                    # the language's own Wikipedia (https://ab.wikipedia.org/), and any other editions in the note
                    m = re.search(r"Editions: ([\w, -]+)", f["note"] or "")
                    wikis = m.group(1).split(", ") if m else [urlparse(u).hostname.split(".")[0]]
                    acc = {"repository": "dumps.wikimedia.org", "subset": " ".join(f"{w.replace('-', '_')}wiki" for w in wikis),
                           "url": f"https://{wikis[0]}.wikipedia.org/"}
                elif ind == "parallel_sentences":
                    m = re.search(r"OPUS codes? ([\w, ]+)$", f["note"])
                    acc = {"repository": "opus.nlpl.eu", "subset": " ".join(m.group(1).split(", ")) if m else code, "url": u}
                elif ind == "lexicon_panlex":
                    acc = {"repository": "panlex.org", "subset": u.rstrip("/").split("/")[-1], "url": u}
                else:
                    acc = access.get((ind, code)) or {"repository": re.sub(r"^https?://(www\.)?", "", u).split("/")[0], "subset": "", "url": u}
                amount = f["value"]
                if ind == "parallel_sentences" and (m := re.search(r"plus ([\d,]+) pairs professionally", f["note"])):
                    amount -= int(m.group(1).replace(",", ""))  # SMOL and GATITOS have rows of their own
                    if amount <= 0:
                        continue
                row(did, code, amount, f["unit"], "counted", ind, f, acc=acc)
        used.add(ind)
    # Google's SMOL and GATITOS: professionally translated pairs, counted with OPUS's in parallel_sentences
    dataset("smol", "SMOL and GATITOS", "Google", "parallel text", "",
            "Professionally translated sentences (SmolSent), documents (SmolDoc) and words and phrases (GATITOS)",
            "CC BY 4.0", "yes", "open", True, "https://huggingface.co/datasets/google/smol")
    smol_files = defaultdict(lambda: defaultdict(list))
    for r in _csv_rows(CONFIG / "smol_counts.csv"):
        smol_files[r["language"]][r["subset"]].append((int(r["pairs"]), r["file"]))
    for code, subs in sorted(smol_files.items()):
        if code not in langs and code not in facts:
            continue
        n = sum(max(p for p, _ in fs) for fs in subs.values())
        files = " ".join(f for fs in subs.values() for _, f in sorted(fs))
        row("smol", code, n, "sentence pairs", "counted", "",
            note="; ".join(f"{k} {max(p for p, _ in fs):,}" for k, fs in sorted(subs.items())), src="https://huggingface.co/datasets/google/smol",
            acc={"repository": "huggingface:google/smol", "subset": files, "url": "https://huggingface.co/datasets/google/smol"})
    benches = sorted({i for fs in facts.values() for i in fs if i.startswith("bench_")})
    for i in benches:
        sample = next((fs[i] for fs in facts.values() if i in fs and fs[i]["value"]), None)
        url = (sample or {}).get("url") or META.get(i, ("", "", "", ""))[3]
        repo = url.split("huggingface.co/datasets/")[-1] if "huggingface.co/datasets/" in url else ""
        m, r = META.get(i, ("", "", "", "")), res.get(i.removeprefix("bench_"), {})
        dataset(i, (sample or {}).get("source", i), m[0], "benchmark", "", r.get("what") or "Public evaluation set (licence on its page)",
                m[1] or r.get("licence", ""), m[2] or r.get("commercial", ""), "open", True, url)
        for code, fs in facts.items():
            f = fs.get(i)
            if f and f["value"]:
                row(i, code, "", "", "counted", i, f, note="Covered",
                    acc={"repository": f"huggingface:{repo}" if repo else re.sub(r"^https?://", "", url), "subset": "", "url": url})
    used |= set(benches)

    # Everything else, and what wasn't collected
    units = {}
    for fs in facts.values():
        for i, f in fs.items():
            units.setdefault(i, f["unit"])
    for l in scores["languages"]:
        for i in l.get("missing") or []:
            out["not_collected"].append({"language": l["code"], "indicator": i, "note": "Not collected for this language"})
    for code, fs in facts.items():
        for i, f in sorted(fs.items()):
            if (i in used and i not in ("open_speech_hours", "web_text_words")) or i in SKIP:
                continue
            if f["value"]:
                out["language_facts"].append({"language": code, "indicator": i, "value": f["value"], "unit": f["unit"],
                                              "source": f["source"], "source_url": _url(f["url"], code), "retrieved": f["retrieved"],
                                              "note": f["note"]})
    from .quality import all_results
    out["quality_results"] = [{k: "" if v is None else v for k, v in r.items()} for r in all_results() if r["language"] in scored]
    labels = {**scores.get("labels", {}), **LABELS}
    svc = {s["id"]: s for s in scores["services"]}
    labels.setdefault("llm_bouquet_into_english", "Best open-weight language model: BOUQuET translation into English, 2026")
    for s in scores["services"]:
        if s.get("quality"):
            labels.setdefault(s["quality"], f"{s['name']} ({PROVIDERS.get(s['provider'], s['provider'])}): published quality per language")
    table_of = {**{i: "service_languages" for i in svc_ids | set(quality)}, **{i: "dataset_languages" for i in used - svc_ids - set(quality)},
                "open_speech_hours": "language_facts", "web_text_words": "language_facts"}
    for i in sorted(units):
        if i in SKIP:
            continue
        label = labels.get(i) or (res.get(i) or {}).get("name", "")
        if not label and i in svc:
            prov = PROVIDERS.get(svc[i]["provider"], svc[i]["provider"])
            label = f"{svc[i]['name']}{'' if prov in svc[i]['name'] else f' ({prov})'}: {svc[i]['kind']}"
        if not label and i.startswith("bench_"):
            label = f"Benchmark: {next(d['name'] for d in out['datasets'] if d['id'] == i)}"
        out["indicators"].append({"id": i, "label": label, "unit": units[i], "table": table_of.get(i, "language_facts")})
    return out


def readme(edition: str, counts: dict[str, int]) -> str:
    lines = [f"# LTDI database, edition {edition}", "",
             "Every recorded value in the Language Technology Development Index: service support, open datasets and where to",
             "find them, and language facts—each with its source and retrieval date.",
             f"Index scores and opportunity rankings aren't included here; see {SITE}.", "",
             f"Licence: {LICENCE} (cite: Ritchie, Sandy ({edition[:4]}). Language Technology Development Index (LTDI) database, edition {edition}. {SITE}).",
             "Listed datasets keep their own licences; check each before use.", "",
             "Absence from service_languages or dataset_languages means nothing was found in tracked sources, unless",
             "not_collected marks the indicator as uncollected. Absence from language_facts likewise means zero or unrecorded.",
             "Join all tables to languages on its language code. See how_counted for how amounts were obtained, and avoid",
             "summing across datasets without checking for overlap (use open_speech_hours in language_facts for deduplicated totals).", "",
             "Example (SQLite): openly licensed speech datasets for Hausa permitting commercial use, largest first:", "",
             "    SELECT d.name, dl.amount, dl.unit, d.licence, dl.repository, dl.subset, dl.access_url",
             "    FROM dataset_languages dl JOIN datasets d ON d.id = dl.dataset",
             "    WHERE dl.language = 'ha' AND d.category = 'speech' AND d.counted AND d.commercial_use = 'yes'",
             "    ORDER BY dl.amount DESC;", ""]
    for t, cols in TABLES.items():
        lines += [f"## {t} ({counts[t]:,} rows)", "", "| column | type | meaning |", "|---|---|---|"]
        lines += [f"| {n} | {ty} | {d} |" for n, ty, d in cols]
        lines.append("")
    return "\n".join(lines)


def datapackage(edition: str) -> dict:
    types = {"string": "string", "integer": "integer", "number": "number", "boolean": "boolean", "date": "date"}
    return {"name": f"ltdi-database-{edition.replace('-', '')}", "title": f"LTDI database, edition {edition}", "homepage": SITE,
            "licenses": [{"name": "CC-BY-SA-4.0", "path": "https://creativecommons.org/licenses/by-sa/4.0/"}],
            "resources": [{"name": t, "path": f"{t}.csv", "format": "csv", "mediatype": "text/csv", "encoding": "utf-8",
                           "schema": {"fields": [{"name": n, "type": types[ty], "description": d} for n, ty, d in cols]}}
                          for t, cols in TABLES.items()]}


def _cell(v):
    return "true" if v is True else "false" if v is False else v


def write(site: Path, scores: dict) -> tuple[Path, Path]:
    edition = scores["edition"]
    tables = build(scores)
    counts = {t: len(rows) for t, rows in tables.items()}
    (site / "data").mkdir(parents=True, exist_ok=True)
    zpath = site / "data" / f"ltdi-database-{edition}.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        def put(name: str, text: str) -> None:
            info = zipfile.ZipInfo(f"ltdi-database-{edition}/{name}", date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, text)
        put("README.md", readme(edition, counts))
        put("datapackage.json", json.dumps(datapackage(edition), indent=1, ensure_ascii=False))
        for t, cols in TABLES.items():
            buf = io.StringIO()
            w = csv.writer(buf, lineterminator="\n")
            w.writerow([c[0] for c in cols])
            w.writerows([[_cell(r[c[0]]) for c in cols] for r in tables[t]])
            put(f"{t}.csv", buf.getvalue())
    spath = site / "data" / f"ltdi-database-{edition}.sqlite"
    spath.unlink(missing_ok=True)
    (site / "data" / f"ltdi-database-{edition}-sqlite.zip").unlink(missing_ok=True)
    db = sqlite3.connect(spath)
    sql = {"string": "TEXT", "integer": "INTEGER", "number": "REAL", "boolean": "INTEGER", "date": "TEXT"}
    for t, cols in TABLES.items():
        key = {"languages": "code"}.get(t)  # one row per language
        db.execute(f"CREATE TABLE {t} (" + ", ".join(f'"{n}" {sql[ty]}{" PRIMARY KEY" if n == key else ""}' for n, ty, _ in cols) + ")")
        db.executemany(f"INSERT INTO {t} VALUES ({', '.join('?' * len(cols))})",
                       [[None if r[n] == "" else (1 if r[n] is True else 0 if r[n] is False else r[n]) for n, _, _ in cols] for r in tables[t]])
    for t, col in [("service_languages", "language"), ("dataset_languages", "language"), ("language_facts", "language"),
                   ("service_languages", "service"), ("dataset_languages", "dataset"), ("language_facts", "indicator"),
                   ("quality_results", "language")]:
        db.execute(f"CREATE INDEX {t}_{col} ON {t} ({col})")
    db.execute("CREATE TABLE about (key TEXT, value TEXT)")
    db.executemany("INSERT INTO about VALUES (?, ?)", [("edition", edition), ("licence", LICENCE), ("homepage", SITE),
                                                       ("readme", readme(edition, counts))])
    db.commit()
    db.execute("VACUUM")
    db.close()
    qpath = site / "data" / f"ltdi-database-{edition}-sqlite.zip"
    with zipfile.ZipFile(qpath, "w", zipfile.ZIP_DEFLATED) as z:
        info = zipfile.ZipInfo(spath.name, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, spath.read_bytes())
    size = spath.stat().st_size
    spath.unlink()
    (site / "data" / "database.json").write_text(json.dumps({
        "edition": edition, "licence": LICENCE, "csv": {"file": zpath.name, "bytes": zpath.stat().st_size},
        "sqlite": {"file": qpath.name, "bytes": qpath.stat().st_size, "unzipped_bytes": size},
        "tables": [{"name": t, "rows": counts[t], "columns": [{"name": n, "type": ty, "description": d} for n, ty, d in cols]}
                   for t, cols in TABLES.items()]}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {zpath} ({zpath.stat().st_size / 1e6:.1f} MB) and {qpath.name} ({qpath.stat().st_size / 1e6:.1f} MB): "
          + ", ".join(f"{t} {n:,}" for t, n in counts.items()))
    return zpath, qpath


def main() -> None:
    scores = json.loads((DATA / "scores.json").read_text(encoding="utf-8"))
    write(ROOT / "site", scores)


if __name__ == "__main__":
    main()
