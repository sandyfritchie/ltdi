"""Each language's varieties: dialects and regional forms, from every source, as one list.

  GRN's Registry of Language Varieties (ltdi/collectors/rolv.py; data/sources/rolv_*.csv): each variety's
      name, country and place, other names, and code, with retired codes left out
  Glottolog (pinned release, ltdi/glottolog.py): its dialects, the lowest level of its tree only (its
      dialect groups, Northwest Yoruba say, are made of the dialects listed)

A Glottolog dialect whose name matches a ROLV variety's name or other name in the same language is the
same variety, listed once; one that matches none is added. Each language goes to the Index language it's
scored as (ltdi.crosswalk, and the members a macrolanguage or merge absorbs).

  python -m ltdi.varieties   -> data/varieties.csv, and data/checks/varieties_match.csv (by language: how
                                many varieties each source lists and how many matched; varieties that
                                Glottolog places under another language; codes with no Index language)
"""

from __future__ import annotations

import json
import csv
import re
import unicodedata
from collections import Counter, defaultdict

from . import DATA, read_csv
from .left_out import instead, left_out, without

SOURCES = DATA / "sources"
OUT = DATA / "varieties.csv"
REPORT = DATA / "checks" / "varieties_match.csv"
COLUMNS = ["language", "iso_639_3", "name", "source_name", "country", "location", "rolv_code", "language_tag",
           "glottocode", "other_names", "sources"]


def _read(path) -> list[dict]:
    return read_csv(path)


def key(name: str, drop: set[str] = frozenset()) -> str:
    """A name for matching: no accents, case, punctuation, brackets, the word dialect, or the language's name."""
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\(.*?\)", " ", s)
    words = [w for w in re.split(r"[^a-z0-9]+", s) if w and w not in {"dialect", "dialects", "variety"}]
    return "".join([w for w in words if w not in drop] or words)  # "Yoruba" alone stays Yoruba


def same(a: str, b: str) -> bool:
    """Matching keys, or one the other plus an ending of up to three letters ("Nigeria", "Nigerian English")."""
    if a == b:
        return True
    short, long_ = sorted((a, b), key=len)
    return len(short) >= 5 and long_.startswith(short) and len(long_) - len(short) <= 3


PERIOD = {"old", "middle", "early", "late", "classical", "ancient", "medieval", "archaic", "historical", "modern", "contemporary"}


def historical(name: str, lang: set[str]) -> bool:
    """A stage of the language rather than a variety spoken now: "Middle Cornish", "Early Middle Korean", "Historical
    Baure" (and "Modern Baure", the language itself)
    (not "Middle Ob Khanty", where Middle is part of a place)."""
    w = [x for x in re.split(r"[^a-z]+", unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()) if x]
    i = 0
    while i < len(w) and w[i] in PERIOD:
        i += 1
    return 0 < i < len(w) and set(w[i:]) <= lang


# other names for a language that its varieties' names carry: Guanhua is Mandarin ("Beijing Guanhua" is Beijing)
OTHER_NAMES = {
    "cmn": ["Mandarin", "Guanhua"], "kmr": ["Kurmanji"], "cld": ["Christian"], "lsd": ["Jewish Neo-Aramaic"],
    "pav": ["Wari'"], "dtk": ["Kan"], "myx": ["Lugisu"], "lnd": ["Lundaye", "Lun Daye", "Lun Dayah"],
    "bwi": ["Baniwa"], "cqd": ["Hmong"], "vmf": ["East Franconian", "Franconian"], "bbj": ["Ghomala"],
    "liv": ["Livonian"], "cas": ["Moseten"], "mbn": ["Macaguan", "Macaguane"], "mui": ["Malay"], "pnt": ["Romeyka"],
    "vls": ["West"], "aht": ["Ahtna"], "clc": ["Tsilhqut'in"], "aun": ["Aunalei"], "awi": ["Awin"], "bel": ["Belarusan"],
    "bee": ["Boli"], "bss": ["Bakossi"], "bvb": ["Bobe"], "clm": ["Klallam"], "cuu": ["Tai"],
    "tyr": ["Tai", "Tày"], "egl": ["Romagnolo"], "emi": ["Mussau"], "fuf": ["Fula"], "guu": ["Yanomami"],
    "ike": ["Eskimo"], "kxp": ["Bhil"], "lmn": ["Lamani"], "lud": ["Ludic"], "mdd": ["Mboum"],
    "mfe": ["Mauritian Creole", "Creole"], "mns": ["Vogul"], "ona": ["Selknam"], "ore": ["Maihiki"],
    "oyb": ["Oi"], "qxl": ["Highland"], "qxr": ["Highland"], "sro": ["Campidanese", "Campidenese"],
    "sss": ["So"], "swc": ["Kingwana"], "tmd": ["Waibuk"], "tts": ["Isan"], "won": ["Wonk"],
    "xsu": ["Sanöma"], "ycl": ["Lolopho"], "ywu": ["Yi"], "zau": ["Zanskari"],
}
# a ROLV variety under an older spelling of a Glottolog one's name: listed once, as the newer, the older among its other names
OLDER_SPELLING = {"cmn": {"Hankow": "Wuhan", "Nanking": "Nanjing"}}

