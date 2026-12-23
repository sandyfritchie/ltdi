"""Language areas for the map's tier view, from Glottography.

Glottography's digitisation of Asher & Moseley's *Atlas of the World's Languages* (2007), contemporary
version: where each language is spoken today as the atlas drew it (English across Australia, Spanish
and Portuguese across much of South America). The same source the glossodesy project uses, in its
other version. Each area is linked to Glottolog, and through LinguaMeta's glottocodes to an LTDI
language (members absorbed into a macrolanguage or merged language count for it).

Where Glottography's digitisation of Wikipedia's list of official languages by country and territory
(2024) matches the language's countries clearly better, that is used instead: English across the countries
where it's official (India, Nigeria, the Philippines...), not only where the atlas draws it as the main
language. "Better" is scored against LinguaMeta's countries and speakers: recall is the share of speakers in
the countries an area covers; precision is the share of the area that its speakers could fill, counting in
each country at most the share of its land that their share of its people would (so a whole-country area
for a minority language, Hindi across India, or Bolivia's 36 official languages across Bolivia, scores low).
The official-language area is used where its F-score beats the atlas's by SWITCH_MARGIN and is at least
SWITCH_MIN.

A few large languages that none of these maps, or that the atlas draws as another language (Galician as Spanish),
get an assumed area: the outline of the country or the provinces where they're spoken (ASSUMED).

Areas are projected to the site's Equal Earth basemap and simplified for a world map (about half a
pixel at its 1000-pixel width, ~20 km). Equal Earth keeps areas true, so the share of the map each
tier covers is also its share of the land drawn.

Run:  python -m ltdi.areas   (clones the two Glottography datasets into .cache; needs shapely)
Writes data/areas.json: {"paths": {code: SVG path}, "area": {code: square pixels},
                         "labels": {country: [[code, x, y, square pixels], ...]},
                         "official": [codes whose area is the official-language one],
                         "assumed": [codes whose area is an outline of countries or provinces]}
"""

from __future__ import annotations

import json
import subprocess

from . import CACHE, DATA, read_csv
from .geo import LAT_MIN, to_svg

