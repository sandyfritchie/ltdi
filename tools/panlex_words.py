"""One CSV per language of its PanLex words and phrases, each with its English translations and those in a
regional language, for download from the language pages.

PanLex's own pages are offline, so its record link can't show a language's entries. This pairs them up
from the archived March 2024 dump (the dataset ltdi/collectors/panlex.py counts, CC0): expressions in
different languages that share a PanLex meaning translate each other. One row per entry (an expression
with one of its meanings), as counted on the site:

  <language>        the word or phrase
  English           its English translations, up to five, shortest first
  <third language>  the same in a third language (below), where there is one
  variety           the PanLex variety (mxk-000)
  meaning           the PanLex meaning ID, which ties the row to every other language with that meaning

The third column is for a regional language: one official (or official in practice) in a country where
the language is spoken, or used by at least a quarter of that country's people, by Unicode CLDR's
territory data; of those that translate any of its entries, the one that translates the most entries
English doesn't, then the most entries. Where none translates any, it's a widely used language its
sources often translate into (MAJOR), if that translates at least MAJOR_SHARE of the entries English
doesn't cover; otherwise the column is left out. (A widely used language that fills only a few gaps
is no use: often they're from a short word list shared with it, like the ASJP lists below.)

Rows come variety by variety, the variety with the most entries first, then alphabetically (ignoring
marks before the first letter, like the hyphen of a suffix). Some
smaller varieties are short word lists in ASJP's ASCII transcription (the Automated Similarity
Judgment Program: "C""ini" for Oromo ch'inni, "louse"), as PanLex holds them.

Languages over MAX_ENTRIES are left out: they have dictionaries of their own, and the file would be
too large to be useful. Their pages link to the dump's file instead.

The files go up as assets of two GitHub releases (a GitHub release holds at most 1,000), split by code;
data/panlex_words.csv lists each language's file and how many of its entries have a translation, and
build_site points the PanLex link at the file.

About 4 GB of downloads and some minutes of DuckDB (pip install duckdb), so it runs on GitHub Actions
(Actions -> PanLex word lists -> Run workflow), or here:
  python tools/panlex_words.py --cache /tmp/panlex --out /tmp/panlex/out
  python tools/panlex_words.py --cache /tmp/panlex --out /tmp/panlex/out --upload
"""

from __future__ import annotations

import argparse
import hashlib
import csv
import json
import shutil
import subprocess
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ltdi.collectors.panlex import BLOB, DATASET, FILE, REVISION, files  # noqa: E402
from ltdi.crosswalk import to_ltdi  # noqa: E402
from ltdi.demand import STATUS, _territories  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
REPO = "sandyfritchie/ltdi"
MAX_ENTRIES = 1_000_000
MIN_REGIONAL_BYTES = 100_000    # a regional language needs a dictionary of some size: about 2,000 entries
SHARE = 25                       # or used by this share of a country's people, %
MAJOR_SHARE = 0.1
# widely used languages that PanLex's sources often translate into, besides English
MAJOR = ["deu", "fra", "spa", "por", "rus", "cmn", "arb", "ind", "zsm", "hin", "swh", "jpn", "ita", "nld", "tur",
         "pes", "tha", "vie", "kor"]
SYNONYMS = 5
RELEASES = [("panlex-words-a-l", "a", "l"), ("panlex-words-m-z", "m", "z")]
INDEX = ROOT / "data" / "panlex_words.csv"
ASSET = "{code}_panlex_2024-03.csv"


def release_for(code: str) -> str:
    return next(tag for tag, lo, hi in RELEASES if lo <= code[0] <= hi)


def asset_url(code: str) -> str:
    return f"https://github.com/{REPO}/releases/download/{release_for(code)}/{ASSET.format(code=code)}"


def targets() -> dict[str, tuple[str, int]]:
    """{LTDI code: (PanLex file stem, entries)} for every language the site counts PanLex entries for."""
    out = {}
    # the dump's file for each: from the last build's list once the links point at the word lists, or the link
    stems = {r["language"]: r["file"] for r in csv.DictReader(open(INDEX, newline="", encoding="utf-8"))} if INDEX.exists() else {}
    for r in csv.DictReader(open(ROOT / "data/records/panlex.csv", newline="", encoding="utf-8")):
        if r["value"] in ("", "0") or r["language"] == "*":
            continue
        entries = int(r["note"].split(" in ")[1].split(" entries")[0].replace(",", ""))
        out[r["language"]] = (stems.get(r["language"]) or r["url"].rsplit("/", 1)[-1].split("-")[0].removesuffix(".tsv"), entries)
    return out


