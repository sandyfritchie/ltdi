"""Models on the Hugging Face Hub made for each language: a demand signal, since a fine-tuned model
with downloads is evidence of builders already at work.

  hf_models            public models tagged with the language and with at most FOCUSED languages in
                       all, downloaded at least MIN_DOWNLOADS times in the last 30 days
  hf_model_downloads   those models' downloads in the last 30 days, summed

Massively multilingual models (Whisper, NLLB, embedding models tagged with a hundred languages) are
left out: they're counted once for every language they tag, whatever they do for each, and the
open-model indicators already record the ones that matter.

For each language tag found on the Hub's datasets (hf_hub's listing), reads the models with that tag,
most downloaded first, until downloads fall below MIN_DOWNLOADS (at most PAGES pages of 1,000). Tags
that resolve to the same LTDI language are combined, each model counting once. Since only the most
downloaded 3,000 models per tag are read, the largest languages (English, Chinese) are undercounted;
the measure is for telling small languages apart. Results are cached
per tag in .cache/hf_model_tags.json, so an interrupted run resumes; used until --refresh or older than --max-age days.

Run:  python -m ltdi.collectors hf_models   (needs huggingface.co; takes about half an hour)
"""

from __future__ import annotations

import datetime as dt
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict

from .. import CACHE, http
from ..crosswalk import to_ltdi
from ..http import request
from ..records import Record
from ._common import ltdi_codes
from .hf_hub import listing

API = "https://huggingface.co/api/models"
CACHED = CACHE / "hf_model_tags.json"
FOCUSED = 5
MIN_DOWNLOADS = 10
PAGES = 3
SOURCE = "Hugging Face Hub"


def _get(url: str):
    body, headers = request(url, timeout=120)  # retries rate limits and dropped connections
    left = re.search(r"r=(\d+);t=(\d+)", headers.get("RateLimit", ""))
    if left and int(left.group(1)) < 5:  # wait out the window rather than hit 429
        time.sleep(int(left.group(2)) + 1)
    return json.loads(body), headers


def _card_langs(m: dict) -> list[str]:
    """Language tags declared in the model card's YAML frontmatter (not framework/task tags)."""
    raw = (m.get("cardData") or {}).get("language")
    if isinstance(raw, str):
        return [raw]
    if isinstance(raw, list):
        return [x for x in raw if isinstance(x, str)]
    return []


def models_for(tag: str) -> list[list]:
    """[[model id, downloads], ...] for models declaring `tag` as a language in cardData.language
    and with at most FOCUSED languages in all, down to MIN_DOWNLOADS (multilingual models and
    non-language framework/architecture tags like vit, jax, moe, act, trl, llm, tts are dropped)."""
    q = urllib.parse.urlencode({"filter": tag, "sort": "downloads", "direction": "-1", "limit": "1000"})
    url, out = f"{API}?{q}&expand[]=downloads&expand[]=cardData", []
    want = tag.lower()
    for _ in range(PAGES):
        rows, headers = _get(url)
        for m in rows:
            if (m.get("downloads") or 0) < MIN_DOWNLOADS:
                return out
            card_langs = _card_langs(m)
            if want not in {t.lower() for t in card_langs}:
                continue
            langs = {to_ltdi(t) for t in card_langs} - {None}
            if 1 <= len(langs) <= FOCUSED:
                out.append([m["id"], m.get("downloads") or 0])
        nxt = re.search(r'<([^>]+)>;\s*rel="next"', headers.get("Link", ""))
        if not nxt or len(rows) < 1000:
            break
        url = nxt.group(1)
    return out


def _tags_by_lang() -> dict[str, set[str]]:
    import csv
    from .. import DATA
    tags_by_lang: dict[str, set[str]] = defaultdict(set)
    hub_csv = DATA / "records" / "hf_hub.csv"
    if http.cache_fresh(CACHE / "hf_datasets.json") or not hub_csv.exists():
        for labels in listing().values():
            for t in labels:
                if (c := to_ltdi(t)):
                    tags_by_lang[c].add(t)
        return tags_by_lang
    for path in (hub_csv, DATA / "records" / "hf_models.csv"):
        if not path.exists():
            continue
        with path.open(encoding="utf-8") as f:
            for r in csv.DictReader(f):
                note = r.get("note") or ""
                if not note.startswith("Tags: "):
                    continue
                for t in note.removeprefix("Tags: ").split(","):
                    t = t.strip()
                    if t and (c := to_ltdi(t)):
                        tags_by_lang[c].add(t)
    return tags_by_lang


def collect() -> list[Record]:
    tags_by_lang = _tags_by_lang()
    all_tags = {t for ts in tags_by_lang.values() for t in ts}
    cache = json.loads(CACHED.read_text(encoding="utf-8")) if http.cache_fresh(CACHED) else {}  # --refresh, --max-age
    todo = sorted(all_tags - set(cache))
    CACHE.mkdir(parents=True, exist_ok=True)

    def save():  # write then rename, so an interrupted run never leaves a broken cache
        tmp = CACHED.with_suffix(".tmp")
        tmp.write_text(json.dumps(cache), encoding="utf-8")
        tmp.replace(CACHED)
    from concurrent.futures import ThreadPoolExecutor, as_completed
    with ThreadPoolExecutor(max_workers=5) as pool:
        jobs = {pool.submit(models_for, t): t for t in todo}
        for i, job in enumerate(as_completed(jobs)):
            cache[jobs[job]] = job.result()
            if i % 200 == 0 or i == len(todo) - 1:
                save()
                print(f"  {i + 1:,} of {len(todo):,} tags", flush=True)
    http.note(API, f"{len(cache)} language tags", dt.date.today().isoformat())
    out = []
    codes = set(ltdi_codes())
    for code in sorted(codes):
        seen: dict[str, int] = {}
        for t in tags_by_lang.get(code, ()):
            for mid, downloads in cache.get(t, []):
                seen[mid] = downloads
        if not seen:
            continue
        note = f"Tags: {', '.join(sorted(tags_by_lang[code]))}"
        url = f"https://huggingface.co/models?language={sorted(tags_by_lang[code])[0]}&sort=downloads"
        out.append(Record(code, "hf_models", len(seen), "models", SOURCE, url, note=note))
        out.append(Record(code, "hf_model_downloads", sum(seen.values()), "downloads in 30 days", SOURCE, url, note=note))
    return out
