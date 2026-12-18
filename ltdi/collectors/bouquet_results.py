"""BOUQuET 2026 independent translation quality evaluations (Meta Omnilingual Team, 2026).

Reads the pinned evaluation tables published in Meta's BOUQuET leaderboard Space
(https://huggingface.co/spaces/facebook/bouquet) across 274 English -> target directions
on the BOUQuET sentence-level benchmark (854 sentences across 8 domains and registers):

  mt_madlad_bouquet_chrf   ChrF++ from English for Google's MADLAD-400 (10B MT), measured
                           independently by Meta in 2026, for languages MADLAD-400 covers.
  llm_bouquet_into_english Best ChrF++ into English among the same six LLMs: the language model label
                           (Good, Fair or Low; ltdi/quality.py). Not scored.
  llm_bouquet              Best ChrF++ from English among six independently evaluated
                           non-Meta frontier and open LLMs (Qwen3.5 397B, Gemma 4 31B,
                           Command A+, DeepSeek-V4 Pro, Kimi K3.1 Pro, GPT-OSS 120B).
                           Recorded whatever it is: below USABLE_MIN (25 ChrF++, the poor mark) it
                           discounts a language the LLM apps list but doesn't make an unlisted one
                           offered (offered_from_min in config/methodology.toml).

Each model's own figures, both ways, go to data/llm_bouquet_models.csv, for the Quality tab's rows.

Meta's own models (Llama, OMT-LLaMA, OMT-NLLB, NLLB-200, Muse) are left out of the independent
indicators so every figure meets LTDI's independent-measurement requirement.

Run:  python -m ltdi.collectors bouquet_results
"""

from __future__ import annotations

import csv
import io
import json

from .. import DATA
from ..crosswalk import to_ltdi
from ..http import fetch_text
from ..records import Record, read_records

SPACE = "https://huggingface.co/spaces/facebook/bouquet"
COMMIT = "d46eb19de65febdb21edd7a7f801a2cdc70ab60d"
RAW = f"{SPACE}/raw/{COMMIT}/data/mt_benchmark/{{}}/scores.csv"
PAGE = f"{SPACE}/tree/{COMMIT}/data/mt_benchmark"
RETRIEVED_YEAR = "2026"
USABLE_MIN = 25.0  # poor mark in config/services.csv: below this, output isn't usable translation

MODELS_FILE = DATA / "llm_bouquet_models.csv"
# each model's maker, as the site names providers (site/src/js/language.js: PROV)
LLM_PROVIDERS = {"Qwen3.5 397B": "alibaba", "Gemma 4 31B": "google", "Command A+": "cohere", "DeepSeek-V4 Pro": "deepseek",
                 "Kimi K3.1 Pro": "moonshot", "GPT-OSS 120B": "openai"}
LLM_MODELS = {
    "Qwen3.5-397B-A17B__reasoning_budget2048": "Qwen3.5 397B",
    "gemma-4-31B-it": "Gemma 4 31B",
    "command-a-plus-05-2026__reasoning_default": "Command A+",
    "DeepSeek-V4-Pro-0813__reasoning_low": "DeepSeek-V4 Pro",
    "Kimi-K3.1-Pro__reasoning_low": "Kimi K3.1 Pro",
    "gpt-oss-120b": "GPT-OSS 120B",
}
MADLAD_MODEL = "madlad400-10b-mt"
# chrF++ counts matching characters, so CJK scripts read far lower for the same quality (as in mt_quality.py)
NOT_COMPARABLE = {"hans", "hant", "hani", "jpan", "kore", "hang"}