# One variety spelled two ways by ROLV and Glottolog (East Godaveri, East Godaweri), reviewed by hand: one row,
# shown with both spellings ("East Godaveri/East Godaweri") so neither is favoured, or with the accents an ASCII
# or garbled copy lost (Camotlán). A row with nothing shown is a pair checked and kept apart (Huzhou, Wuzhou).
SPELLINGS_CSV = DATA.parent / "config" / "variety_spellings.csv"


def spellings() -> tuple[dict[str, dict[str, str]], set[tuple[str, frozenset]]]:
    """({ISO code: {name: the name shown}}, {(ISO code, names) checked and kept apart})"""
    same: dict[str, dict[str, str]] = defaultdict(dict)
    apart: set[tuple[str, frozenset]] = set()
    for r in _read(SPELLINGS_CSV):
        names = r["spellings"].split("; ")
        if r["shown"]:
            same[r["iso_639_3"]].update({n: r["shown"] for n in names})
        else:
            apart.add((r["iso_639_3"], frozenset(names)))
    return same, apart


def one_name(name: str) -> str:
    """A name without commas, so a list of varieties doesn't seem to repeat its first part: "Southern, Pembrokeshire"
    is Pembrokeshire (Southern), and "Leem (Taoih, Upper)" Leem (Upper Taoih)."""
    name = re.sub(r"\(([^(),]+), ([^(),]+)\)", r"(\2 \1)", name)
    return re.sub(r"^([^(),]+), ([^(),]+)$", r"\2 (\1)", name)


def _one_letter(a: str, b: str) -> bool:
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) == 1
    s, l = sorted((a, b), key=len)
    return any(l[:i] + l[i + 1:] == s for i in range(len(l)))


def merge_same(rows: list[dict]) -> list[dict]:
    """One row per name ("Alqosh" and "Christian Alqosh" once the language's word is gone), the first's
    fields filled in from the others and their source names among its other names."""
    norm = lambda n: unicodedata.normalize("NFKD", n).encode("ascii", "ignore").decode().lower()
    kept: dict[str, dict] = {}
    for r in rows:
        k = norm(r["name"])
        if k not in kept:
            kept[k] = r
            continue
        h = kept[k]
        for f in ("country", "location", "rolv_code", "language_tag", "glottocode"):
            h[f] = h[f] or r[f]
        names = [x for x in (h["other_names"].split("; ") if h["other_names"] else [])]
        for n in [r["source_name"], *(r["other_names"].split("; ") if r["other_names"] else [])]:
            if n and n not in names and n != h["source_name"]:
                names.append(n)
        h["other_names"] = "; ".join(names)
        h["sources"] = "; ".join(sorted(set(h["sources"].split("; ")) | set(r["sources"].split("; ")), key=["rolv", "glottolog"].index))
    return list(kept.values())