def regional_files(sizes: dict[str, int]) -> dict[str, str]:
    """{LTDI code: PanLex file stem}, the largest file for each language with a dictionary of some size."""
    best: dict[str, tuple[int, str]] = {}
    for name, size in sizes.items():
        stem = name.removesuffix(".tsv")
        code = to_ltdi(stem)
        if code and size >= MIN_REGIONAL_BYTES and size > best.get(code, (0, ""))[0]:
            best[code] = (size, stem)
    return {c: s for c, (_, s) in best.items()}


def country_languages() -> dict[str, set[str]]:
    """{country: LTDI codes official there, or used by at least SHARE % of its people}"""
    out: dict[str, set[str]] = {}
    for cc, t in _territories().items():
        if len(cc) != 2:
            continue
        for lang, v in (t.get("languagePopulation") or {}).items():
            code = to_ltdi(lang.replace("_", "-"))
            if code and (STATUS.get(v.get("_officialStatus")) in ("o", "d") or float(v.get("_populationPercent", 0)) >= SHARE):
                out.setdefault(cc.lower(), set()).add(code)
    return out


def download(stems: list[str], cache: Path) -> None:
    cache.mkdir(parents=True, exist_ok=True)

    def get(stem):
        path = cache / f"{stem}.tsv"
        if path.exists():
            return
        tmp = path.with_suffix(".part")
        for attempt in range(8):
            try:
                with urllib.request.urlopen(FILE.format(name=f"{stem}.tsv"), timeout=300) as r, open(tmp, "wb") as f:
                    shutil.copyfileobj(r, f, 1 << 20)
                tmp.rename(path)
                return
            except Exception as e:  # rate limits and dropped connections: wait and try again
                print(f"  {stem}: {e}, trying again", file=sys.stderr)
                __import__("time").sleep(10 * (attempt + 1))
        raise RuntimeError(f"couldn't download {stem}.tsv")

    with ThreadPoolExecutor(3) as pool:
        list(pool.map(get, stems))


