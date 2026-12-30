"""Evaluation coverage: which public benchmarks include each language.

  bench_<name>      1 if the benchmark covers the language
  eval_benchmarks   how many of the benchmarks below cover it

Benchmarks (language lists from each dataset's Hugging Face card, GitHub repo, or records
other collectors write):
  FLORES+, BOUQuET, NTREX-128, WMT24++ and AmericasNLP (translation / Indigenous Americas),
  Belebele (reading comprehension), FLEURS, GigaSpeechBench and Sunbird Speech Benchmark
  (speech recognition), Global-MMLU, MMMLU, INCLUDE, MMLU-ProX, MILU, EuroEval and SEA-HELM
  (knowledge and reasoning), XNLI (inference), MGSM (maths), IrokoBench (AfriXNLI and AfriMMLU,
  African languages), Global PIQA (commonsense), ALM-bench (questions about pictures and local culture)

Run:  python -m ltdi.collectors benchmarks   (needs huggingface.co; run flores_plus, belebele, speech first)
"""

from __future__ import annotations

import re

from .. import DATA
from ..crosswalk import to_ltdi
from ..http import fetch_json, fetch_text
from ..names import resolve
from ..records import Record, read_records
from . import present
from ._common import git_tree, ltdi_codes

API = "https://huggingface.co/api/datasets/{}"
HF = {
    "global_mmlu": ("Global-MMLU", "CohereLabs/Global-MMLU"),
    "mmmlu": ("MMMLU", "openai/MMMLU"),
    "include": ("INCLUDE", "CohereLabs/include-base-44"),
    "xnli": ("XNLI", "facebook/xnli"),
    "mgsm": ("MGSM", "juletxara/mgsm"),
    "irokobench": ("IrokoBench", "masakhane/afrixnli"),
    "global_piqa": ("Global PIQA", "mrlbenchmarks/global-piqa-nonparallel"),
    "mmlu_prox": ("MMLU-ProX", "li-lab/MMLU-ProX"),
    "bouquet": ("BOUQuET", "facebook/bouquet"),
    "wmt24pp": ("WMT24++", "google/wmt24pp"),
    "milu": ("MILU", "ai4bharat/MILU"),
}
NTREX_REPO = "https://github.com/MicrosoftTranslator/NTREX"
NTREX_COMMIT = "468c6b69c7f6a75d31d4743d9daba2af566cc18d"
EUROEVAL_REPO = "https://github.com/EuroEval/EuroEval"
EUROEVAL_COMMIT = "543568805a71b552062e24b2bc549fffefaaada2"
GSB_REPO = "https://github.com/SpeechColab/GigaSpeechBench"
GSB_COMMIT = "5f59505"
GSB_RAW = f"https://raw.githubusercontent.com/SpeechColab/GigaSpeechBench/{GSB_COMMIT}/README.md"
SUNBIRD_REPO = "Sunbird/speech-benchmark"
ALM_REPO = "MBZUAI/ALM-Bench"
ALM_STATS = f"https://datasets-server.huggingface.co/statistics?dataset={ALM_REPO}&config=default&split=test"
SEAHELM_REPO = "https://github.com/aisingapore/SEA-HELM"
SEAHELM_COMMIT = "9be3986d00185dc6d6ec362b71542ed29642a6be"
SEAHELM_RAW = f"https://raw.githubusercontent.com/aisingapore/SEA-HELM/{SEAHELM_COMMIT}/seahelm_tasks/task_config.yaml"
AMERICAS25_REPO = "https://github.com/AmericasNLP/americasnlp2025"
AMERICAS25_COMMIT = "6adf0e48492857d7bf4dfd7707dbc3ebf3fd8f08"
AMERICAS25_RAW = f"https://raw.githubusercontent.com/AmericasNLP/americasnlp2025/{AMERICAS25_COMMIT}/ST1_MachineTranslation/README.md"
AMERICAS26_COMMIT = "7ff73013eca06cc54ac1bdaa4e6edbd4154d08f0"
AMERICAS26_RAW = f"https://raw.githubusercontent.com/AmericasNLP/americasnlp2026/{AMERICAS26_COMMIT}/README.md"