def without_language(name: str, languages: list[str]) -> str:
    """The variety's name without its language's, so a list doesn't repeat it: "Kenyan English" is Kenyan,
    "Ijebu Yoruba" Ijebu, "Spanish of Equatorial Guinea" Equatorial Guinea. Empty for a name that is only
    the language's ("Andi of Andi", "Nuclear Botlikh"), which says nothing about a variety."""
    phrases = []
    for lang in languages:
        lang = re.sub(r"\s*\(.*?\)", "", lang).strip()
        if not lang:
            continue
        head, comma, rest = lang.partition(", ")
        phrases += [lang, f"{rest} {head}"] if comma else [lang]
        phrases.append(head if comma else lang.split()[-1])  # its main word: Punjabi in "Punjabi, Western"
    out = name.strip().rstrip(".")
    for ph in sorted(set(phrases), key=len, reverse=True):
        # at the start, with the word joining it to the rest: "Spanish of", "Fula de", "Batanga ba"
        out = re.sub(rf"^{re.escape(ph)}\s+(of|from|in|de|del|da|das|do|dos|ba)\s+", " ", out, flags=re.I)
        out = re.sub(rf"(?<![\w'])({re.escape(ph)})(?![\w'])", " ", out, flags=re.I)
    out = re.sub(r"\s+", " ", re.sub(r"\(\s*\)", " ", out)).strip(" -,:.")
    out = re.sub(r"\s+([,)])", r"\1", out)
    # what's left of a bracket the language's name was taken from: "Andahuaylas ( : Ayacucho)" is Andahuaylas (Ayacucho)
    out = re.sub(r"\(\s*[,:;&/-]\s*", "(", out)
    out = re.sub(r"\s*[,:;&/-]\s*\)", ")", out)
    out = re.sub(r"\s*\(\s*\)", "", out)
    if out != name.strip().rstrip("."):  # what joined it to the language's name goes too: "Hoava & Kusaghe" is Hoava
        out = re.sub(r"^[&/]\s*|\s*[&/]$", "", out)
    # "Tehuelche del Norte" is Norte, so ROLV's "Amuzgo, Guerrero: del Norte" is too
    out = re.sub(r"^(of|from|de|del|da|das|do|dos)\s+(?=[^\W\d_a-z])", "", out)
    if re.fullmatch(r"(?i)(nuclear|of|from|in)?", out):
        return ""
    # only a bracket left: the name was the language's own, told apart from another's by a place or family
    # ("Yau (Morobe Province)", "Kamas (Uralic)"), or ROLV's variety named for the language ("Kimiiru: Meru")
    if re.fullmatch(r"\([^()]*\)", out):
        return ""
    # a word that names nothing on its own: the whole name stays ("Karata village", "Luang island")
    if out.lower() in {"village", "island", "dialect", "speech", "variety"}:
        return name
    return out


def words(name: str) -> set[str]:
    return set(re.split(r"[^a-z0-9]+", unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower())) - {""}


def _prefix(name: str) -> tuple[str, str]:
    """("Yoruba-Akoko", "Ibaka") for "Yoruba-Akoko: Ibaka"; ("", name) without a colon."""
    head, sep, tail = name.rpartition(": ")
    return (head, tail) if sep else ("", name)


def display_names(names: list[str], language: set[str] = frozenset()) -> list[str]:
    """Each ROLV variety's name without the language's own prefix, which most of them share ("Yoruba: Egba"
    is Egba); another follows in brackets, less any part that repeats the language's ("Yoruba-Akoko: Ibaka"
    is Ibaka (Akoko)). A prefix made only of words from the language's names (`language`) goes too: "Gaelic, Irish:
    Ulster" is Ulster, "Lahu: Shi: Balan" Balan."""
    heads = Counter(h for h, _ in map(_prefix, names) if h)
    main = heads.most_common(1)[0][0] if heads else ""
    out = []
    for n in names:
        h, t = _prefix(n)
        if not h or h == main or (language and words(h) <= language):
            out.append(t)
        else:
            out.append(f"{t} ({re.sub(rf'^{re.escape(main)}[- ]', '', h) if main else h})")
    return out


def rolv() -> list[dict]:
    """ROLV's current varieties, with their other names; a code whose latest change retired it is left out."""
    codes = _read(SOURCES / "rolv_codes.csv")
    last: dict[str, dict] = {}
    for r in sorted(_read(SOURCES / "rolv_changes.csv"), key=lambda r: r["Date"]):
        last[r["ROLVCode"]] = r
    alt: dict[str, list[str]] = defaultdict(list)
    for r in _read(SOURCES / "rolv_alternate_names.csv"):
        alt[r["ROLVCode"]].append(r["AlternateName"].strip())
    out = []
    for r in codes:
        if last.get(r["ROLVCode"], {}).get("ChangeType") == "R":
            continue
        out.append(r | {"alt": [a for a in dict.fromkeys(alt[r["ROLVCode"]]) if a and a != r["VarietyName"]]})
    return out


def glottolog() -> tuple[dict[str, list[dict]], dict[str, str]]:
    """({ISO 639-3: its Glottolog dialects at the lowest level}, {glottocode: ISO 639-3} for every dialect)."""
    from .glottolog import _root, classification
    rows = _read(_root() / "cldf/languages.csv")
    iso = {r["ID"]: r["ISO639P3code"] for r in rows if r["Level"] == "language" and r["ISO639P3code"]}
    path = classification()
    dialects = [r for r in rows if r["Level"] == "dialect" and r["Language_ID"] in iso]
    parents = {path[r["ID"]][-1] for r in dialects if path.get(r["ID"])}
    by: dict[str, list[dict]] = defaultdict(list)
    for r in dialects:
        if r["ID"] not in parents:
            by[iso[r["Language_ID"]]].append(r)
    return by, {r["ID"]: iso[r["Language_ID"]] for r in dialects}


