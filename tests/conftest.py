"""sources: read a collector's pages from made-up samples instead of the web."""
import hashlib
import json

import pytest


@pytest.fixture
def sources(monkeypatch, tmp_path):
    """sources({url: page}) gives those pages to ltdi.http.fetch, a page being text, bytes or data for JSON.
    Any other address fails, as an unreachable page would, so no test uses the network. The samples are made
    up, in each source's own format: the pages themselves aren't stored in the repository."""
    from ltdi import http

    monkeypatch.setattr(http, "CACHE", tmp_path / "cache")
    monkeypatch.delenv("LTDI_REFRESH", raising=False)
    monkeypatch.delenv("LTDI_MAX_CACHE_DAYS", raising=False)
    (tmp_path / "cache").mkdir()

    def unreachable(url, **kw):
        raise http.FetchError(f"not in this test's sources: {url}")
    monkeypatch.setattr(http, "request", unreachable)

    def give(pages):
        for url, page in pages.items():
            body = page if isinstance(page, bytes) else (page if isinstance(page, str) else json.dumps(page)).encode()
            (tmp_path / "cache" / hashlib.sha256(url.encode()).hexdigest()[:24]).write_bytes(body)
    return give


@pytest.fixture
def parts(monkeypatch):
    """Keep what a collector passes to write_parts and save_entries, instead of writing it to data/."""
    kept = {"parts": [], "entries": {}}

    def patch(*modules):
        for m in modules:
            if hasattr(m, "write_parts"):
                monkeypatch.setattr(m, "write_parts", lambda name, rows: kept["parts"].extend(rows))
            if hasattr(m, "save_entries"):
                monkeypatch.setattr(m, "save_entries", kept["entries"].update)
        return kept
    return patch


def values(records, indicator):
    """{language: value} for an indicator's records with a value."""
    return {r.language: r.value for r in records if r.indicator == indicator and r.value}


def record(records, indicator, language):
    return next(r for r in records if (r.indicator, r.language) == (indicator, language))
