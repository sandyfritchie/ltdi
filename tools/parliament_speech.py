"""WorldSpeech and EuroSpeech: how much of each is new speech in the language it's filed under.

Both (ETH Zurich's DISCO group) pair recordings of parliaments, broadcasters and audiobooks with transcripts
people made, but their hours can't be added to the Index as published: some sets hold another language (the
Swahili set from Kenya's parliament is nearly all in English), some repeat each other (the two Czech sets), some
have no transcripts or no audio, and some hold the same sittings as ParlaSpeech or ParlamentParla. So every
segment's transcript is read, and a segment counts once, if

  it has a transcript             (EuroSpeech: one that matches its audio, character error rate under 20%, the
                                  level its makers recommend)
  the transcript is in the language   by GlotLID, for transcripts of six words or more (shorter ones follow
                                  their neighbours: they're counted)
  it isn't a repeat               of the same words in the set, or of a larger set in the same language: at
                                  least half its runs of five words are there too
  it isn't already counted        the same test against the transcripts of ParlaSpeech 4.0 (Croatian, Czech,
                                  Polish, Serbian) and ParlamentParla (Catalan)

Slovenian in EuroSpeech is left out: ParlaSpeech's Slovenian, which is larger, can't be read to compare.
WorldSpeech's five sets from Radio Free Asia (Burmese, Khmer, Lao, Uyghur, Vietnamese) come without audio.
No video in WorldSpeech is among YODAS2's (compared by YouTube ID), and its All India Radio bulletins are from
2024 on, after Shrutilipi's.

    python tools/parliament_speech.py FOLDER GLOTLID.bin [language ...]

FOLDER keeps the transcripts once downloaded (about 1.5 GB; needs pyarrow, requests, numpy and fasttext).
Writes config/parliament_speech.csv, one row per set; the hours counted go in config/speech_datasets.csv.
"""

from __future__ import annotations

import collections
import csv
import re
import sys
import unicodedata
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))

import numpy as np  # noqa: E402
import pyarrow as pa  # noqa: E402
import pyarrow.parquet as pq  # noqa: E402
from fineweb2_check import Remote, get  # noqa: E402

from ltdi.collectors.opus import counts_as  # noqa: E402
from ltdi.crosswalk import to_ltdi  # noqa: E402

OUT = ROOT / "config" / "parliament_speech.csv"
FIELDS = ["dataset", "set", "language", "hours", "no_transcript", "other_language", "repeated", "already_counted", "counted"]
WORLD, EURO = "disco-eth/WorldSpeech", "disco-eth/EuroSpeech"
NO_AUDIO = {"cn_ug", "kh_km", "la_lo", "mm_my", "vn_vi"}
LANGUAGE = {"cz_cs": "cs", "dgo_in": "doi", "tl_ph": "fil", "zh_tw": "cmn", "ca_fr": "fr"}  # sets not named for their language first
COUNTRY = {"croatia": "hr", "denmark": "da", "norway": "nb", "portugal": "pt", "italy": "it", "lithuania": "lt", "uk": "en",
           "slovakia": "sk", "greece": "el", "sweden": "sv", "france": "fr", "bulgaria": "bg", "germany": "de", "serbia": "sr",
           "finland": "fi", "latvia": "lv", "ukraine": "uk", "estonia": "et", "bosnia-herzegovina": "bs",
           "iceland": "is", "malta": "mt"}
TWO = {"norway": ["nb", "nn"]}  # a set in two languages, counted in each
TRACKED = {"hr": "classla/ParlaSpeech-HR", "sr": "classla/ParlaSpeech-RS", "cs": "classla/ParlaSpeech-CZ",
           "pl": "classla/ParlaSpeech-PL", "ca": "projecte-aina/parlament_parla"}
UNSPACED = {"ja", "cmn", "yue", "th", "ko"}  # WorldSpeech gives Korean without its spaces
MAX_CER, SAME = 0.2, 0.5
# a word, with the vowel signs and accents that \w leaves out (Indian and Southeast Asian scripts, Hebrew, Arabic, Thaana)
WORD = re.compile("(?:\\w|[\u0300-\u036f\u0591-\u05c7\u064b-\u065f\u0670\u07a6-\u07b0\u0900-\u0903\u093a-\u0963\u0981-\u0dff\u0e31-\u0e4e\u0eb1-\u0ecd\u102b-\u103e\u17b4-\u17d3])+")


def tree(repo: str, path: str = "") -> list[tuple[str, int]]:
    url, out = f"https://huggingface.co/api/datasets/{repo}/tree/main/{path}?recursive=true&limit=1000", []
    while url:
        r = get(url)
        out += [(x["path"], x["size"]) for x in r.json() if x["type"] == "file"]
        url = r.links.get("next", {}).get("url")
    return sorted(out)


def fetch(folder: Path, name: str, repo: str, files: list[tuple[str, int]], columns: dict[str, str]) -> Path:
    """The columns wanted (theirs -> ours) from a dataset's files, without its audio, kept as one parquet file."""
    path = folder / f"{name}.parquet"
    if path.exists():
        return path

    def one(f):
        if f[0].endswith(".tsv"):
            rows = list(csv.DictReader(get(f"https://huggingface.co/datasets/{repo}/resolve/main/{f[0]}").content.decode("utf-8").splitlines(), delimiter="\t"))
            return pa.table({ours: [r[c] for r in rows] for c, ours in columns.items()}, schema=pa.schema([(o, pa.string()) for o in columns.values()]))
        t = pq.ParquetFile(Remote(*f, repo=repo), pre_buffer=False).read(columns=list(columns), use_threads=False)
        return pa.table({ours: t[c].cast(pa.string()) for c, ours in columns.items()})

    with ThreadPoolExecutor(24) as ex:
        table = pa.concat_tables(ex.map(one, files))
    pq.write_table(table, path)
    return path


