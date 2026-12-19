"""Language Technology Development Index."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "config"
# LTDI_DATA points scoring at another copy of data/ (tools/edition_diff.py scores an earlier
# edition's records with the current method this way)
DATA = Path(os.environ["LTDI_DATA"]) if os.environ.get("LTDI_DATA") else ROOT / "data"
CACHE = ROOT / ".cache"


def read_csv(path: Path, comments: bool = False, **kw) -> list[dict]:
    """A CSV file's rows, as dicts. comments: leave out lines that start with #. kw: csv.DictReader's own (delimiter)."""
    import csv
    with Path(path).open(encoding="utf-8") as f:
        return list(csv.DictReader((x for x in f if not x.startswith("#")) if comments else f, **kw))
