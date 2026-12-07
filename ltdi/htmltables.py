"""Tables and text out of HTML pages, with only the standard library."""

from __future__ import annotations

import re
from html.parser import HTMLParser


class _Tables(HTMLParser):
    """Each open table keeps its own row and cell, so a table inside a cell doesn't break the one around it.
    A cell or row left open (HTML lets </td> and </tr> be omitted) closes at the next one or at </table>;
    scripts and styles are skipped."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self._stack, self._heading = [], [], ""
        self._in_heading = False
        self._skip = 0

    def _end_cell(self, t):
        if t["cell"] is not None and t["row"] is not None:
            t["row"].append(re.sub(r"[ \t\r\f\v]+", " ", "".join(t["cell"])).strip())
        t["cell"] = None

    def _end_row(self, t):
        self._end_cell(t)
        if t["row"]:
            t["rows"].append(t["row"])
        t["row"] = None

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self._skip += 1
        elif tag == "table":
            self._stack.append({"heading": self._heading.strip(), "id": dict(attrs).get("id", ""), "rows": [],
                                "row": None, "cell": None})
        elif tag == "tr" and self._stack:
            self._end_row(self._stack[-1])
            self._stack[-1]["row"] = []
        elif tag in ("td", "th") and self._stack:
            t = self._stack[-1]
            self._end_cell(t)
            if t["row"] is None:
                t["row"] = []
            t["cell"] = []
        elif tag in ("h1", "h2", "h3", "h4"):
            self._in_heading, self._heading = True, ""
        elif tag == "br" and self._stack and self._stack[-1]["cell"] is not None:
            self._stack[-1]["cell"].append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self._skip = max(0, self._skip - 1)
        elif tag in ("td", "th") and self._stack:
            self._end_cell(self._stack[-1])
        elif tag == "tr" and self._stack:
            self._end_row(self._stack[-1])
        elif tag == "table" and self._stack:
            t = self._stack.pop()
            self._end_row(t)
            self.tables.append({k: t[k] for k in ("heading", "id", "rows")})
        elif tag in ("h1", "h2", "h3", "h4"):
            self._in_heading = False

    def handle_data(self, data):
        if self._skip:
            return
        if self._stack and self._stack[-1]["cell"] is not None:
            self._stack[-1]["cell"].append(data)
        if self._in_heading:
            self._heading += data


def tables(html: str) -> list[dict]:
    """Every table as {"heading": nearest heading before it, "id", "rows": [[cell text]]}."""
    p = _Tables()
    p.feed(html)
    return p.tables


def text(html: str) -> str:
    html = re.sub(r"(?is)<(script|style|noscript)\b.*?</\1>", " ", html)
    html = re.sub(r"(?i)<br\s*/?>|</(p|li|div|tr|h\d|td|th)>", "\n", html)
    from html import unescape
    return re.sub(r"[ \t]+", " ", unescape(re.sub(r"<[^>]+>", " ", html)))