REPO = "https://github.com/Glottography/asher2007world"
TAG = "v2.0"
FILE = "cldf/contemporary/languages.geojson"
OFFICIAL_REPO = "https://github.com/Glottography/wikipedia2024officiallang"
OFFICIAL_TAG = "v2.0"
OFFICIAL_FILE = "cldf/languages.geojson"
# Regional Glottography CLDF atlases used ONLY for languages absent from Asher & Moseley (2007)
# contemporary and qualifying official-language areas; ordered broadly by coverage/recency.
REGIONAL_REPOS = [
    ("https://github.com/Glottography/wurm1981pacific", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/carling2025diacl", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/bowern2021australia", "v2.0.2", "cldf/languages.geojson"),
    ("https://github.com/Glottography/haynie2019modern", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/goddard1999native", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/queixalos2000linguas", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/edwards2020metathesis", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/grierson1903lsi", "v2.0.1", "cldf/languages.geojson"),
    ("https://github.com/Glottography/eriksen2011nature", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/suttles1985northwest", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/rantanen2021uralic", "v3.0", "cldf/languages.geojson"),
    # Britain before Indo-European: the latter draws Scots over the Gaelic-speaking Highlands
    ("https://github.com/Glottography/dedio2019britain", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/bouckaert2012indoeuropean", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/messineo2011aproximacion", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/steever2019dravidian", "v2.0", "cldf/languages.geojson"),
    ("https://github.com/Glottography/allen2016resource", "v2.0", "cldf/languages.geojson"),
]
SWITCH_MARGIN = 0.15  # F-score the official-language area must gain over the atlas's
SWITCH_MIN = 0.3
FALLBACK_MIN = 0.1  # for a language the atlases don't draw at all
# always drawn across the countries where they're official, as on both maps the atlas draws them only where
# they're the main language (Arabic, the standard language, not at all: the atlas draws the spoken varieties)
ALWAYS_OFFICIAL = {"en", "fr", "es", "pt", "ar"}
# Where the main atlas draws only a speck, or somewhere else, and another one has the language where it's spoken: the
# ones to use instead, together ("official": the official-language map; "atlas": the main one)
PREFER = {
    "ba": ["carling2025diacl"], "bej": ["carling2025diacl"], "bho": ["carling2025diacl"], "kg": ["carling2025diacl"],
    "ku": ["carling2025diacl"], "oc": ["carling2025diacl"], "wuu": ["carling2025diacl"], "pa": ["carling2025diacl"],
    "af": ["carling2025diacl", "atlas"], "gno": ["grierson1903lsi"], "mag": ["grierson1903lsi"], "mai": ["grierson1903lsi"],
    "phr": ["grierson1903lsi"], "pnb": ["grierson1903lsi"], "fa": ["official"], "fil": ["official"], "ur": ["official", "atlas"],
    "mic": ["goddard1999native"], "chp": ["goddard1999native"], "ikt": ["goddard1999native"], "cod": ["queixalos2000linguas"],
    "wca": ["queixalos2000linguas"], "mdf": ["rantanen2021uralic"],
}
# No area at all: the only ones are outside the countries where the language is spoken, or far from it (the dot stays)
NOT_DRAWN = {
    "peh", "yoy", "shx", "rnd", "gft", "cyb", "xpk", "ybn", "wyr", "mei", "knn", "abv", "cbv", "tav", "cnc", "tch", "ojc", "bdl",
    # where it was once spoken, not where it is or last was: Sanskrit, Yiddish, and peoples moved in North America
    "sa", "yi", "ofo", "akz", "cku", "mik", "umu", "apl", "qua", "sac", "mus",
}
# Languages no atlas maps, or maps nowhere near where they're spoken (Egyptian Arabic in 5% of Egypt), drawn
# as the outline of where they're widely spoken: a country (ISO 3166), or
# provinces of one (ISO 3166-2, from Natural Earth); "atlas": with the atlas's own area
ASSUMED = {
    "pcm": ["ng"],  # Nigerian Pidgin
    # Arabic varieties, which the atlas draws in a few large blocks
    "ary": ["ma"], "arq": ["dz"], "aeb": ["tn"], "ayl": ["ly"], "arz": ["eg"],  # Moroccan, Algerian, Tunisian, Libyan, Egyptian
    "acm": [f"IQ-{p}" for p in ("AN", "BA", "BB", "BG", "DI", "DQ", "KA", "MA", "MU", "NA", "QA", "WA")],  # Mesopotamian: central and southern Iraq
    "mey": ["mr"],  # Hassaniya Arabic
    "kri": ["sl"],  # Krio
    "jam": ["jm"],  # Jamaican Creole
    "trf": ["tt"],  # Trinidadian Creole
    "srn": ["sr"],  # Sranan Tongo
    "cjy": ["CN-SX"],  # Jin Chinese: Shanxi
    "tts": [f"TH-{n}" for n in (*range(30, 50),)],  # Northeastern Thai: Isan's twenty provinces
    # Bavarian: Austria but Vorarlberg, Bavaria and South Tyrol
    "bar": [*(f"AT-{n}" for n in (1, 2, 3, 4, 5, 6, 7, 9)), "DE-BY", "IT-BZ"],
    "scn": [f"IT-{p}" for p in ("AG", "CL", "CT", "EN", "ME", "PA", "RG", "SR", "TP")],  # Sicilian: Sicily
    "sc": [f"IT-{p}" for p in ("CA", "CI", "NU", "OG", "OR", "OT", "SS", "VS")],  # Sardinian: Sardinia
    "apc": ["lb", "sy", "jo", "ps"],  # Levantine Arabic
    "apd": ["sd"],  # Sudanese Arabic
    "afb": ["kw", "qa", "ae", "SA-04"],  # Gulf Arabic, with Saudi Arabia's Eastern Province
    "ayp": ["IQ-NI", "IQ-SD", "atlas"],  # North Mesopotamian Arabic, with Nineveh and Saladin
    "avl": ["EG-SIN", "EG-JS", "atlas"],  # Eastern Egyptian Bedawi Arabic, with Sinai
    "om": ["ET-OR"],  # Oromo: Oromia
    "wo": ["sn", "atlas"],  # Wolof
    "aln": ["XK", "AL-02", "AL-07", "AL-08", "AL-09", "AL-10"],  # Gheg Albanian: Kosovo and northern Albania
    "nod": [f"TH-{n}" for n in (50, 51, 52, 54, 55, 56, 57, 58)],  # Northern Thai
    "ctg": ["BD-B"], "syl": ["BD-G", "atlas"],  # Chittagonian, Sylheti: their divisions
    "ay": ["BO-L", "BO-O", "PE-PUN"],  # Aymara: the altiplano (the official-language map has all of Bolivia)
    "gn": ["py"],  # Guarani, likewise
    "nyn": [f"UG-{n}" for n in (325, 402, 410, 411, 416, 417, 422, 424, 425)],  # Nyankole: Ankole's districts
    "cgg": [f"UG-{n}" for n in (404, 412, 414)],  # Chiga: Kigezi
    "ffm": ["ML-5", "atlas"],  # Maasina Fulfulde: Mopti
    "gl": ["ES-C", "ES-LU", "ES-OR", "ES-PO"],  # Galician: Galicia
}
# Areas cut to the countries where the language is spoken, as the atlas's run far beyond them
CUT = {"aao": ["dz", "ne"], "ars": ["sa"],  # Algerian Saharan and Najdi Arabic
       "kr": ["ng", "ne", "cm"], "dje": ["ne", "bj", "ng"], "da": ["dk"], "pa": ["in"],  # Kanuri, Zarma, Danish, Punjabi in Gurmukhi
       # drawn as one language by the atlas
       "sr": ["rs", "ba", "me"], "hr": ["hr", "ba"], "bs": ["ba"], "cnr": ["me"]}
PROVINCES = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_1_states_provinces.geojson"
SMALL = 3.0  # square pixels: a regional atlas's area this small is taken where the atlas's is too small to draw
TOLERANCE = 0.5  # pixels at the basemap's 1000-pixel width
MIN_AREA = 0.3   # square pixels: smaller fragments are dropped


def source(repo: str = REPO, tag: str = TAG, file: str = FILE) -> dict:
    root = CACHE / repo.rsplit("/", 1)[-1]
    if not (root / file).exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "clone", "-q", "--depth", "1", "--branch", tag, "--filter=blob:none",
                        "--no-checkout", repo, str(root)], check=True)
        subprocess.run(["git", "-C", str(root), "sparse-checkout", "set", "--no-cone", file], check=True)
        subprocess.run(["git", "-C", str(root), "checkout", "-q", tag], check=True)
    return json.loads((root / file).read_text(encoding="utf-8"))