def words(text: str) -> list[str]:
    return WORD.findall(unicodedata.normalize("NFC", text or "").lower())


def runs(w: list[str], unspaced: bool) -> np.ndarray:
    """Every run of five words (ten characters where words aren't spaced), as numbers."""
    w, k = (list("".join(w)), 10) if unspaced else (w, 5)
    return np.array([zlib.crc32(" ".join(w[i:i + k]).encode()) for i in range(len(w) - k + 1)], dtype=np.uint32)


def same(r: np.ndarray, known: np.ndarray | None) -> bool:
    if known is None or not len(r) or not len(known):
        return False
    at = np.searchsorted(known, r)
    at[at == len(known)] = 0
    return bool((known[at] == r).mean() >= SAME)


def batches(path: Path):
    for b in pq.ParquetFile(path).iter_batches(batch_size=20000):
        yield b.to_pydict()


def count(path: Path, code: str, lid, known: bool, earlier, tracked, collect: bool):
    """(hours by what became of them, the runs of words counted)"""
    hours, seen, new = collections.Counter(), set(), []
    for b in batches(path):
        rows = [(t, float(d or 0), c) for t, d, c in zip(b["text"], b["seconds"], b.get("cer", [None] * len(b["text"])))]
        rows = [(t or "", d) for t, d, c in rows if "cer" not in b or (c and float(c) < MAX_CER)]
        labs = lid.predict([re.sub(r"\s+", " ", t)[:600] for t, _ in rows], k=1)[0] if rows else []
        for (t, d), lab in zip(rows, labs):
            hours["hours"] += d
            w = words(t)
            if not w:
                hours["no_transcript"] += d
                continue
            long = len(w) >= 6 or (code in UNSPACED and len("".join(w)) >= 12)
            if long and known and not counts_as(code, lab[0].removeprefix("__label__")):
                hours["other_language"] += d
                continue
            whole, r = zlib.crc32(" ".join(w).encode()), runs(w, code in UNSPACED)
            if long and whole in seen or same(r, earlier):
                hours["repeated"] += d
                continue
            if long:
                seen.add(whole)
            if same(r, tracked):
                hours["already_counted"] += d
                continue
            hours["counted"] += d
            if collect:
                new.append(np.unique(r))
    return {k: round(v / 3600, 1) for k, v in hours.items()}, (np.unique(np.concatenate(new)) if new else None)


def main(folder: Path, model: str, only: list[str]) -> None:
    import fasttext

    lid = fasttext.load_model(model)
    labels = [x.removeprefix("__label__") for x in lid.labels]
    sets: dict[str, list] = collections.defaultdict(list)
    for repo, name, at, code_of, columns in (
            (WORLD, "WorldSpeech", 1, lambda s: LANGUAGE.get(s, s.split("_")[0]), {"human_transcript": "text", "duration": "seconds"}),
            (EURO, "EuroSpeech", 0, COUNTRY.get, {"human_transcript": "text", "duration_seconds": "seconds", "cer": "cer"})):
        by: dict[str, list] = collections.defaultdict(list)
        for path, size in tree(repo):
            if path.endswith(".parquet"):
                by[path.split("/")[at]].append((path, size))
        for s, files in by.items():
            code = code_of(s)
            if code and s not in NO_AUDIO:
                for c in TWO.get(s, [code]):
                    sets[to_ltdi(c) or c].append((name, s, repo, files, columns))
    done = list(csv.DictReader(OUT.open(encoding="utf-8"))) if only and OUT.exists() else []
    out = [r for r in done if r["language"] not in only]
    for code in only or sorted(sets):
        paths = [(name, s, fetch(folder, f"{name}-{s}", repo, files, columns)) for name, s, repo, files, columns in sets[code]]
        paths.sort(key=lambda x: -x[2].stat().st_size)  # the largest first: a repeat counts in the larger set
        tracked = None
        if code in TRACKED:
            files = [f for f in tree(TRACKED[code]) if f[0].endswith((".parquet", ".tsv"))]
            p = fetch(folder, f"tracked-{code}", TRACKED[code], files, {"sentence" if files[0][0].endswith(".tsv") else "text": "text"})
            tracked = np.unique(np.concatenate([runs(words(t), code in UNSPACED) for b in batches(p) for t in b["text"]]))
        known, earlier = any(counts_as(code, x) for x in labels), None
        for i, (name, s, p) in enumerate(paths):
            hours, new = count(p, code, lid, known, earlier, tracked, collect=i + 1 < len(paths))
            if new is not None:
                earlier = new if earlier is None else np.unique(np.concatenate([earlier, new]))
            out.append({"dataset": name, "set": s, "language": code, **{k: hours.get(k, 0.0) for k in FIELDS[3:]}})
            print(out[-1], flush=True)
    with OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(sorted(out, key=lambda r: (r["language"], r["dataset"], r["set"])))


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2], sys.argv[3:])
