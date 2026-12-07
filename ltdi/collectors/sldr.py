"""SIL's locale data (SLDR, the SIL Locale Data Repository): whether SIL has a locale with the language's
character set, for languages CLDR doesn't cover. Keyman and other SIL tools build on it.

SLDR (github.com/silnrsi/sldr, MIT licence) holds an LDML file per locale; one counts when it records the
language's exemplar characters, the least a locale needs to be useful. From a pinned commit.

  python -m ltdi.collectors sldr   -> data/records/sldr.csv
"""

from __future__ import annotations

from ..crosswalk import to_ltdi
from ..records import Record
from ._common import ltdi_codes
from .fonts import _clone

REPO = "silnrsi/sldr"
COMMIT = "6ce8c0702dc61f395ada7a0dd098d420e59ec07d"  # 3 November 2026
PAGE = f"https://github.com/{REPO}/blob/{COMMIT}/sldr/{{}}/{{}}.xml"


def collect() -> list[Record]:
    root = _clone(REPO, COMMIT, f"sldr-{COMMIT[:12]}", sparse="sldr/") / "sldr"
    best: dict[str, str] = {}
    for f in sorted(root.glob("*/*.xml")):
        loc = f.stem
        code = to_ltdi(loc)  # the whole locale: pa_Arab is Shahmukhi Punjabi, az_Arab South Azerbaijani
        if not code or "exemplarCharacters" not in f.read_text(encoding="utf-8", errors="replace"):
            continue
        if code not in best or len(loc) < len(best[code]):  # the plainest locale: kab before kab_Tfng
            best[code] = loc
    return [Record(code, "sldr_locale", 1 if code in best else 0, "bool", "SIL Locale Data Repository (SLDR)",
                   PAGE.format(best[code][0], best[code]) if code in best else f"https://github.com/{REPO}",
                   note=f"SLDR locale {best[code]}, with its character set" if code in best else "No SLDR locale with a character set")
            for code in ltdi_codes()]