def province_outlines() -> dict:
    path = CACHE / PROVINCES.rsplit("/", 1)[-1]
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        subprocess.run(["curl", "-sfL", "-o", str(path), PROVINCES], check=True)
    return json.loads(path.read_text(encoding="utf-8"))


def fit(lang: dict, geom, shapes: dict, tree, codes: list, population: dict) -> float:
    """F-score of an area against the language's countries and speakers (module docstring)."""
    sp = {c["code"]: c.get("speakers") or 0 for c in lang.get("countries", [])}
    total = sum(sp.values())
    cover = {}
    for i in tree.query(geom):
        a = geom.intersection(shapes[codes[i]]).area
        if a > 0:
            cover[codes[i]] = a
    area = sum(cover.values())
    if not area or not sp:
        return 0.0
    covered = {c for c, a in cover.items() if a >= 0.05 * shapes[c].area or a >= 0.2 * area}
    recall = (sum(v for c, v in sp.items() if c in covered) / total) if total else len(covered & set(sp)) / len(sp)
    share = lambda c: min(1.0, sp.get(c, 0) / population[c]) if population.get(c) else float(c in sp)
    precision = sum(min(a, share(c) * shapes[c].area) for c, a in cover.items()) / area
    return 2 * precision * recall / (precision + recall) if precision + recall else 0.0