GSB_CODES = {
    "JPN": "ja", "KOR": "ko",
    "IDN": "id", "MYS": "ms", "PHL": "fil", "THA": "th", "VNM": "vi",
    "ARE": "afb", "DZA": "arq", "EGY": "arz", "IRQ": "acm", "MAR": "ary", "SAU": "ars", "SYR": "apc",
    "GAN": "gan", "JIN": "cjy", "MIN": "nan", "WU": "wuu", "XIANG": "hsn", "YUE": "yue",
}
ALIASES = {"cls": "san"}  # config labels the crosswalk doesn't know: Classical Sanskrit (Global PIQA)
ALM_NAMES = {"Emirati Arabic": "afb", "Saudi Arabic": "ars", "Kurdish": "ckb"}  # the Arabics as in GigaSpeechBench; its Kurdish is Sorani
FROM_RECORDS = {"flores_plus": ("FLORES+", "flores_plus"), "belebele": ("Belebele", "belebele"),
                "fleurs": ("FLEURS", "speech_fleurs")}
ORIGINAL_ENGLISH = {"mmmlu", "include", "wmt24pp"}  # translated from (or alongside) English originals
EXTRA = {
    "ntrex": ("NTREX-128", NTREX_REPO),
    "euroeval": ("EuroEval", EUROEVAL_REPO),
    "gigaspeechbench": ("GigaSpeechBench", GSB_REPO),
    "sunbird_speech": ("Sunbird Speech Benchmark", f"https://huggingface.co/datasets/{SUNBIRD_REPO}"),
    "seahelm": ("SEA-HELM", SEAHELM_REPO),
    "americasnlp": ("AmericasNLP", AMERICAS25_REPO),
    "alm_bench": ("ALM-bench", f"https://huggingface.co/datasets/{ALM_REPO}"),
}


def configs(repo: str) -> list[str]:
    card = fetch_json(API.format(repo)).get("cardData") or {}
    return [c["config_name"] for c in card.get("configs") or [] if c.get("config_name")]


def _ntrex() -> set[str]:
    files = git_tree(NTREX_REPO, NTREX_COMMIT, "NTREX-128")
    tags = [f.removeprefix("newstest2019-ref.").removesuffix(".txt")
            for f in files if f.startswith("newstest2019-ref.") and f.endswith(".txt")]
    out = {"en"}
    for t in tags:
        c = to_ltdi(t) or to_ltdi(t.split("-")[0])
        if c:
            out.add(c)
    return out


def _euroeval() -> set[str]:
    files = git_tree(EUROEVAL_REPO, EUROEVAL_COMMIT, "src/euroeval/dataset_configs")
    names = [f.removesuffix(".py").replace("_", " ")
             for f in files if f.endswith(".py") and f not in ("__init__.py", "languages.py")]
    return {c for n in names if (c := resolve(n))}


def _gigaspeechbench() -> set[str]:
    text = fetch_text(GSB_RAW)
    out = {"en", "cmn"}  # Vertical-Domain & Older-Children English and Mandarin subsets
    for col, code in GSB_CODES.items():
        if re.search(rf"\b{col}\b", text):
            out.add(code)
    return out


def _sunbird_speech() -> set[str]:
    langs = (fetch_json(API.format(SUNBIRD_REPO)).get("cardData") or {}).get("language") or []
    return present(langs)


def _alm_bench() -> set[str]:
    """Its card names no languages: read from the Language column's values, which the Hub counts."""
    column = next(c for c in fetch_json(ALM_STATS)["statistics"] if c["column_name"] == "Language")
    return {ALM_NAMES.get(n) or resolve(n) for n in column["column_statistics"]["frequencies"]} - {None}


def _seahelm() -> set[str]:
    yaml = fetch_text(SEAHELM_RAW)
    tags = set(re.findall(r"^  ([a-z]{2,3}):\s*\[", yaml, re.M))
    return present(tags)


