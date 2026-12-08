"""Evaluation coverage: which public benchmarks include each language.

  bench_<name>      1 if the benchmark covers the language
  eval_benchmarks   how many of the benchmarks below cover it

Benchmarks (language lists from each dataset's Hugging Face card, GitHub repo, or records
other collectors write):
  FLORES+, BOUQuET, NTREX-128 and WMT24++ (translation), Belebele (reading comprehension),
  FLEURS (speech recognition), Global-MMLU, MMMLU, INCLUDE, MMLU-ProX and MILU (knowledge
  and reasoning), XNLI (inference), MGSM (maths), IrokoBench (AfriXNLI and AfriMMLU, African
  languages), Global PIQA (commonsense)

Run:  python -m ltdi.collectors benchmarks   (needs huggingface.co; run flores_plus, belebele, speech first)
"""

from __future__ import annotations

import re

from .. import DATA
from ..crosswalk import to_ltdi
from ..http import fetch_json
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
ALIASES = {"cls": "san"}  # config labels the crosswalk doesn't know: Classical Sanskrit (Global PIQA)
FROM_RECORDS = {"flores_plus": ("FLORES+", "flores_plus"), "belebele": ("Belebele", "belebele"),
                "fleurs": ("FLEURS", "speech_fleurs")}
ORIGINAL_ENGLISH = {"mmmlu", "include", "wmt24pp"}  # translated from (or alongside) English originals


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
    current = {}
    for f in (DATA / "records").glob("*.csv"):
        for r in read_records(f):
            current[(r.language, r.indicator)] = r.value
    for key, (_, ind) in FROM_RECORDS.items():
        covered[key] = {c for c in codes if current.get((c, ind))}

    labels = {**{k: v[0] for k, v in HF.items()}, "ntrex": "NTREX-128", **{k: v[0] for k, v in FROM_RECORDS.items()}}
    urls = {**{k: f"https://huggingface.co/datasets/{v[1]}" for k, v in HF.items()}, "ntrex": NTREX_REPO}
    out = []
    for code in codes:
        have = [k for k in labels if code in covered[k]]
        for k in labels:
            out.append(Record(code, f"bench_{k}", int(code in covered[k]), "bool", labels[k], urls.get(k, "")))
        out.append(Record(code, "eval_benchmarks", len(have), f"benchmarks of {len(labels)}", "Public benchmarks",
                          "https://github.com/sandyfritchie/ltdi/blob/main/ltdi/collectors/benchmarks.py",
                          note=", ".join(labels[k] for k in have) or "None"))
    return out
