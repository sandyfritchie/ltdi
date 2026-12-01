"""NLLB-200's languages, read from the FLORES-200 language list.

NLLB-200 was trained and evaluated on exactly the FLORES-200 languages. The evaluation set itself is
counted from FLORES+, its maintained continuation (flores_plus.py).
"""

from __future__ import annotations

import re

from ..http import fetch_text
from ..records import Record
from . import present
from ._common import presence

URL = "https://raw.githubusercontent.com/facebookresearch/flores/a6c830c6e1051fb4ac1a44b32358f00463f332bd/flores200/README.md"


def collect() -> list[Record]:
    codes = re.findall(r"\|\s*([a-z]{3}_[A-Z][a-z]{3})\s*$", fetch_text(URL), flags=re.M)
    have = present(codes)
    return presence("mt_open_nllb", have, "NLLB-200 (via FLORES-200 list)", URL)
