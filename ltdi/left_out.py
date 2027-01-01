"""Names left out of other names, varieties and search because the community they describe rejects them as
slurs or insults (config/names_left_out.csv: a language, or * for any; the words, with | between spellings;
a word to use in their place in a variety's name, where there is one; and why)."""

from __future__ import annotations

import re
from functools import lru_cache

from . import CONFIG, read_csv


@lru_cache(maxsize=1)
def _rules() -> dict[str, list[tuple[re.Pattern, str]]]:
    out: dict[str, list[tuple[re.Pattern, str]]] = {}
    for r in read_csv(CONFIG / "names_left_out.csv"):
        out.setdefault(r["language"], []).append((re.compile(rf"(?<!\w)(?:{r['name']})(?!\w)", re.I), r["instead"]))
    return out


def left_out(name: str, *codes: str) -> bool:
    """Whether a name, for a language known by these codes, holds one of the words."""
    return any(p.search(name) for c in ("*", *codes) for p, _ in _rules().get(c, ()))


def instead(name: str, *codes: str) -> str:
    """The name with the word to use in place of one left out (Chimane for Chimané); empty where none is given."""
    for c in codes:
        for p, word in _rules().get(c, ()):
            if word and p.search(name):
                return p.sub(word, name)
    return ""


def without(name: str, *codes: str) -> str:
    """A variety's name without them: "Selangor Sakai" is Selangor, "Nawar (Jordan)" Jordan, "Sea Lappish" Sea
    Sami; empty where nothing else is left."""
    for c in ("*", *codes):
        for p, instead in _rules().get(c, ()):
            name = p.sub(instead, name)
    name = re.sub(r"\s+", " ", name).strip(" -,:;")
    name = re.sub(r"^(of|from|in)\s+", "", name, flags=re.I)
    return name[1:-1] if re.fullmatch(r"\([^()]*\)", name) else name
