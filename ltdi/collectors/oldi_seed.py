"""OLDI-Seed: the Open Language Data Initiative's continuation of NLLB-Seed, about 6,000 English Wikipedia
sentences professionally translated, as training data for translation.

Read from the dataset's file list on Hugging Face at a pinned commit (one file per language and script in
seed/; no contents downloaded). Shown, not scored.
"""

from __future__ import annotations

from ..http import fetch_json
from ..records import Record
from . import present
from ._common import presence
from .flores_plus import labels

COMMIT = "ba216439cfc272bbc940c5ab1cec5556937604a3"  # 23 Oct 2026
API = "https://huggingface.co/api/datasets/openlanguagedata/oldi_seed/tree/" + COMMIT + "/seed"
URL = "https://huggingface.co/datasets/openlanguagedata/oldi_seed/tree/" + COMMIT


def collect() -> list[Record]:
    names = [f["path"] for f in fetch_json(API) if f.get("type") == "file"]
    return presence("oldi_seed", present(labels(names)) - {"en"}, "OLDI-Seed", URL)
