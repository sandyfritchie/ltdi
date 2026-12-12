"""Token cost: how many tokens a language model's tokenizer spends on a text in the language, as a multiple
of what it spends on the same text in English. A higher number means each request costs more, fits less in
a model's context window, and is slower to generate. Shown on the language page, not scored.

  token_ratio   the median, across open models' tokenizers, of tokens in the language / tokens in English

Counted by tools/token_counts.py, run on GitHub (.github/workflows/token-counts.yml, as Hugging Face can't be
reached from here), whose output is saved as data/token_counts.tsv:

  - FLORES+ dev (997 sentences, the same in every language), at the commit flores_plus.py pins; or, for a
    language without it, the Universal Declaration of Human Rights from the UDHR in XML project, stage 4
    texts, counted on the articles the translation shares with English (at least 10 of the 30).
  - The tokenizers of open models: GPT-OSS (o200k), Qwen3, DeepSeek-V3, Mistral NeMo (Tekken) and Phi-4/OLMo 2,
    which use the same tokenizer (cl100k) and count once. o200k matches Ndimi's "Every Language Counts"
    (Lao 8.26×, Amharic 5.91× against their 5.88×).

Where several texts map to one language, the UDHR text is the one the language page shows (udhr.py), and
otherwise the one kept is in the language's main script, then the language itself rather than a variety of
it, then the first by label.

Run:  python -m ltdi.collectors tokens
"""

from __future__ import annotations

import csv
import json
import statistics

from .. import DATA
from ..crosswalk import to_ltdi
from ..records import Record, write_parts
from .flores_plus import URL as FLORES_URL

COUNTS = DATA / "token_counts.tsv"
UDHR_URL = "https://github.com/eric-muller/udhr"
# tokenizer in the counts -> its name on the site; None: not in the median
TOKENIZERS = {"o200k": "GPT-OSS (o200k)", "qwen3": "Qwen3", "deepseek-v3": "DeepSeek-V3", "mistral-tekken": "Mistral NeMo (Tekken)",
              "phi-4": "Phi-4 and OLMo 2 (cl100k)", "olmo-2": None}
URLS = {"o200k": "https://huggingface.co/openai/gpt-oss-20b", "qwen3": "https://huggingface.co/Qwen/Qwen3-8B", "deepseek-v3": "https://huggingface.co/deepseek-ai/DeepSeek-V3",
        "mistral-tekken": "https://huggingface.co/mistralai/Mistral-Nemo-Instruct-2407",
        "phi-4": "https://huggingface.co/microsoft/phi-4"}


def read() -> dict[tuple[str, str], dict[str, float]]:
    """{(source, label): {tokenizer: tokens / English tokens}}"""
    out: dict[tuple[str, str], dict[str, float]] = {}
    with COUNTS.open(encoding="utf-8") as f:
        for source, label, tok, n, eng, _units in csv.reader(f, delimiter="\t"):
            if int(eng):
                out.setdefault((source, label), {})[tok] = int(n) / int(eng)
    return out


def candidates(langs: dict) -> dict[str, list[tuple]]:
    """{LTDI code: [(rank, source, label, ratios)]}, best first."""
    shown: dict[str, str] = {}  # the UDHR text on each language's page, in its main script
    with (DATA / "udhr_article1.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            shown.setdefault(r["language"], r["f"])
    out: dict[str, list] = {}
    for (source, label), ratios in read().items():
        if source == "flores":
            iso, script = label.split("_")[:2]
            code = to_ltdi(iso)
        else:
            iso, bcp47, script, key, stage = label.split("|")
            if stage != "4":
                continue
            code = to_ltdi(iso) or to_ltdi(bcp47)
        if code not in langs or code == "en":
            continue
        scripts = [s.lower() for s in langs[code].get("scripts") or []]
        main = (scripts or [""])[0]
        rank = (source != "flores", source == "udhr" and key != shown.get(code, key),
                script.lower() != main and not (script.lower() == "hani" and main in ("hans", "hant")),
                iso != (langs[code].get("iso_639_3") or code), label)
        out.setdefault(code, []).append((rank, source, label, ratios))
    return {c: sorted(v) for c, v in out.items()}


def collect() -> list[Record]:
    langs = {l["code"]: l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}
    records, parts = [], []
    for code, found in sorted(candidates(langs).items()):
        _, source, label, ratios = found[0]
        used = {t: r for t, r in ratios.items() if TOKENIZERS.get(t)}
        if len(used) < len([t for t in TOKENIZERS.values() if t]):
            continue
        text = "FLORES+" if source == "flores" else "UDHR"
        url = FLORES_URL if source == "flores" else UDHR_URL
        value = round(statistics.median(used.values()), 2)
        records.append(Record(code, "token_ratio", value, "× English", text, url, method="download",
                              note=f"median of {len(used)} open tokenizers, on the {text} text"))
        parts += [(code, "token_ratio", TOKENIZERS[t], round(r, 2), "× English", URLS[t], "") for t, r in used.items()]
    write_parts("tokens", parts)
    return records