def index_code(iso: str, scored: set[str]) -> str | None:
    from .backbone import absorbed_by
    from .crosswalk import to_ltdi
    code = to_ltdi(iso) or iso
    code = absorbed_by().get(code, code)
    return code if code in scored else None


class _Names:
    """Each language's names, in ROLV, Glottolog and OTHER_NAMES."""

    def __init__(self, R: dict, G: dict):
        from .glottolog import names as gnames
        glot_name = gnames()
        # its name's words, left out when matching ("Ila (Yoruba)" is Ila, "Ijebu Yoruba" Ijebu)
        self.words = {iso: words(rs[0]["LanguageName"]) for iso, rs in R.items()}
        # its names, left out of its varieties' names as shown
        self.full: dict[str, list[str]] = defaultdict(list)
        for iso, rs in R.items():
            self.full[iso].append(rs[0]["LanguageName"])
        for iso, gs in G.items():
            name = glot_name.get(gs[0]["Language_ID"], "")
            self.words.setdefault(iso, set()).update(words(name))
            self.full[iso].append(name)
        for iso, names in OTHER_NAMES.items():
            self.full[iso] += names
        langs = json.loads((DATA / "languages.json").read_text(encoding="utf-8"))
        self.main = {l["code"]: l["name"] for l in langs}
        self.alt = {l["code"]: {w for a in l.get("alt_names") or [] for w in words(a)} for l in langs}


ROW = dict.fromkeys(("country", "location", "rolv_code", "language_tag", "glottocode", "other_names"), "")


def without_left_out(rows: list[dict]) -> list[dict]:
    """The rows without the names communities reject (ltdi/left_out.py); one whose name was only that goes."""
    for r in rows:
        codes = {r["iso_639_3"], r["language"]}
        if left_out(r["name"], *codes):
            r["name"] = without(r["name"], *codes)
        if left_out(r["source_name"], *codes):
            if word := instead(r["source_name"], *codes):
                r["other_names"] = "; ".join(filter(None, [r["other_names"], word]))
            r["source_name"] = r["name"]
        r["other_names"] = "; ".join(n for n in r["other_names"].split("; ") if n and not left_out(n, *codes))
    return [r for r in rows if r["name"]]


def rolv_rows(iso: str, code: str | None, rs: list[dict], names: _Names) -> tuple[list[dict], dict[str, dict]]:
    """(ROLV's varieties of a language, {each of their names as a key: its row})"""
    drop = names.words.get(iso, set())
    rows, seen = [], {}
    for r, name in zip(rs, display_names([r["VarietyName"] for r in rs], drop | names.alt.get(code, set()))):
        row = {**ROW, "language": code or "", "iso_639_3": iso, "name": without_language(name, names.full[iso]) if name else "",
               "source_name": r["VarietyName"], "country": r["CountryCode"].lower(), "location": r["LocationName"], "rolv_code": r["ROLVCode"],
               "language_tag": r["LanguageTag"], "other_names": "; ".join(r["alt"]), "sources": "rolv"}
        if new := OLDER_SPELLING.get(iso, {}).get(row["name"]):
            row["other_names"] = "; ".join(filter(None, [row["name"], row["other_names"]]))
            row["name"] = new
        rows.append(row)  # one that is only the language's name is matched, then left out
        for n in [r["VarietyName"], _prefix(r["VarietyName"])[1], row["name"], *r["alt"], *(_prefix(a)[1] for a in r["alt"])]:
            if k := key(n, drop):
                seen.setdefault(k, row)
    return rows, seen


def add_glottolog(iso: str, code: str | None, gs: list[dict], rows: list[dict], seen: dict[str, dict], names: _Names) -> int:
    """Match Glottolog's dialects of a language to the rows by name, adding those with no match; returns how
    many matched."""
    drop, matched = names.words.get(iso, set()), 0
    for g in sorted(gs, key=lambda g: g["Name"]):
        if historical(g["Name"], drop):
            continue
        k = key(g["Name"], drop)
        hit = k and (seen.get(k) or next((v for s_, v in seen.items() if same(k, s_)), None))
        if hit:
            if not hit["glottocode"]:
                hit["glottocode"], hit["sources"] = g["ID"], "rolv; glottolog"
                matched += 1
            continue
        row = {**ROW, "language": code or "", "iso_639_3": iso, "name": without_language(g["Name"], names.full[iso]),
               "source_name": g["Name"], "glottocode": g["ID"], "sources": "glottolog"}
        rows.append(row)
        if k:
            seen[k] = row
    return matched