def _code(label: str, scripts: dict[str, list[str]], into_english: bool = False) -> str | None:
    """Resolve a BOUQuET language_Script(_dialect) tag if it matches the language's main script. The scripts
    chrF++ can't compare are left out, except into English, where the text scored is English for every language."""
    parts = label.split("_")
    if len(parts) < 2:
        return None
    iso, sc = parts[0].lower(), parts[1].lower()
    if sc in NOT_COMPARABLE and not into_english:
        return None
    code = to_ltdi(f"{iso}-{sc}") or to_ltdi(iso)
    if not code or code not in scripts:
        return None
    main = (scripts.get(code) or [""])[0]
    if main and sc != main and not (sc == "syrc" and main in ("syre", "syrn", "syrj")):
        return None
    return code


def _scores(model: str, scripts: dict[str, list[str]], into_english: bool = False) -> dict[str, float]:
    """{LTDI code: best eng_Latn -> X ChrF++} for one BOUQuET leaderboard model, or X -> eng_Latn."""
    text = fetch_text(RAW.format(model))
    out: dict[str, float] = {}
    english, other = ("tgt_lang", "src_lang") if into_english else ("src_lang", "tgt_lang")
    for r in csv.DictReader(io.StringIO(text)):
        if r.get(english) != "eng_Latn" or r.get(other) == "eng_Latn":
            continue
        c = _code(r[other], scripts, into_english)
        if not c or not r.get("chrfpp"):
            continue
        v = float(r["chrfpp"])
        if v > out.get(c, -1.0):
            out[c] = v
    return out


def collect() -> list[Record]:
    scripts = {l["code"]: l["scripts"] for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}
    madlad_on = set()
    ot = DATA / "records" / "open_tools.csv"
    if ot.exists():
        madlad_on = {r.language for r in read_records(ot) if r.indicator == "mt_open_madlad" and r.value}

    out: list[Record] = []
    # 1. Independent 2026 evaluation of Google's MADLAD-400 MT (by Meta on BOUQuET)
    for c, v in sorted(_scores(MADLAD_MODEL, scripts).items()):
        if not madlad_on or c in madlad_on:
            out.append(Record(
                c, "mt_madlad_bouquet_chrf", round(v, 1), "chrF++",
                f"BOUQuET: MADLAD-400 10B ({RETRIEVED_YEAR})",
                f"{SPACE}/blob/{COMMIT}/data/mt_benchmark/{MADLAD_MODEL}/scores.csv",
                note="English to target ChrF++ on BOUQuET (854 sentences across 8 domains), evaluated by Meta",
            ))

    # 2. Best independently evaluated non-Meta LLM per language, whatever it is (see offered_from_min), each way
    each: dict[tuple[str, str], dict[bool, float]] = {}
    for ind, into, unit, way in (("llm_bouquet", False, "chrF++", "English to target ChrF++"),
                                 ("llm_bouquet_into_english", True, "chrF++ into English", "ChrF++ into English")):
        best_llm: dict[str, tuple[float, str]] = {}
        for model, label in LLM_MODELS.items():
            for c, v in _scores(model, scripts, into).items():
                each.setdefault((c, label), {})[into] = v
                if v > best_llm.get(c, (-1.0, ""))[0]:
                    best_llm[c] = (v, label)
        for c, (v, label) in sorted(best_llm.items()):
            out.append(Record(
                c, ind, round(v, 2 if into else 1), unit,  # two places into English, so rounding never crosses a mark
                f"BOUQuET: {label} ({RETRIEVED_YEAR})", PAGE,
                note=f"{way} on BOUQuET (854 sentences across 8 domains), best of six non-Meta models evaluated by Meta",
            ))
    with MODELS_FILE.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["language", "model", "provider", "chrf_into_english", "chrf_into_language", "n", "year", "url"])
        for (c, label), v in sorted(each.items()):
            if True in v:  # every row has the into-English score, which sets the label
                w.writerow([c, label, LLM_PROVIDERS[label], f"{v[True]:.2f}", f"{v[False]:.2f}" if False in v else "", 854, RETRIEVED_YEAR,
                            f"{SPACE}/blob/{COMMIT}/data/mt_benchmark/{next(k for k, n in LLM_MODELS.items() if n == label)}/scores.csv"])
    return out
