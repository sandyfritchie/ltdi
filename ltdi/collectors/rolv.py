"""Language varieties from Global Recordings Network's Registry of Language Varieties (ROLV).

ROLV gives each variety of an ISO 639-3 language a five-digit code and a BCP 47 tag, with the country and
place it's mainly spoken in and its other names. GRN publishes it as three JSON lists on its ROLV page:

  Code List            ISO 639-3 code, ROLV code, BCP 47 tag, country, variety name, language name, location
  Alternate Name List  ROLV code, BCP 47 tag, another name or spelling
  Changes List         ROLV code, BCP 47 tag, date, change type (Added, Moved, Updated, Retired), the
                       ISO code it was previously under, explanation

Used with GRN's permission (December 2026), credited on the About page.

  python -m ltdi.collectors.rolv --fetch     download the three lists into data/sources/rolv_*.csv (GitHub
                                             Actions, rolv.yml)
  python -m ltdi.collectors.rolv --from DIR  the same from the three JSON files downloaded by hand (GRN's
                                             site refuses some automated requests)
"""

from __future__ import annotations

import argparse
import csv
import html
import json
import re
import sys
from urllib.parse import urljoin

from .. import DATA
from ..http import fetch

SOURCES = DATA / "sources"
PAGE = "https://globalrecordings.net/en/rolv"
LISTS = {  # list -> (output file, words in its download link, fewest rows a complete list has)
    "codes": (SOURCES / "rolv_codes.csv", ("code",), 5000),
    "alternate_names": (SOURCES / "rolv_alternate_names.csv", ("alt",), 5000),
    "changes": (SOURCES / "rolv_changes.csv", ("change",), 100),
}


def links(page: str, base: str = PAGE) -> dict[str, str]:
    """{list: url} for the JSON download links on the ROLV page."""
    found = {}
    for m in re.finditer(r"<a\b[^>]*href=[\"']([^\"']+)[\"'][^>]*>(.*?)</a>", page, re.I | re.S):
        href, text = html.unescape(m.group(1)), re.sub(r"<[^>]+>", " ", m.group(2))
        both = f"{href} {text}".lower()
        if "json" not in both:
            continue
        for name, (_, words, _) in LISTS.items():
            if name not in found and any(w in both for w in words) and not (name == "codes" and ("alt" in both or "change" in both)):
                found[name] = urljoin(base, href)
                break
    return found


def rows(data) -> list[dict]:
    """The list's rows as dicts, whether it's a list of objects, a list with a header row, or either
    wrapped in an object."""
    if isinstance(data, dict):
        lists = [v for v in data.values() if isinstance(v, list)]
        if len(lists) != 1:
            raise ValueError(f"expected one list in the object, found keys {list(data)[:10]}")
        data = lists[0]
    if not data:
        return []
    if isinstance(data[0], dict):
        return data
    if isinstance(data[0], list):
        head = [str(h) for h in data[0]]
        return [dict(zip(head, r)) for r in data[1:]]
    raise ValueError(f"unexpected row type {type(data[0]).__name__}")


def write(path, items: list[dict]) -> None:
    cols = []
    for r in items:
        cols += [k for k in r if k not in cols]
    items = sorted(items, key=lambda r: tuple(str(r.get(c, "")) for c in cols[:3]))
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, cols, extrasaction="ignore")
        w.writeheader()
        for r in items:
            w.writerow({k: ("" if v is None else v) for k, v in r.items()})


def save(found: dict[str, list[dict]]) -> None:
    """Write the three lists, all or none."""
    for name, items in found.items():
        print(f"{name}: {len(items)} rows")
        if items:
            print("  columns: " + ", ".join(items[0]))
            print("  first: " + json.dumps(items[0], ensure_ascii=False))
    for name, (_, _, least) in LISTS.items():
        if len(found.get(name, [])) < least:
            raise SystemExit(f"{name}: {len(found.get(name, []))} rows (a complete list has at least {least}); nothing written")
    SOURCES.mkdir(parents=True, exist_ok=True)
    for name, items in found.items():
        write(LISTS[name][0], items)
        print(f"wrote data/sources/{LISTS[name][0].name}")


def from_files(folder) -> None:
    """The three lists from JSON files in folder, told apart by their file names."""
    from pathlib import Path
    found = {}
    for path in sorted(Path(folder).glob("*.json")):
        n = path.name.lower()
        name = "alternate_names" if "alt" in n else "changes" if "change" in n else "codes"
        if name in found:
            raise SystemExit(f"two files for the {name} list in {folder}")
        found[name] = rows(json.loads(path.read_text(encoding="utf-8-sig")))
    save(found)


def fetch_lists() -> None:
    page = fetch(PAGE, cache=False).decode("utf-8", "replace")
    found = links(page)
    missing = [n for n in LISTS if n not in found]
    if missing:
        hrefs = sorted(set(re.findall(r"href=[\"']([^\"']+)[\"']", page)))
        print("download links on the page:\n  " + "\n  ".join(hrefs), file=sys.stderr)
        raise SystemExit(f"no download link found for: {', '.join(missing)}")
    save({name: rows(json.loads(fetch(url, cache=False).decode("utf-8-sig"))) for name, url in found.items()})


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--fetch", action="store_true", help="download the three lists into data/sources/")
    ap.add_argument("--from", dest="folder", help="read the three lists from JSON files downloaded by hand")
    args = ap.parse_args(argv)
    if args.folder:
        from_files(args.folder)
        return
    if args.fetch:
        fetch_lists()
        return
    ap.print_help()


if __name__ == "__main__":
    sys.exit(main())
