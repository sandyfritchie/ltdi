"""Retrieval dates are the day the bytes were downloaded, not the day a collector ran (B2)."""
import datetime as dt
import hashlib
import json
import os

import ltdi.http as http
from ltdi.records import Record


def cached(tmp_path, url, body, fetched=None, mtime=None):
    path = tmp_path / hashlib.sha256(url.encode()).hexdigest()[:24]
    path.write_bytes(body)
    if fetched:
        path.with_name(path.name + ".meta").write_text(json.dumps({"url": url, "fetched": fetched,
                                                                  "sha256": hashlib.sha256(body).hexdigest()}))
    if mtime:
        t = dt.datetime.fromisoformat(mtime).timestamp()
        os.utime(path, (t, t))
    return path


def test_record_dated_by_its_bytes(tmp_path, monkeypatch):
    monkeypatch.setattr(http, "CACHE", tmp_path)
    monkeypatch.delenv("LTDI_REFRESH", raising=False)
    monkeypatch.delenv("LTDI_MAX_CACHE_DAYS", raising=False)
    cached(tmp_path, "https://example.org/a", b"old", fetched="2020-01-02")
    cached(tmp_path, "https://example.org/b", b"older", fetched="2019-05-06")
    http.reset()
    assert http.fetch("https://example.org/a") == b"old"
    assert Record("xx", "i", 1, "bool", "s", "u").retrieved == "2020-01-02"
    http.fetch("https://example.org/b")
    assert Record("xx", "i", 1, "bool", "s", "u").retrieved == "2019-05-06"  # the oldest bytes used
    sha, day = http.USED["https://example.org/b"]
    assert day == "2019-05-06" and sha == hashlib.sha256(b"older").hexdigest()


def test_cache_from_before_meta_files_takes_its_file_date(tmp_path, monkeypatch):
    monkeypatch.setattr(http, "CACHE", tmp_path)
    monkeypatch.delenv("LTDI_REFRESH", raising=False)
    path = cached(tmp_path, "https://example.org/c", b"legacy", mtime="2021-03-04T12:00:00")
    http.reset()
    http.fetch("https://example.org/c")
    assert http.oldest_fetch() == "2021-03-04"
    assert json.loads(path.with_name(path.name + ".meta").read_text())["fetched"] == "2021-03-04"


def test_nothing_fetched_dates_today():
    http.reset()
    assert Record("xx", "i", 1, "bool", "s", "u").retrieved == dt.date.today().isoformat()


# request(): what's usually passing is retried, the rest fails at once with the URL and status
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest


def serve(responses):
    """A local server that answers each request with the next (status, body) in turn."""
    seen = []

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            status, body = responses[min(len(seen), len(responses) - 1)]
            seen.append(self.path)
            self.send_response(status)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, seen


def test_request_retries_server_errors_and_rate_limits(monkeypatch):
    monkeypatch.setattr(http.time, "sleep", lambda s: None)
    srv, seen = serve([(503, b""), (429, b""), (200, b"ok")])
    try:
        body, _ = http.request(f"http://127.0.0.1:{srv.server_port}/x")
    finally:
        srv.shutdown()
    assert body == b"ok" and len(seen) == 3


def test_request_fails_at_once_on_not_found(monkeypatch):
    monkeypatch.setattr(http.time, "sleep", lambda s: None)
    srv, seen = serve([(404, b"")])
    try:
        with pytest.raises(http.FetchError) as e:
            http.request(f"http://127.0.0.1:{srv.server_port}/missing")
    finally:
        srv.shutdown()
    assert e.value.code == 404 and len(seen) == 1 and "/missing" in str(e.value)


def test_request_gives_up_after_its_tries(monkeypatch):
    monkeypatch.setattr(http.time, "sleep", lambda s: None)
    srv, seen = serve([(502, b"")])
    try:
        with pytest.raises(http.FetchError) as e:
            http.request(f"http://127.0.0.1:{srv.server_port}/down", tries=3)
    finally:
        srv.shutdown()
    assert e.value.code == 502 and len(seen) == 3


def test_stream_starts_again_when_the_body_is_cut_short(monkeypatch):
    monkeypatch.setattr(http.time, "sleep", lambda s: None)
    seen = []

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            seen.append(1)
            body = b"0123456789"
            self.send_response(200)
            self.send_header("Content-Length", "10")
            self.end_headers()
            self.wfile.write(body if len(seen) > 1 else body[:4])  # the first answer stops partway

        def log_message(self, *a):
            pass

    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        got = http.stream(f"http://127.0.0.1:{srv.server_port}/big", lambda r: r.read())
    finally:
        srv.shutdown()
    assert got == b"0123456789" and len(seen) == 2
