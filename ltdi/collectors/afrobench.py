"""AfroBench (McGill NLP and Masakhane, ACL Findings 2025): how well LLMs handle African languages.

  llm_afrobench_gpt4o           GPT-4o (2024-08-06), FLORES-200 from English, chrF
  llm_afrobench_gemini          Gemini 1.5 Pro (002), the same
  llm_afrobench_tasks_gpt4o     GPT-4o: its score in the language as a share of its score in English,
                                averaged over AfroBench's tasks that were also run in English (TASKS)
  llm_afrobench_tasks_gemini    Gemini 1.5 Pro, the same

AfroBench prompted each model zero-shot with several prompts; the best prompt's score is kept for each
language, and for English. The results are CSV files in the AfroBench repository (pinned below); the
rows of one model's prompts sometimes carry numbered names (gpt-4o-2024-08-07 for its second prompt),
and some files repeat a language's column for a second dataset, of which the first is kept.
Translation scores in a script other than the language's main one are left out, as for the translation
services (mt_quality).

Run:  python -m ltdi.collectors afrobench
"""

from __future__ import annotations

import csv
import io
import urllib.parse

from ..crosswalk import to_ltdi
from ..http import fetch_text
from ..records import Record
from .mt_quality import _scores

REPO = "https://github.com/McGill-NLP/AfroBench"
COMMIT = "78aaa6e9794cf0a009be7ff451e5e204eb16bdd7"
FILE = "results/flores - en_xx 0-shot.csv"
URL = f"https://raw.githubusercontent.com/McGill-NLP/AfroBench/{COMMIT}/{urllib.parse.quote(FILE)}"
PAGE = f"{REPO}/blob/{COMMIT}/{urllib.parse.quote(FILE)}"
MODELS = {"gpt-4o-2024-08-06": ("llm_afrobench_gpt4o", "GPT-4o (2024-08)"),
          "gemini-1.5-pro-002": ("llm_afrobench_gemini", "Gemini 1.5 Pro")}
# Tasks run in English as well: topic classification, reading comprehension, knowledge, maths, intent
# detection and news topics. A share of English's score puts tasks of different difficulty on one scale.
TASKS = {"sib - 0-shot.csv": "SIB-200", "belebele - 0-shot.csv": "Belebele", "afrimmlu - 0-shot.csv": "AfriMMLU",
         "afrimgsm - 0-shot.csv": "AfriMGSM", "injongointent - 0-shot.csv": "Injongo intent",
         "masakhanews - 0-shot.csv": "MasakhaNEWS"}
TASK_MODELS = {"gpt-4o-2024-08": ("llm_afrobench_tasks_gpt4o", "GPT-4o (2024-08)"),
               "gemini": ("llm_afrobench_tasks_gemini", "Gemini 1.5 Pro")}
TASK_PAGE = f"{REPO}/tree/{COMMIT}/results"


def _task_scores(text: str) -> dict[str, dict[str, float]]:
    """{model key: {ISO 639-3 code or eng: best score over its prompts}} for one task's file."""
    rows = list(csv.reader(io.StringIO(text)))
    head = rows[0]
    first = {}
    for i, col in enumerate(head):
        if i >= 2 and col and col not in ("avg", "avg_score", "task") and col not in first:
            first[col] = i
    out: dict[str, dict[str, float]] = {}
    for r in rows[1:]:
        key = next((k for k in TASK_MODELS if r and r[0].lower().startswith(k)), None)
        if not key:
            continue
        best = out.setdefault(key, {})
        for col, i in first.items():
            if i < len(r) and r[i].strip():
                best[col] = max(float(r[i]), best.get(col, 0.0))
    return out


def tasks() -> list[Record]:
    shares: dict[str, dict[str, dict[str, float]]] = {}  # model key -> LTDI code -> task -> share of English, %
    for name, task in TASKS.items():
        url = f"https://raw.githubusercontent.com/McGill-NLP/AfroBench/{COMMIT}/results/{urllib.parse.quote(name)}"
        for key, scores in _task_scores(fetch_text(url)).items():
            eng = scores.get("eng")
            if not eng:
                continue
            for col, v in scores.items():
                code = to_ltdi(col)
                if col in ("eng", "fra", "por") or not code:
                    continue
                shares.setdefault(key, {}).setdefault(code, {})[task] = min(100.0, 100 * v / eng)
    out = []
    for key, (indicator, model) in TASK_MODELS.items():
        for code, by_task in sorted(shares.get(key, {}).items()):
            names = sorted(by_task)
            out.append(Record(code, indicator, round(sum(by_task.values()) / len(by_task), 1), "% of English",
                              f"AfroBench: {model} (2025)", TASK_PAGE,
                              note=f"Score as a share of the same model's score in English, averaged over "
                                   f"{len(names)} task{'s' if len(names) > 1 else ''} ({', '.join(names)}; best prompt each)"))
    return out


NOTE = ("Translation from English on FLORES-200 (chrF, best of three prompts): about 50 or more reads "
        "well, under 30 is often hard to use")


def collect() -> list[Record]:
    best: dict[str, dict[str, float]] = {}
    for r in csv.DictReader(io.StringIO(fetch_text(URL))):
        if r["model"] not in MODELS:
            continue
        scores = best.setdefault(r["model"], {})
        for col, v in r.items():
            if "_" in col and col != "avg_score" and v:
                scores[col] = max(float(v), scores.get(col, 0.0))
    out = []
    for model, (indicator, name) in MODELS.items():
        for code, v in sorted(_scores(best.get(model, {}).items()).items()):
            out.append(Record(code, indicator, v, "chrF", f"AfroBench: {name} (2025)", PAGE, note=NOTE))
    return out + tasks()
