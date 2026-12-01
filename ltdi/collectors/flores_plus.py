"""FLORES+: the Open Language Data Initiative's continuation of FLORES-200, with languages added since.

Read from the dataset's file list on Hugging Face at a pinned commit (one file per language and script in
each of its two splits, dev and devtest; no contents downloaded). A language counts if it has either split.
Names carry an ISO 639-3 code and a script, sometimes with a Glottocode or region after them
(apc_Arab_nort3139, nya_Latn_MZ), which are read as the language itself.

Shown on the Plan tab for speech: whether a language has the sentences FLEURS speakers read aloud.
"""

from __future__ import annotations

from ..http import fetch_json
from ..records import Record
from . import present
from ._common import presence

COMMIT = "286d1e920e5ad8cf3a5bbbb5baac111d13d082de"  # 22 Nov 2026
API = "https://huggingface.co/api/datasets/openlanguagedata/flores_plus/tree/" + COMMIT + "/{split}"
URL = "https://huggingface.co/datasets/openlanguagedata/flores_plus/tree/" + COMMIT


def labels(names) -> list[str]:
    """'apc_Arab_nort3139.jsonl' -> 'apc_Arab'."""
    return ["_".join(n.rsplit("/", 1)[-1].removesuffix(".jsonl").split("_")[:2]) for n in names if n.endswith(".jsonl")]


def collect() -> list[Record]:
    names = [f["path"] for split in ("dev", "devtest") for f in fetch_json(API.format(split=split)) if f.get("type") == "file"]
    return presence("flores_plus", present(labels(names)), "FLORES+", URL)
