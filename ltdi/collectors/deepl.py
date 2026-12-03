"""DeepL: languages available for text translation, and how many features each has.

DeepL's docs generate their language table from the API into a JSX snippet in
github.com/DeepLcom/api-docs, which is easier to parse than the rendered page.
Feature depth counts glossaries, translation memory, style rules and text
improvement (DeepL Write) for each language. DeepL Write's languages (text
improvement) also count as a spelling and grammar service, proof_deepl.
"""

from __future__ import annotations

import re
from collections import defaultdict

from ..crosswalk import to_ltdi
from ..http import fetch_text
from ..records import Record
from ._common import ltdi_codes

URL = "https://raw.githubusercontent.com/DeepLcom/api-docs/4efb269d9fb1b7defc3c16c5163c6ec01851552c/snippets/language-table.jsx"
FEATURES = ["glossaries", "translationMemory", "styleRules", "textImprovement"]


def collect() -> list[Record]:
    src = fetch_text(URL)
    has: set[str] = set()
    feats: dict[str, set[str]] = defaultdict(set)
    for entry in re.findall(r"\{\s*code:\s*'[^']+'[^}]*\}", src):
        code = to_ltdi(re.search(r"code:\s*'([^']+)'", entry).group(1).lower())
        if not code or not re.search(r"translation:\s*true", entry):
            continue
        has.add(code)
        for f in FEATURES:
            if re.search(rf"{f}:\s*true", entry):
                feats[code].add(f)
    write = {c for c, f in feats.items() if "textImprovement" in f}
    out = []
    for code in ltdi_codes():
        out.append(Record(code, "mt_deepl", 1 if code in has else 0, "bool", "DeepL", URL))
        f = sorted(feats.get(code, set()))
        out.append(Record(code, "mt_deepl_features", len(f), "features of 4", "DeepL language features", URL,
                          note=("Has: " + ", ".join(f)) if f else "None of the four"))
        out.append(Record(code, "proof_deepl", 1 if code in write else 0, "bool", "DeepL Write", URL))
    return out
