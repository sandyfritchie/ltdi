"""Small cached HTTP helper so collectors don't refetch on every run.

Each cached body has a <key>.meta file beside it: the URL, the day its bytes were downloaded and
their SHA-256. A record's "retrieved" date is the download day of the oldest bytes its collector used
(records.Record's default, via oldest_fetch), not the day the collector ran, so re-running on cached
bytes doesn't make old data look new. Bodies cached before .meta files existed take their file's
modification day.

LTDI_REFRESH=1 (or python -m ltdi.collectors --refresh) downloads everything again;
LTDI_MAX_CACHE_DAYS=N (--max-age N) re-downloads anything cached more than N days ago.

Every request goes through request(): it retries what's usually passing (rate limits, server errors,
timeouts, dropped connections, a body cut short) with growing waits, honouring Retry-After, and gives
up with an error that names the URL. Collectors that page (Hugging Face) use it directly; those that
stream a large body (PanLex, the OPUS language check's model) use stream(), which starts the whole read
again when the connection drops partway. Cached bodies are written to a temporary file first, so an
interrupted run can't leave a truncated one behind."""

from __future__ import annotations

import datetime as dt
import hashlib
import http.client
import json
import os
import socket
import ssl
import threading
import time
import urllib.error
import urllib.request

from . import CACHE

USER_AGENT = "ltdi-collector/0.1 (+https://github.com/sandyfritchie/ltdi)"
RETRY_STATUS = {408, 425, 429, 500, 502, 503, 504}  # worth asking again
TRIES = 6
MAX_WAIT = 120  # seconds, for any one wait


class FetchError(RuntimeError):
    """A request that failed for good: the URL, how many tries and the last error; code is the HTTP status
    (404, say), or None when the connection itself failed."""

    def __init__(self, message: str, code: int | None = None):
        super().__init__(message)
        self.code = code


def _wait(attempt: int, err: Exception | None) -> float:
    after = 0
    if isinstance(err, urllib.error.HTTPError) and err.headers is not None:
        try:
            after = max(0, int(err.headers.get("Retry-After") or 0))
        except ValueError:  # an HTTP date; the backoff will do
            after = 0
    return min(after or 5 * 2 ** attempt, MAX_WAIT)


# Worth trying again: a dropped or reset connection, a body cut short, a timeout, a TLS hiccup
TRANSIENT = (urllib.error.URLError, http.client.HTTPException, ConnectionError, socket.timeout, TimeoutError, ssl.SSLError)


def request(url: str, *, method: str = "GET", headers: dict | None = None, timeout: float = 60,
            read: bool = True, tries: int = TRIES):
    """(body, headers) for url, or the open response when read=False (to stream it; the caller closes it).
    Rate limits, server errors and dropped connections are retried; other HTTP errors (404, 403) aren't."""
    req = urllib.request.Request(url, method=method, headers={"User-Agent": USER_AGENT, **(headers or {})})
    for attempt in range(tries):
        try:
            resp = urllib.request.urlopen(req, timeout=timeout)
            if not read:
                return resp
            with resp:
                return resp.read(), resp.headers
        except urllib.error.HTTPError as e:
            e.close()
            if e.code not in RETRY_STATUS or attempt == tries - 1:
                raise FetchError(f"{method} {url}: HTTP {e.code} after {attempt + 1} tries", e.code) from e
            err = e
        except TRANSIENT as e:
            if attempt == tries - 1:
                raise FetchError(f"{method} {url}: {e} after {attempt + 1} tries") from e
            err = e
        time.sleep(_wait(attempt, err))
    raise FetchError(f"{method} {url}: no tries")


