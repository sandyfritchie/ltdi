"""Recorded speech without transcripts, from MMS ulab v2: 8,900 hours in about 4,000 languages.

  untranscribed_hours   hours of speech in the language's recordings

Counted by tools/untranscribed_speech.py into config/untranscribed_speech.csv, since the audio is too large to
read here. Not scored: speech recognition and synthesis need transcripts. It orders the languages the score's
floor puts level (config/methodology.toml, traces).
"""

from __future__ import annotations

import csv
from collections import defaultdict

from .. import CONFIG
from ..crosswalk import to_ltdi
from ..http import note
from ..records import Record

COUNTS = CONFIG / "untranscribed_speech.csv"
URL = "https://huggingface.co/datasets/espnet/mms_ulab_v2"
COUNTED = "2026-12-22"  # the day tools/untranscribed_speech.py ran


def collect() -> list[Record]:
    hours, recordings = defaultdict(float), defaultdict(int)
    with open(COUNTS, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            code = to_ltdi(r["iso_639_3"])
            if code:
                hours[code] += float(r["hours"])
                recordings[code] += int(r["recordings"])
    note(URL, "", COUNTED)
    return [Record(code, "untranscribed_hours", round(h, 2), "hours", "MMS ulab v2", URL, method="counted",
                   note=f"{recordings[code]:,} {'recording' if recordings[code] == 1 else 'recordings'}")
            for code, h in sorted(hours.items()) if h >= 0.005]