def _americasnlp() -> set[str]:
    t25 = fetch_text(AMERICAS25_RAW)
    section = t25.split("## Languages", 1)[1].split("## ", 1)[0]
    out = {"es"}  # parallel Spanish translation track
    for m in re.finditer(r"^\s*\|?\s*([a-z]{3})\s*\|", section, re.M):
        c = to_ltdi(m.group(1))
        if c:
            out.add(c)
    t26 = fetch_text(AMERICAS26_RAW)
    if "Yucatec Maya" in t26:
        out.add("yua")
    for m in re.finditer(r"\(([a-z]{3})\)", t26.split("## Languages", 1)[1].split("## ", 1)[0]):
        c = to_ltdi(m.group(1))
        if c:
            out.add(c)
    return out


def collect() -> list[Record]:
    codes = ltdi_codes()
    covered: dict[str, set[str]] = {}
    for key, (_, repo) in HF.items():
        cfg = configs(repo)
        if key == "bouquet":
            # language configs are iso_Script(_dialect); skip aggregate/Met-BOUQuET configs
            lang_cfgs = [c for c in cfg if re.fullmatch(r"[a-z]{3}_[A-Za-z]{4}(?:_[A-Za-z0-9]+)?", c)]
            found = {c for tag in lang_cfgs
                     if (c := to_ltdi("-".join(tag.split("_")[:2])) or to_ltdi(tag.split("_")[0]))}
        elif key == "wmt24pp":
            # configs are en-<target_locale> (e.g. en-ar_EG, en-bn_IN, en-zh_CN)
            targets = [c.removeprefix("en-").replace("_", "-") for c in cfg if c.startswith("en-")]
            found = {c for t in targets if (c := to_ltdi(t) or to_ltdi(t.split("-")[0]))}
        else:
            # configs named by language name ("Tagalog", "North Macedonian") go to the name matcher;
            # code configs (or code_script / code.split) go to the crosswalk
            name_cfgs = [c for c in cfg if c[:1].isupper() and "_" not in c]
            code_cfgs = [c for c in cfg if c not in name_cfgs]
            labels = {ALIASES.get(x, x) for x in (re.split(r"[_.]", c)[0].lower() for c in code_cfgs)} - {"all", "default"}  # "all_languages" configs, not Allar
            found = present(labels) | ({resolve(c) for c in name_cfgs} - {None})
        covered[key] = found | ({"en"} if key in ORIGINAL_ENGLISH else set())
    covered["ntrex"] = _ntrex()
    covered["euroeval"] = _euroeval()
    covered["gigaspeechbench"] = _gigaspeechbench()
    covered["sunbird_speech"] = _sunbird_speech()
    covered["seahelm"] = _seahelm()
    covered["americasnlp"] = _americasnlp()
    covered["alm_bench"] = _alm_bench()
    current = {}
    for f in (DATA / "records").glob("*.csv"):
        for r in read_records(f):
            current[(r.language, r.indicator)] = r.value
    for key, (_, ind) in FROM_RECORDS.items():
        covered[key] = {c for c in codes if current.get((c, ind))}

    labels = {**{k: v[0] for k, v in HF.items()}, **{k: v[0] for k, v in EXTRA.items()},
              **{k: v[0] for k, v in FROM_RECORDS.items()}}
    urls = {**{k: f"https://huggingface.co/datasets/{v[1]}" for k, v in HF.items()},
            **{k: v[1] for k, v in EXTRA.items()}}
    out = []
    for code in codes:
        have = [k for k in labels if code in covered[k]]
        for k in labels:
            out.append(Record(code, f"bench_{k}", int(code in covered[k]), "bool", labels[k], urls.get(k, "")))
        out.append(Record(code, "eval_benchmarks", len(have), f"benchmarks of {len(labels)}", "Public benchmarks",
                          "https://github.com/sandyfritchie/ltdi/blob/main/ltdi/collectors/benchmarks.py",
                          note=", ".join(labels[k] for k in have) or "None"))
    return out

