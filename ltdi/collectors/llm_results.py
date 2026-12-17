"""Published LLM results in many languages (Global PIQA is scored; MMLU-ProX is shown where Global PIQA has no result).

  llm_global_piqa   Global PIQA (2025-26): physical commonsense questions written by native speakers,
                    in 133 language varieties with frontier results; the best of the three frontier models evaluated
                    (Gemini 3.1 Pro, GPT-5.4, Claude Sonnet 4.6) on the main (non-parallel) split, accuracy. Each
                    model's own result goes to data/records/parts/llm_results.csv, for the language pages
  llm_mmlu_prox     MMLU-ProX (EMNLP 2025): MMLU-Pro reasoning questions in 29 languages; the best model in
                    the published table, accuracy. Kept only for languages Global PIQA doesn't cover

Both files are pinned below. Results in a script the language isn't written in are left out. Where Global PIQA
has a dialect set beside the language's own (Torlak beside Serbian), the language's own is kept; a language with
only regional sets (European and Brazilian Portuguese) keeps the best.

Run:  python -m ltdi.collectors llm_results
"""

from __future__ import annotations

import csv
import html
import io
import json
import re

from .. import DATA
from ..crosswalk import to_ltdi
from ..http import fetch_text
from ..records import Record, write_parts

PIQA_REPO = "https://github.com/mrlbenchmarks/global-piqa"
PIQA_COMMIT = "bc0400baa847beb058862e161a6bdf040a7d9967"
PIQA_FILE = "eval_results/results_per_language.csv"
PIQA_URL = f"https://raw.githubusercontent.com/mrlbenchmarks/global-piqa/{PIQA_COMMIT}/{PIQA_FILE}"
PIQA_PAGE = f"{PIQA_REPO}/blob/{PIQA_COMMIT}/{PIQA_FILE}"
PIQA_MODELS = {"gemini-3.1-pro-preview": "Gemini 3.1 Pro", "gpt-5-4": "GPT-5.4", "sonnet-4.6": "Claude Sonnet 4.6"}
PIQA_NOTE = "Two-choice commonsense questions written by native speakers: 50% is chance"

PROX_COMMIT = "ce9b9aba794613e3796d5eeb34c6f9a6d2c2074f"
PROX_URL = f"https://raw.githubusercontent.com/mmluprox/mmluprox.github.io/{PROX_COMMIT}/index.html"
PROX_PAGE = "https://mmluprox.github.io/"
PROX_CODES = {"EN": "eng_latn", "FR": "fra_latn", "DE": "deu_latn", "ES": "spa_latn", "PT": "por_latn", "IT": "ita_latn",
              "HI": "hin_deva", "BN": "ben_beng", "UR": "urd_arab", "TE": "tel_telu", "MR": "mar_deva", "NE": "npi_deva",
              "ZH": "cmn_hans", "JA": "jpn_jpan", "KO": "kor_hang", "VI": "vie_latn", "TH": "tha_thai", "ID": "ind_latn",
              "AR": "arb_arab", "AF": "afr_latn", "SW": "swh_latn", "WO": "wol_latn", "YO": "yor_latn", "ZU": "zul_latn",
              "RU": "rus_cyrl", "UK": "ukr_cyrl", "SR": "srp_cyrl", "CS": "ces_latn", "HU": "hun_latn"}
ALIASES = {"cls": "san"}  # Classical Sanskrit
PROX_NOTE = "Ten-choice reasoning questions translated from English and reviewed by experts: 10% is chance"


def _code(label: str, scripts: dict) -> str | None:
    """The LTDI code for a code like yor_latn or por_latn_braz, if the language is written in that script."""
    iso, script = label.split("_")[:2]
    code = to_ltdi(ALIASES.get(iso, iso))
    known = scripts.get(code) or [] if code else []
    return code if code and (not known or script.lower() in known) else None


def _best(rows, scripts: dict) -> dict[str, tuple[float, str]]:
    """{LTDI code: (accuracy, model)} from (language, model, accuracy) rows, keeping the best."""
    rows = list(rows)
    plain = {l for l, _, _ in rows if l.count("_") == 1}
    out: dict[str, tuple[float, str]] = {}
    for label, model, acc in rows:
        if label.count("_") > 1 and "_".join(label.split("_")[:2]) in plain:
            continue  # a dialect set beside the language's own
        code = _code(label, scripts)
        if code and acc > out.get(code, (-1.0, ""))[0]:
            out[code] = (acc, model)
    return out


def piqa(text: str, scripts: dict, models=tuple(PIQA_MODELS)) -> dict[str, tuple[float, str]]:
    return _best(((r["language"], PIQA_MODELS[r["model_id"]], float(r["acc"])) for r in csv.DictReader(io.StringIO(text))
                  if r["model_id"] in models and r["split"] == "nonparallel"), scripts)


def prox(text: str, scripts: dict) -> dict[str, tuple[float, str]]:
    table = re.search(r"<table.*?</table>", text, re.S).group(0)
    rows = [[html.unescape(re.sub(r"<.*?>", "", c)).strip() for c in re.findall(r"<t[hd].*?</t[hd]>", r, re.S)]
            for r in re.findall(r"<tr.*?</tr>", table, re.S)]
    head, body = rows[0], rows[1:]
    unknown = [h for h in head[2:] if h not in PROX_CODES]
    if head[:2] != ["Model", "Avg"] or unknown:
        raise ValueError(f"MMLU-ProX table columns changed: {head}")
    return _best(((PROX_CODES[h], r[0], float(v) / 100) for r in body for h, v in zip(head[2:], r[2:]) if v), scripts)


def collect() -> list[Record]:
    scripts = {l["code"]: l["scripts"] for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}
    text = fetch_text(PIQA_URL)
    p = piqa(text, scripts)
    write_parts("llm_results", [(c, "llm_global_piqa", m, round(v, 3), "accuracy", PIQA_PAGE, "Global PIQA, 2026")
                                for model in PIQA_MODELS for c, (v, m) in piqa(text, scripts, (model,)).items()])
    x = prox(fetch_text(PROX_URL), scripts)
    out = [Record(c, "llm_global_piqa", round(v, 3), "accuracy", f"Global PIQA: {m} (2026)", PIQA_PAGE, note=PIQA_NOTE)
           for c, (v, m) in sorted(p.items())]
    out += [Record(c, "llm_mmlu_prox", round(v, 3), "accuracy", f"MMLU-ProX: {m} (2025)", PROX_PAGE, note=PROX_NOTE)
            for c, (v, m) in sorted(x.items()) if c not in p]
    return out