def glottocode_to_ltdi() -> dict[str, str]:
    from .backbone import records
    from .crosswalk import to_ltdi
    from .glottolog import classification

    out = {}
    if (DATA / "languages.json").exists():
        for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8")):
            if l.get("glottocode"):
                out.setdefault(l["glottocode"], l["code"])
    for code, rec in records().items():
        gc, ltdi = rec.get("glottocode"), to_ltdi(code)
        if gc and ltdi:
            out.setdefault(gc, ltdi)
    # Dialect-level polygons map up to their parent language when the dialect itself isn't in LTDI
    parent_of = classification()
    for gc, ancestors in parent_of.items():
        if gc in out:
            continue
        for anc in reversed(ancestors):
            if anc in out:
                out[gc] = out[anc]
                break
    return out


def project(geom):
    """Lon/lat geometry -> basemap pixels, cropped where the basemap is."""
    from shapely import box
    from shapely.ops import transform

    geom = geom.intersection(box(-180, LAT_MIN, 180, 90))
    return transform(lambda xs, ys: tuple(zip(*(to_svg(x, y) for x, y in zip(xs, ys)))), geom)


def svg_path(geom) -> str:
    def ring(coords):
        pts = [f"{x:.1f},{y:.1f}" for x, y in coords[:-1]]
        return "M" + "L".join(pts) + "Z" if len(pts) >= 3 else ""

    polys = getattr(geom, "geoms", [geom])
    out = []
    for p in polys:
        if p.geom_type != "Polygon" or p.area < MIN_AREA:
            continue
        out.append(ring(list(p.exterior.coords)))
        out += [ring(list(r.coords)) for r in p.interiors if abs(r.envelope.area) >= MIN_AREA]
    return "".join(out)


# Atlas areas drawn for one language that LTDI counts as several: each gets the whole area
SHARED = {"sout1528": ["sr", "hr", "bs", "cnr"],  # Serbian-Croatian-Bosnian
          # and areas filed under a group's code, for the language of that name in it
          "kuru1301": ["kru"], "dann1241": ["dnj"], "kuii1252": ["uki"], "akla1240": ["akl"], "iran1262": ["ilp"],
          "sula1248": ["szn"], "bowa1234": ["kxr"], "shen1251": ["scv"]}

LABELS_PER_COUNTRY = 15
MIN_LABEL_AREA = 0.5  # square pixels of a language's area inside a country