def build(cache: Path, out: Path, only: set[str] | None = None) -> list[dict]:
    import duckdb

    langs = {l["code"]: l for l in json.load(open(ROOT / "data/languages.json", encoding="utf-8"))}
    sizes = {f["path"].split("/")[-1]: f["size"] for f in files()}
    tg = {c: v for c, v in targets().items() if v[1] <= MAX_ENTRIES and f"{v[0]}.tsv" in sizes and (not only or c in only)}
    reg = regional_files(sizes)
    by_country = country_languages()
    cands = {}
    for code in tg:
        ccs = [c["code"] for c in langs.get(code, {}).get("countries", [])]
        cands[code] = sorted({reg[r] for cc in ccs for r in by_country.get(cc, ()) if r in reg and r not in ("en", code)})
    majors = [m for m in MAJOR if f"{m}.tsv" in sizes]
    others = sorted({s for v in cands.values() for s in v} | set(majors) | {"eng"})
    stems = sorted({s for s, _ in tg.values()} | set(others))
    print(f"{len(tg)} languages, {len(others)} languages to translate into, {len(stems)} files", file=sys.stderr)
    download(stems, cache)

    db = duckdb.connect(str(cache / "work.duckdb"))
    db.execute("SET preserve_insertion_order = false")

    def read(stem_list):
        paths = [str(cache / f"{s}.tsv") for s in stem_list]
        return (f"read_csv({paths!r}, delim='\t', quote='', escape='', header=true, all_varchar=true, "
                f"filename=true, columns={{'id':'VARCHAR','langvar':'VARCHAR','txt':'VARCHAR','txt_degr':'VARCHAR',"
                f"'meaning':'BIGINT','langvar_uid':'VARCHAR'}})")

    db.execute(f"""CREATE OR REPLACE TABLE t AS SELECT regexp_extract(filename, '([^/]+)\\.tsv$', 1) AS stem,
                   txt, meaning, langvar_uid AS variety FROM {read(sorted({s for s, _ in tg.values()}))}
                   WHERE txt IS NOT NULL AND txt <> ''""")
    db.execute("CREATE OR REPLACE TABLE m AS SELECT DISTINCT meaning FROM t")
    db.execute(f"""CREATE OR REPLACE TABLE o AS SELECT regexp_extract(filename, '([^/]+)\\.tsv$', 1) AS stem, txt, meaning
                   FROM {read(others)} WHERE meaning IN (SELECT meaning FROM m) AND txt IS NOT NULL AND txt <> ''""")
    # each other language's translations of each meaning, shortest first
    db.execute(f"""CREATE OR REPLACE TABLE g3 AS SELECT stem, meaning,
                   array_to_string(list_slice(list_transform(list_sort(list(DISTINCT {{'l': length(txt), 't': txt}})),
                     lambda s: s.t), 1, {SYNONYMS}), '; ') AS tr
                   FROM o GROUP BY stem, meaning""")

    # The third language (see the top): a regional language that translates any entries, or else a widely
    # used one that fills at least MAJOR_SHARE of the entries English doesn't cover
    db.execute("""CREATE OR REPLACE TABLE te AS SELECT t.stem, t.meaning, e.meaning IS NOT NULL AS en
                  FROM t LEFT JOIN (SELECT meaning FROM g3 WHERE stem = 'eng') e ON e.meaning = t.meaning""")
    gaps = dict(db.execute("SELECT stem, count(*) FILTER (WHERE NOT en) FROM te GROUP BY stem").fetchall())
    got: dict[str, dict[str, tuple[int, int]]] = {}
    for stem, other, added, total in db.execute("""SELECT te.stem, g3.stem, count(*) FILTER (WHERE NOT te.en), count(*)
                                                   FROM te JOIN g3 ON g3.meaning = te.meaning AND g3.stem <> 'eng'
                                                   GROUP BY 1, 2""").fetchall():
        got.setdefault(stem, {})[other] = (added, total)
    choice: dict[str, str] = {}
    for code, (stem, _) in tg.items():
        scores = {o: v for o, v in got.get(stem, {}).items() if o != stem}
        pool = {o: v for o, v in scores.items() if o in cands[code] and v[1]}
        if not pool:
            pool = {o: v for o, v in scores.items() if o in majors and gaps.get(stem) and v[0] >= MAJOR_SHARE * gaps[stem]}
        if pool:
            choice[code] = max(pool, key=lambda o: (pool[o], o))

    stem_name = {v: k for k, v in reg.items()}
    db.execute("CREATE OR REPLACE TABLE ch (stem VARCHAR, other VARCHAR)")
    if choice:
        db.executemany("INSERT INTO ch VALUES (?, ?)", [(tg[c][0], o) for c, o in choice.items()])
    db.execute("""CREATE OR REPLACE TABLE f AS SELECT t.stem, t.txt, e.tr AS en, x.tr AS third, t.variety, t.meaning,
                  count(*) OVER (PARTITION BY t.stem, t.variety) AS vn
                  FROM t LEFT JOIN g3 e ON e.stem = 'eng' AND e.meaning = t.meaning
                  LEFT JOIN ch ON ch.stem = t.stem LEFT JOIN g3 x ON x.stem = ch.other AND x.meaning = t.meaning
                  ORDER BY t.stem""")
    stats = {r[0]: r[1:] for r in db.execute("""SELECT stem, count(*), count(en), count(third),
                                                count(*) FILTER (WHERE en IS NOT NULL OR third IS NOT NULL)
                                                FROM f GROUP BY stem""").fetchall()}
    out.mkdir(parents=True, exist_ok=True)
    index = []
    q = lambda x: '"' + x.replace('"', '""') + '"'
    for code in sorted(tg):
        stem, _ = tg[code]
        name = langs.get(code, {}).get("name", code)
        r = choice.get(code)
        rname = langs.get(stem_name.get(r, ""), {}).get("name", r) if r else ""
        cols = [f"txt AS {q(name)}", "en AS English"] + ([f"third AS {q(rname)}"] if r else []) + ["variety", "meaning"]
        db.execute(f"COPY (SELECT {', '.join(cols)} FROM f WHERE stem = '{stem}' "
                   f"ORDER BY vn DESC, variety, regexp_replace(lower(txt), '^[^\\pL]+', ''), txt, meaning) "
                   f"TO '{out / ASSET.format(code=code)}' (HEADER, DELIMITER ',')")
        n, en, rg, either = stats[stem]
        index.append({"language": code, "file": stem, "entries": n, "english": en, "third": rname,
                      "third_file": r or "", "with_third": rg, "with_either": either, "url": asset_url(code)})
    return index


def relink(index: list[dict]) -> None:
    """Point each language's PanLex record at its file, or, for those too large for one, at the dump's file."""
    path = ROOT / "data/records/panlex.csv"
    raw = open(path, "rb").read()
    eol = "\r\n" if b"\r\n" in raw[:2000] else "\n"
    rows = list(csv.DictReader(open(path, newline="", encoding="utf-8")))
    have = {r["language"]: r["url"] for r in index}
    stems = {c: s for c, (s, _) in targets().items()}
    for r in rows:
        if r["language"] in have:
            r["url"] = have[r["language"]]
        elif r["language"] in stems:
            r["url"] = BLOB.format(stem=stems[r["language"]])
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator=eol)
        w.writeheader()
        w.writerows(rows)