def near_spellings(iso: str, listed: list[dict], apart: set) -> list[str]:
    """Names a letter apart from the two sources, not yet reviewed in config/variety_spellings.csv."""
    ks, out = [(key(r["name"]), r) for r in listed], []
    for i, (a, ra) in enumerate(ks):
        for b, rb in ks[i + 1:]:
            if len(a) >= 6 and _one_letter(a, b) and ra["sources"] != rb["sources"] \
                    and {"rolv", "glottolog"} <= set((ra["sources"] + "; " + rb["sources"]).split("; ")) and (iso, frozenset({ra["name"], rb["name"]})) not in apart:
                out.append(f"{ra['name']} ({ra['sources']}) and {rb['name']} ({rb['sources']})")
    return out


def build(scored: set[str]) -> tuple[list[dict], list[dict]]:
    """(the varieties table, the match report)"""
    R = defaultdict(list)
    for r in rolv():
        R[r["LanguageCode"]].append(r)
    G, _ = glottolog()
    names = _Names(R, G)
    out, report = [], []
    say = lambda iso, code, kind, detail: report.append({"iso_639_3": iso, "language": code or "", "kind": kind, "detail": detail})
    spelled, apart = spellings()
    rolv_keys: dict[str, set[str]] = defaultdict(set)  # every ROLV name and other name -> ISO, for the other-language check
    for iso in sorted(set(R) | set(G)):
        code = index_code(iso, scored)
        rows, seen = rolv_rows(iso, code, R.get(iso, []), names)
        for k in seen:
            rolv_keys[k].add(iso)
        matched = add_glottolog(iso, code, G.get(iso, []), rows, seen, names)
        for r in rows:
            r["name"] = one_name(spelled.get(iso, {}).get(r["name"], r["name"]))
        # one named only for the language ("Dombe" under Dombe) says nothing of a variety
        listed = merge_same(without_left_out([r for r in rows if r["name"] and not r["source_name"].lower().startswith("nuclear ")
                                              and key(r["name"]) != key(names.main.get(code, ""))]))
        for detail in near_spellings(iso, listed, apart):
            say(iso, code, "spelling to review", detail)
        out += listed
        say(iso, code, "counts", f"rolv {len(R.get(iso, []))}, glottolog {len(G.get(iso, []))}, matched {matched}, listed {len(rows)}")
        if not code:
            say(iso, code, "no Index language", f"{len(rows)} varieties not shown")
    # a Glottolog dialect that matches a ROLV variety of another language only: the language boundary is uncertain
    for iso, gs in G.items():
        for g in gs:
            k = key(g["Name"], names.words.get(iso, set()))
            others = rolv_keys.get(k, set())
            if len(k) >= 4 and others and iso not in others and not left_out(g["Name"], iso):
                say(iso, index_code(iso, scored), "other language in ROLV", f"{g['Name']} ({g['ID']}) is under {', '.join(sorted(others))} in ROLV")
    out.sort(key=lambda r: (r["language"] or "~", r["iso_639_3"], r["name"].lower()))
    return out, report


def read() -> dict[str, list[dict]]:
    """{Index code: its varieties}, from data/varieties.csv (empty if not built)."""
    if not OUT.exists():
        return {}
    by: dict[str, list[dict]] = defaultdict(list)
    for r in _read(OUT):
        if r["language"]:
            by[r["language"]].append(r)
    return dict(by)


def main() -> None:
    import json
    scored = {l["code"] for l in json.loads((DATA / "scores.json").read_text(encoding="utf-8"))["languages"]}
    rows, report = build(scored)
    with OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, COLUMNS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    with REPORT.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, ["iso_639_3", "language", "kind", "detail"], lineterminator="\n")
        w.writeheader()
        w.writerows(report)
    shown = [r for r in rows if r["language"]]
    src = Counter(r["sources"] for r in shown)
    print(f"wrote {OUT.name}: {len(shown)} varieties of {len({r['language'] for r in shown})} Index languages "
          f"({', '.join(f'{k} {v}' for k, v in sorted(src.items()))}); {len(rows) - len(shown)} under no Index language")


if __name__ == "__main__":
    main()