def labels(areas: dict) -> dict[str, list]:
    """{country: [[code, x, y, square pixels], ...]}: for the languages whose areas reach into each
    country, the most central point of their largest piece there (polylabel), largest first, so the
    map can name a chosen country's languages where they're spoken in it (English in the US)."""
    from shapely import STRtree
    from shapely.ops import polylabel
    from .geo import country_shapes

    from shapely import make_valid
    from shapely.geometry import MultiPolygon

    def flat(g):
        return [q for p in getattr(g, "geoms", [g]) for q in (flat(p) if hasattr(p, "geoms") else [p])]

    def polygons(g):  # valid, polygons only (simplifying can leave a ring touching itself)
        parts = [q for p in flat(g) if p.geom_type == "Polygon" for q in flat(make_valid(p)) if q.geom_type == "Polygon"]
        return MultiPolygon(parts).buffer(0) if parts else None

    areas = {c: p for c, g in areas.items() if (p := polygons(g)) is not None}
    codes = list(areas)
    tree = STRtree([areas[c] for c in codes])
    out = {}
    from .geo import basemap
    basemap("50m", 2)  # detailed country shapes, so small countries (Andorra, Singapore) get labels too
    for a2, shape in sorted(country_shapes().items()):
        shape = polygons(shape)
        if shape is None:
            continue
        rows = []
        for i in tree.query(shape):
            if codes[i] in ASSUMED and a2 not in [c[:2].lower() for c in ASSUMED[codes[i]]] and "atlas" not in ASSUMED[codes[i]]:  # a sliver over the border, not somewhere it's drawn
                continue
            inter = areas[codes[i]].intersection(shape)
            if inter.is_empty or inter.area < min(MIN_LABEL_AREA, 0.1 * shape.area):
                continue
            polys = [g for g in getattr(inter, "geoms", [inter]) if g.geom_type == "Polygon"]
            if not polys:
                continue
            pt = polylabel(max(polys, key=lambda g: g.area), tolerance=0.2)
            rows.append([codes[i], round(pt.x, 1), round(pt.y, 1), round(inter.area, 1)])
        rows.sort(key=lambda r: (-r[3], r[0]))
        if rows:
            out[a2] = rows[:LABELS_PER_COUNTRY]
    return out


def gather(fc: dict, langs: dict, to_code: dict) -> tuple[dict[str, list], int]:
    """({LTDI code: its shapes in an atlas}, how many of the atlas's areas are no LTDI language's)"""
    from shapely.geometry import shape

    by_code, unmatched = {}, 0
    for f in fc["features"]:
        gc = f["properties"].get("cldf:languageReference")
        codes = [c for c in SHARED.get(gc) or [to_code.get(gc)] if c in langs]
        if not codes or not f.get("geometry"):
            unmatched += 1
            continue
        for code in codes:
            by_code.setdefault(code, []).append(shape(f["geometry"]).buffer(0))
    return by_code, unmatched


def prepare(geoms):
    """Shapes joined, projected and simplified for the map."""
    from shapely.ops import unary_union

    return project(unary_union(geoms)).simplify(TOLERANCE, preserve_topology=True)