def stream(url: str, consume, *, timeout: float = 300, tries: int = TRIES, **kw):
    """consume(response) for url's body read as it arrives; when the connection drops partway (a reset,
    a body cut short), the whole read starts again, up to tries times. consume must start afresh each time."""
    for attempt in range(tries):
        try:
            with request(url, timeout=timeout, read=False, tries=tries, **kw) as r:
                return consume(r)
        except TRANSIENT as e:
            if attempt == tries - 1:
                raise FetchError(f"GET {url}: {e} partway through, after {attempt + 1} tries") from e
            time.sleep(_wait(attempt, e))
    raise FetchError(f"GET {url}: no tries")

# What this run has used since the last reset(): url -> (sha256, download day); collectors that fetch in
# parallel write it from several threads
USED: dict[str, tuple[str, str]] = {}
_USED_LOCK = threading.Lock()


def _used(url: str, sha: str, day: str) -> None:
    with _USED_LOCK:
        USED[url] = (sha, day)


def reset() -> None:
    """Start tracking afresh (the collectors runner calls this before each collector)."""
    USED.clear()


def note(url: str, sha: str, day: str) -> None:
    """Record bytes used that didn't come through fetch (a git clone, say): its commit or hash and day."""
    _used(url, sha, day)


def oldest_fetch() -> str | None:
    """The download day of the oldest bytes used since reset(), or None if nothing was fetched."""
    return min((d for _, d in USED.values()), default=None)


def _meta(path) -> dict | None:
    m = path.with_name(path.name + ".meta")
    if m.exists():
        return json.loads(m.read_text(encoding="utf-8"))
    return None


def _write_meta(path, url: str, body: bytes, day: str) -> dict:
    meta = {"url": url, "fetched": day, "sha256": hashlib.sha256(body).hexdigest()}
    m = path.with_name(path.name + ".meta")
    tmp = m.with_name(f"{m.name}.{os.getpid()}.{threading.get_ident()}.part")  # never half a file under the real name
    tmp.write_text(json.dumps(meta) + "\n", encoding="utf-8")
    tmp.replace(m)
    return meta


def cache_fresh(path) -> bool:
    """Whether a collector's own cache file can be used, by the same rules as fetch(): not with --refresh,
    nor when older than --max-age days."""
    if not path.exists() or os.environ.get("LTDI_REFRESH") == "1":
        return False
    max_days = os.environ.get("LTDI_MAX_CACHE_DAYS")
    age = (dt.date.today() - dt.date.fromtimestamp(path.stat().st_mtime)).days
    return not max_days or age <= int(max_days)


def fetch(url: str, *, cache: bool = True) -> bytes:
    key = hashlib.sha256(url.encode()).hexdigest()[:24]
    path = CACHE / key
    max_days = os.environ.get("LTDI_MAX_CACHE_DAYS")
    refresh = os.environ.get("LTDI_REFRESH") == "1"
    if cache and not refresh and path.exists():
        body = path.read_bytes()
        meta = _meta(path) or _write_meta(path, url, body, dt.date.fromtimestamp(path.stat().st_mtime).isoformat())
        age = (dt.date.today() - dt.date.fromisoformat(meta["fetched"])).days
        if not max_days or age <= int(max_days):
            _used(url, meta["sha256"], meta["fetched"])
            return body
    body, _ = request(url)
    if not cache:  # asked not to use the cache: not written to it either
        _used(url, hashlib.sha256(body).hexdigest(), dt.date.today().isoformat())
        return body
    CACHE.mkdir(parents=True, exist_ok=True)
    # never a half-written body under the real name; one temporary name per thread, for collectors that fetch in parallel
    tmp = path.with_name(f"{path.name}.{os.getpid()}.{threading.get_ident()}.part")
    tmp.write_bytes(body)
    tmp.replace(path)
    meta = _write_meta(path, url, body, dt.date.today().isoformat())
    _used(url, meta["sha256"], meta["fetched"])
    return body


def fetch_json(url: str, **kw):
    return json.loads(fetch(url, **kw))


def fetch_text(url: str, **kw) -> str:
    return fetch(url, **kw).decode("utf-8")
