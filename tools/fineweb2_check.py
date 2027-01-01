"""How much of each FineWeb-2 subset is in its own language, line by line.

FineWeb-2 files each document under the one language GlotLID gives the whole of it. For small languages
much of what's filed is a close or larger relative's (Indonesian under Betawi, Standard Arabic under the
spoken Arabics, Turkish under Gagauz). So for each subset this reads documents from up to five row groups
spread evenly through its files, splits them into lines, has GlotLID (v3) label each line of 40 characters
or more, and records the characters under each label:

    subset, documents checked, characters checked, labels (label:characters, largest first)

ltdi/collectors/fineweb2.py turns these into the share of the text in the language, and counts the subset's
words at that share, as HPLT's words, YODAS2's hours and OPUS's web-mined pairs are. The labels are kept
rather than the share, so which languages count as the same one can change without reading the text again.

    python tools/fineweb2_check.py model_v3.bin [subset ...]     (fasttext, pyarrow and requests needed)

Adds to data/fineweb2_lid.csv; subsets already there are skipped, so a run can be stopped and continued.
"""

from __future__ import annotations

import collections
import csv
import io
import random
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ltdi.collectors.fineweb2 import CHECKED, subsets  # noqa: E402

REPO = "HuggingFaceFW/fineweb-2"
REV = "main"
GROUPS, DOCS, LINES, MIN_LINE, MAX_LINE = 5, 60, 20, 40, 600
FIELDS = ["subset", "documents_checked", "characters_checked", "labels"]
BLOCK = 1 << 16


def get(url: str, **kw) -> requests.Response:
    for attempt in range(6):
        try:
            r = requests.get(url, timeout=60, **kw)
            if r.status_code < 400:
                return r
            if r.status_code == 404:
                break
        except requests.RequestException:
            pass
        time.sleep(3 * (attempt + 1))
    raise OSError(f"couldn't read {url}")


class Remote(io.RawIOBase):
    """A Hugging Face file read in ranges."""

    def __init__(self, path: str, size: int, repo: str = REPO):
        self.url = get(f"https://huggingface.co/datasets/{repo}/resolve/{REV}/{path}", allow_redirects=False).headers["Location"]
        self.size, self.pos, self.blocks = size, 0, {}

    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.pos

    def seek(self, offset, whence=0):
        self.pos = {0: 0, 1: self.pos, 2: self.size}[whence] + offset
        return self.pos

    def read(self, n=-1):
        end = self.size if n < 0 else min(self.pos + n, self.size)
        if end <= self.pos:
            return b""
        i, j = self.pos // BLOCK, (end - 1) // BLOCK
        if any(k not in self.blocks for k in range(i, j + 1)):
            data = get(self.url, headers={"Range": f"bytes={i * BLOCK}-{min((j + 1) * BLOCK, self.size) - 1}"}).content
            for k in range(i, j + 1):
                self.blocks[k] = data[(k - i) * BLOCK:(k - i + 1) * BLOCK]
        out = b"".join(self.blocks[k] for k in range(i, j + 1))[self.pos - i * BLOCK:end - i * BLOCK]
        self.pos = end
        return out

    def readinto(self, b):
        data = self.read(len(b))
        b[:len(data)] = data
        return len(data)


def files(subset: str) -> list[tuple[str, int]]:
    url, out = f"https://huggingface.co/api/datasets/{REPO}/tree/{REV}/data/{subset}/train?limit=1000", []
    while url:
        r = get(url)
        out += [(x["path"], x["size"]) for x in r.json() if x["type"] == "file"]
        url = r.links.get("next", {}).get("url")
    return sorted(out)


def sample(subset: str) -> list[str]:
    """Up to DOCS documents from each of GROUPS row groups, spread evenly through the subset's files."""
    import pyarrow.parquet as pq

    rng, fs, docs = random.Random(subset), files(subset), []
    spots = [(k + 0.5) / GROUPS for k in range(GROUPS)]  # how far through the files
    seen = set()
    for s in spots:
        i = int(s * len(fs))
        f = pq.ParquetFile(Remote(*fs[i]), pre_buffer=False)
        g = int((s * len(fs) - i) * f.metadata.num_row_groups)
        if (i, g) in seen:
            continue
        seen.add((i, g))
        t = f.read_row_group(g, columns=["text"], use_threads=False)["text"].to_pylist()
        docs += rng.sample(t, min(DOCS if len(fs) > 1 or f.metadata.num_row_groups >= GROUPS else DOCS * GROUPS, len(t)))
    return docs


def labels(lid, docs: list[str], subset: str) -> tuple[int, collections.Counter]:
    """Characters under each GlotLID label: a document's lines stand for its whole length (to 20,000)."""
    rng, out, chars = random.Random(subset), collections.Counter(), 0
    for d in docs:
        ls = [l.strip()[:MAX_LINE] for l in d.split("\n") if len(l.strip()) >= MIN_LINE]
        ls = rng.sample(ls, min(LINES, len(ls))) or [re.sub(r"\s+", " ", d)[:MAX_LINE]]
        found = collections.Counter()
        for line, lab in zip(ls, lid.predict(ls, k=1)[0]):
            found[lab[0].removeprefix("__label__")] += len(line)
        weight = min(len(d), 20000)
        chars += weight
        for lab, n in found.items():
            out[lab] += weight * n / sum(found.values())
    return chars, out


def main(model: str, only: list[str]) -> None:
    import fasttext

    lid = fasttext.load_model(model)
    done = set()
    if CHECKED.exists():
        with CHECKED.open(encoding="utf-8") as f:
            done = {r["subset"] for r in csv.DictReader(f)}
    todo = [s for s in (only or subsets()) if s not in done]
    print(f"{len(todo)} subsets to check, {len(done)} already there", flush=True)

    def one(s):
        try:
            return s, sample(s)
        except Exception as e:  # noqa: BLE001 (left for the next run)
            return s, e

    with CHECKED.open("a", encoding="utf-8", newline="") as f, ThreadPoolExecutor(12) as ex:
        w = csv.DictWriter(f, FIELDS, lineterminator="\n")
        if not done:
            w.writeheader()
        for a in range(0, len(todo), 36):  # in batches, so few documents are held at a time
            for s, docs in ex.map(one, todo[a:a + 36]):
                if isinstance(docs, Exception) or not docs:
                    print(f"{s}: {docs!r}"[:200], flush=True)
                    continue
                chars, found = labels(lid, docs, s)
                top = found.most_common(12)
                w.writerow({"subset": s, "documents_checked": len(docs), "characters_checked": chars,
                            "labels": " ".join(f"{lab}:{n:.0f}" for lab, n in top)})
                print(f"{s} {len(docs)} " + ", ".join(f"{lab} {n / chars:.0%}" for lab, n in top[:4]), flush=True)
            f.flush()


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