class Areas:
    """The area chosen for each language, step by step (module docstring)."""

    def __init__(self):
        from shapely import STRtree

        from .geo import basemap, country_shapes

        self.langs = {l["code"]: l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))}
        self.to_code = glottocode_to_ltdi()
        basemap()
        self.shapes = {k: v.buffer(0) for k, v in country_shapes().items()}
        self.ccodes = list(self.shapes)
        self.tree = STRtree([self.shapes[c] for c in self.ccodes])
        path = DATA / "countries.csv"
        self.population = {r["country"]: float(r["value"]) for r in read_csv(path)
                           if r["indicator"] == "population" and r["value"]} if path.exists() else {}
        self.chosen: dict[str, object] = {}
        self.official: list[str] = []  # those whose area is the official-language one
        self.sources: dict[str, dict[str, list]] = {}  # each atlas's shapes, for PREFER

    def fit(self, code: str, geom) -> float:
        return fit(self.langs[code], geom.buffer(0), self.shapes, self.tree, self.ccodes, self.population)

    def atlas(self) -> int:
        """Asher & Moseley's areas; returns how many match no language."""
        self.sources["atlas"], unmatched = gather(source(), self.langs, self.to_code)
        self.chosen = {code: prepare(g) for code, g in self.sources["atlas"].items()}
        return unmatched

    def official_where_better(self) -> None:
        self.sources["official"], _ = gather(source(OFFICIAL_REPO, OFFICIAL_TAG, OFFICIAL_FILE), self.langs, self.to_code)
        for code, geoms in sorted(self.sources["official"].items()):
            alt = prepare(geoms).buffer(0)
            f_atlas = self.fit(code, self.chosen[code]) if code in self.chosen else 0.0
            f_alt = self.fit(code, alt)
            if code in ALWAYS_OFFICIAL or (f_alt >= SWITCH_MIN and f_alt > f_atlas + SWITCH_MARGIN):
                self.chosen[code] = alt
                self.official.append(code)
                print(f"  {code}: official-language area ({f_alt:.2f}) over the atlas's ({f_atlas:.2f})")

    def regional(self) -> int:
        """Regional atlases, for languages without an area that can be drawn; returns how many they add."""
        added = 0
        for repo, tag, path in REGIONAL_REPOS:
            name, here = repo.rsplit("/", 1)[-1], 0
            self.sources[name], _ = gather(source(repo, tag, path), self.langs, self.to_code)
            for code, geoms in self.sources[name].items():
                if code in self.chosen and svg_path(self.chosen[code]):
                    continue
                g = prepare(geoms)
                # where the atlas has it, but too small to draw: a small area, or one that fits its speakers, not the
                # whole of a territory it was once spoken across (Arapaho)
                if code in self.chosen and g.area > SMALL and self.fit(code, g) < FALLBACK_MIN:
                    continue
                if svg_path(g):
                    self.chosen[code] = g
                    here += 1
            added += here
            print(f"  +{here} from {name} ({tag})")
        return added

    def official_fallback(self) -> None:
        """A language with no other area keeps its official-language one at a looser fit (Aymara across Bolivia)."""
        for code in sorted(set(self.sources["official"]) - set(self.chosen)):
            alt = prepare(self.sources["official"][code]).buffer(0)
            if self.fit(code, alt) >= FALLBACK_MIN:
                self.chosen[code] = alt
                self.official.append(code)

    def by_hand(self) -> None:
        """The languages whose area is chosen by hand: PREFER, ASSUMED, CUT and NOT_DRAWN."""
        from shapely.geometry import shape
        from shapely.ops import unary_union

        for code, names in PREFER.items():
            self.chosen[code] = prepare([g for n in names for g in self.sources[n][code]])
            if "official" in names and code not in self.official:
                self.official.append(code)
        provinces = {}
        for f in province_outlines()["features"]:
            provinces.setdefault(f["properties"]["iso_3166_2"], []).append(shape(f["geometry"]).buffer(0))
        for code, places in ASSUMED.items():
            whole = [self.shapes[p] for p in places if p in self.shapes]
            parts = [g for p in places if p not in self.shapes and p != "atlas"
                     for g in provinces.get(p) or [x for k, v in provinces.items() if (k or "").startswith(p + "-") for x in v]]
            own = [self.chosen[code].buffer(0)] if "atlas" in places else []
            self.chosen[code] = unary_union(whole + own + ([prepare(parts)] if parts else []))
            if code in self.official:
                self.official.remove(code)
        for code, countries in CUT.items():
            self.chosen[code] = self.chosen[code].buffer(0).intersection(unary_union([self.shapes[c] for c in countries]))
        for code in NOT_DRAWN:
            self.chosen.pop(code, None)


def main() -> None:
    a = Areas()
    unmatched = a.atlas()
    a.official_where_better()
    added = a.regional()
    a.official_fallback()
    a.by_hand()
    drawn = {code: (p, g) for code, g in sorted(a.chosen.items()) if (p := svg_path(g))}
    out = {"paths": {c: p for c, (p, _) in drawn.items()}, "area": {c: round(g.area, 1) for c, (_, g) in drawn.items()},
           "labels": labels({c: g for c, (_, g) in drawn.items()}), "official": a.official, "assumed": sorted(ASSUMED)}
    (DATA / "areas.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    size = (DATA / "areas.json").stat().st_size
    print(f"areas for {len(drawn)} languages (+{added} regional; {unmatched} atlas areas not matched), {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
