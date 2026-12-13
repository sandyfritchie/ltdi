"""Where a language page's data tiles link: a page where the data can be seen or downloaded, rather than the
file or API answer a count was read from (which the page's Sources section and the records keep).

  OPUS          the corpus's page for the language pair, with its downloads (opus.nlpl.eu/datasets/<corpus>)
  FineWeb-2     the Hugging Face viewer on the language's largest subset
  MADLAD-400    the language's folder of files on Hugging Face
  SMOL/GATITOS  the Hugging Face viewer on the language's largest file of the subset
  UD            the treebank's documentation page on universaldependencies.org, with its statistics and downloads
"""

from __future__ import annotations

import csv
from functools import cache

from . import CONFIG

OPUS = "https://opus.nlpl.eu"


def opus_pair(label: str) -> tuple[str, str]:
    """OPUS names a pair with its two codes in alphabetical order."""
    a, b = sorted(["en", label])
    return a, b


def opus_corpus(corpus: str, label: str) -> str:
    a, b = opus_pair(label)
    return f"{OPUS}/datasets/{corpus}?pair={a}&{b}"


def opus_search(label: str) -> str:
    a, b = opus_pair(label)
    return f"{OPUS}/corpora-search/{a}&{b}"


def fineweb2(subset: str) -> str:
    return f"https://huggingface.co/datasets/HuggingFaceFW/fineweb-2/viewer/{subset}/train"


def madlad(label: str) -> str:
    return f"https://huggingface.co/datasets/allenai/MADLAD-400/tree/main/data/{label}"


@cache
def _largest(path: str, key: str, label: str, size: str) -> dict:
    """{key: label of the row with the largest size} from a config CSV (# comments skipped)."""
    best: dict[str, tuple[float, str]] = {}
    p = CONFIG / path
    if not p.exists():
        return {}
    with p.open(encoding="utf-8") as f:
        for r in csv.DictReader(l for l in f if not l.startswith("#")):
            k, n = tuple(r[c] for c in key.split("+")), float(r[size] or 0)
            if k not in best or n > best[k][0]:
                best[k] = (n, r[label])
    return {k: v for k, (_, v) in best.items()}


def madlad_label(code: str) -> str | None:
    return _largest("madlad_words.csv", "language", "label", "words").get((code,))


def smol(code: str, subset: str) -> str:
    """The viewer on the subset's largest file for the language: config 'gatitos__en_br' for gatitos/en_br.jsonl."""
    f = _largest("smol_counts.csv", "language+subset", "file", "pairs").get((code, subset))
    if not f:
        return "https://huggingface.co/datasets/google/smol"
    return f"https://huggingface.co/datasets/google/smol/viewer/{f.removesuffix('.jsonl').replace('/', '__')}"


def ud_treebank(lang_code: str, repo: str) -> str:
    """UD_Breton-KEB with UD's code br -> universaldependencies.org/treebanks/br_keb/index.html"""
    name = repo.removeprefix("UD_").rsplit("-", 1)[1].lower()
    return f"https://universaldependencies.org/treebanks/{lang_code}_{name}/index.html"
