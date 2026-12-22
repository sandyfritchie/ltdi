"""Hours of recorded speech without transcripts per language, from MMS ulab v2 (8,900 hours in about 4,000
languages; huggingface.co/datasets/espnet/mms_ulab_v2, CC BY-NC-SA 4.0).

That dataset records neither a recording's length nor its speech, so this reads the copy cut into
stretches of speech (coml/mmsulab), which gives each stretch's language and length beside its audio: only
those columns are read, not the audio. Hugging Face limits requests to its own addresses, so each file's is
asked for once and the rest is read from the storage it points to. Its three splits together are the whole collection.

    python tools/untranscribed_speech.py    (needs huggingface.co; pip install pyarrow requests)

writes config/untranscribed_speech.csv (ISO 639-3 code, recordings, hours of speech), which the
collector of the same name reads. The dataset isn't updated, so it's run by hand.
"""

from __future__ import annotations

import csv
import io
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HF = "https://huggingface.co"
REPO = "datasets/coml/mmsulab"
RATE = 16_000  # samples a second
BLOCK = 1 << 16
OUT = Path(__file__).resolve().parent.parent / "config" / "untranscribed_speech.csv"
LOCAL = threading.local()


def session():
    import requests
    if not hasattr(LOCAL, "s"):
        LOCAL.s = requests.Session()
        LOCAL.s.headers["User-Agent"] = "ltdi-collector/0.1 (+https://github.com/sandyfritchie/ltdi)"
    return LOCAL.s


class Remote(io.RawIOBase):
    """A file read a block at a time from the storage its Hugging Face address redirects to."""

    def __init__(self, path: str, size: int):
        r = session().get(f"{HF}/{REPO}/resolve/main/{path}", allow_redirects=False, timeout=60)
        r.raise_for_status()
        self.url, self.size, self.pos, self.blocks = r.headers["Location"], size, 0, {}

    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.pos

    def seek(self, n, whence=0):
        self.pos = n + (0, self.pos, self.size)[whence]
        return self.pos

    def read(self, n=-1):
        end = self.size if n is None or n < 0 else min(self.size, self.pos + n)
        out = b"".join(self.block(b) for b in range(self.pos // BLOCK, -(-end // BLOCK)))
        start = self.pos % BLOCK
        out, self.pos = out[start:start + end - self.pos], end
        return out

    def block(self, b: int) -> bytes:
        if b not in self.blocks:
            r = session().get(self.url, headers={"Range": f"bytes={b * BLOCK}-{min(self.size, (b + 1) * BLOCK) - 1}"}, timeout=60)
            if r.status_code != 206:
                raise OSError(f"HTTP {r.status_code}")
            self.blocks[b] = r.content
        return self.blocks[b]


def files() -> list[tuple[str, int]]:
    out, url = [], f"{HF}/api/{REPO}/tree/main/data?recursive=true"
    while url:
        r = session().get(url, timeout=60)
        r.raise_for_status()
        out += [(f["path"], f["size"]) for f in r.json() if f["path"].endswith(".parquet")]
        url = r.links.get("next", {}).get("url")
    return out


def read(path: str, size: int) -> tuple[dict[str, int], dict[str, set[str]]]:
    import pyarrow.parquet as pq
    for attempt in range(8):
        try:
            t = pq.ParquetFile(Remote(path, size), pre_buffer=False).read(columns=["iso3", "orig_id", "num_samples"])
            break
        except Exception as e:  # noqa: BLE001  (rate limits and dropped connections)
            if attempt == 7:
                raise
            print(f"  {path}: {e!r:.120}, trying again", flush=True)
            time.sleep(15 * (attempt + 1))
    samples, ids = defaultdict(int), defaultdict(set)
    for iso, rec, n in zip(*(t.column(c).to_pylist() for c in ("iso3", "orig_id", "num_samples"))):
        samples[iso] += n
        ids[iso].add(rec)
    return samples, ids


def main() -> None:
    fs = files()
    print(len(fs), "files", flush=True)
    samples, ids = defaultdict(int), defaultdict(set)
    with ThreadPoolExecutor(8) as pool:
        for i, (s, r) in enumerate(pool.map(lambda f: read(*f), fs), 1):
            for iso, n in s.items():
                samples[iso] += n
                ids[iso] |= r[iso]
            if i % 100 == 0:
                print(i, "read", flush=True)
    with open(OUT, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["iso_639_3", "recordings", "hours"])
        for iso in sorted(samples):
            w.writerow([iso, len(ids[iso]), round(samples[iso] / RATE / 3600, 3)])
    print(f"{len(samples)} languages, {sum(samples.values()) / RATE / 3600:,.0f} hours")


if __name__ == "__main__":
    main()