def write_index(index: list[dict]) -> None:
    with open(INDEX, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(index[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(index)


RELEASE_NOTES = """Words and phrases from PanLex, one CSV per language, for the languages whose LTDI codes start with {lo}–{hi}. Each row is one PanLex entry (a word or phrase with one of its meanings), with its English translations and, where the language is spoken in a country with a regional or official language other than English, the translations in that language too. Translations come from expressions that share a PanLex meaning, up to five per meaning, shortest first.

Columns: the word or phrase; English; the regional language (where there is one); the PanLex variety; the PanLex meaning ID.

Source: PanLex (panlex.org), from its last database dump (1 March 2024), as archived in the Hugging Face dataset {dataset} (revision {revision}). PanLex compiled it from about 2,500 published dictionaries and word lists, and released it under CC0 1.0. These files are released under CC0 too.

These files exist to show what PanLex holds for each language, now that PanLex's own site no longer does. If you speak for a community that would rather its language's file were not offered here, write to the address on langtechindex.org/#about and it will be removed.

Built by tools/panlex_words.py."""


# GitHub allows about 500 uploads an hour (its secondary rate limit), so files go up one at a time, spaced
# out, and those already there with the same content (GitHub's SHA-256) are skipped: a run that stops
# partway can be run again
SPACING = 7.5


def upload(out: Path, index: list[dict]) -> None:
    import time
    for tag, lo, hi in RELEASES:
        body = RELEASE_NOTES.format(lo=lo, hi=hi, dataset=DATASET, revision=REVISION)
        title = f"PanLex words and translations, languages {lo}–{hi}"
        if subprocess.run(["gh", "release", "view", tag, "-R", REPO], capture_output=True).returncode:
            subprocess.run(["gh", "release", "create", tag, "-R", REPO, "--title", title, "--notes", body, "--latest=false"], check=True)
        else:
            subprocess.run(["gh", "release", "edit", tag, "-R", REPO, "--title", title, "--notes", body], check=True)
        rid = subprocess.run(["gh", "api", f"repos/{REPO}/releases/tags/{tag}", "--jq", ".id"],
                             check=True, capture_output=True, text=True).stdout.strip()
        have = dict(line.split("\t") for line in subprocess.run(
            ["gh", "api", "--paginate", f"repos/{REPO}/releases/{rid}/assets?per_page=100", "--jq", '.[] | "\\(.name)\t\\(.digest)"'],
            check=True, capture_output=True, text=True).stdout.split("\n") if line)
        for r in index:
            if release_for(r["language"]) != tag:
                continue
            path = out / ASSET.format(code=r["language"])
            if have.get(path.name) == "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest():
                continue
            for attempt in range(10):
                if not subprocess.run(["gh", "release", "upload", tag, "-R", REPO, "--clobber", str(path)]).returncode:
                    break
                time.sleep(60 * (attempt + 1))
            else:
                raise RuntimeError(f"couldn't upload {path.name}")
            time.sleep(SPACING)


def summary(index: list[dict]) -> None:
    from collections import Counter
    n = sum(r["entries"] for r in index)
    small = [r for r in index if r["entries"] <= 100_000]
    print(f"{len(index)} files; {n:,} entries; translated: English {sum(r['english'] for r in index) / n:.0%}, "
          f"either {sum(r['with_either'] for r in index) / n:.0%}", file=sys.stderr)
    share = lambda k: sorted(r[k] / r["entries"] for r in small)
    for k in ("english", "with_either"):
        v = share(k)
        print(f"  languages up to 100,000 entries ({len(v)}), {k}: median {v[len(v) // 2]:.0%}, "
              f"quartiles {v[len(v) // 4]:.0%}–{v[3 * len(v) // 4]:.0%}", file=sys.stderr)
    print("  third languages:", Counter(r["third"] or "none" for r in index).most_common(25), file=sys.stderr)
    for code in ("mxk", "ifk", "aa", "qu", "ay"):
        r = next((r for r in index if r["language"] == code), None)
        if r:
            print("  ", r, file=sys.stderr)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--cache", type=Path, default=Path("/tmp/panlex"))
    ap.add_argument("--out", type=Path, default=Path("/tmp/panlex/out"))
    ap.add_argument("--upload", action="store_true", help="upload the files to the GitHub releases")
    ap.add_argument("--only", help="comma-separated codes, to try it on a few languages (writes nothing to data/)")
    a = ap.parse_args()
    only = set(a.only.split(",")) if a.only else None
    index = build(a.cache, a.out, only)
    if only:
        for r in index:
            print(r)
        return
    write_index(index)
    relink(index)
    summary(index)
    if a.upload:
        upload(a.out, index)


if __name__ == "__main__":
    main()
