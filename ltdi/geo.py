"""Map data: a point for every LinguaMeta language, and a world basemap.

Run:  python -m ltdi.geo
Writes:
  data/world_languages.json  [code, name, x, y, speakers] for every individual language with a location
  data/borders.json          {"countries", "other"}: Natural Earth 50m outlines, for the map zoomed to
                             chosen countries
  data/basemap.json          {"width", "height", "path", "countries", "regions"}: Natural Earth countries
                             (110m, via world-atlas), projected to Equal Earth as one SVG path, each
                             country's outline and the box to frame it, and the box for each region

A language's point is LinguaMeta's geolocation for its origin country where
config/language_overrides.csv gives one, otherwise for the country with the most
speakers. Macrolanguages are left out of the background layer (their members
are plotted), except where they are scored languages (config/macrolanguages.csv or
config/language_overrides.csv), which take a member's location where they have none.
"""

from __future__ import annotations

import io
import json
import math
import subprocess
import tarfile

from . import CACHE, CONFIG, DATA, read_csv
from .http import fetch

WORLD_ATLAS = "https://registry.npmjs.org/world-atlas/-/world-atlas-2.0.2.tgz"
WIDTH = 1000

# Equal Earth projection (Šavrič, Patterson & Jenny 2018)
A1, A2, A3, A4 = 1.340264, -0.081106, 0.000893, 0.003796
M = math.sqrt(3) / 2


def equal_earth(lon: float, lat: float) -> tuple[float, float]:
    lam, phi = math.radians(lon), math.radians(lat)
    th = math.asin(M * math.sin(phi))
    t2 = th * th
    t6 = t2 * t2 * t2
    x = lam * math.cos(th) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)))
    y = th * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))
    return x, y


XMAX = equal_earth(180, 0)[0]
YMAX = equal_earth(0, 90)[1]
SCALE = WIDTH / (2 * XMAX)
LAT_MIN = -58  # crop Antarctica and the far south
HEIGHT = round((YMAX - equal_earth(0, LAT_MIN)[1]) * SCALE + 1)


def to_svg(lon: float, lat: float) -> tuple[float, float]:
    x, y = equal_earth(lon, lat)
    return round((x + XMAX) * SCALE, 1), round((YMAX - y) * SCALE, 1)


def basemap(scale: str = "110m", digits: int | None = None) -> dict:
    """The world map: 110m for the world view; 50m (with digits=2) for the borders and coasts drawn
    when the map is zoomed to a chosen country (data/borders.json)."""
    with tarfile.open(fileobj=io.BytesIO(fetch(WORLD_ATLAS))) as t:
        topo = json.load(t.extractfile(f"package/countries-{scale}.json"))
    fmt = (lambda v: f"{v:g}") if digits is None else (lambda v: f"{round(v, digits):g}")
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)

    def ring(idx: list[int]) -> list[tuple[float, float]]:
        out = []
        for i in idx:
            pts = arcs[i] if i >= 0 else arcs[~i][::-1]
            out.extend(pts if not out else pts[1:])
        return out

    parts = []
    by_country: dict[str, list[list[tuple[float, float]]]] = {}
    shapes: dict[str, list] = {}  # country -> polygons -> rings (shell first)
    for geom in topo["objects"]["countries"]["geometries"]:
        if geom.get("id") == "010" or geom.get("properties", {}).get("name") == "Antarctica":
            continue
        polys = geom["arcs"] if geom["type"] == "MultiPolygon" else [geom["arcs"]]
        a2 = _alpha2(geom.get("id"))
        for poly in polys:
            kept: list = []
            if a2:
                shapes.setdefault(a2, []).append(kept)
            for r in poly:
                lonlat = ring(r)
                lons = [lon for lon, _ in lonlat]
                if min(lat for _, lat in lonlat) < LAT_MIN:
                    continue  # rings reaching into the cropped far south
                if max(lons) - min(lons) > 270:  # wraps the date line (Russia's Chukotka, Fiji): unwrap past 180°
                    lonlat = [(lon + 360 if lon < 0 else lon, lat) for lon, lat in lonlat]
                pts = [to_svg(lon, lat) for lon, lat in lonlat] if digits is None else \
                      [((x + XMAX) * SCALE, (YMAX - y) * SCALE) for x, y in (equal_earth(lo, la) for lo, la in lonlat)]
                if digits is not None and len(pts) > 3:  # the detailed map: drop points closer than a 25th of a pixel to the line
                    from shapely.geometry import LineString
                    pts = list(LineString(pts).simplify(0.02).coords)
                if len(pts) > 2:
                    parts.append("M" + "L".join(f"{fmt(x)},{fmt(y)}" for x, y in pts) + "Z")
                    if a2:
                        by_country.setdefault(a2, []).append(pts)
                        kept.append(pts)
    global COUNTRY_SHAPES
    COUNTRY_SHAPES = shapes
    return {"width": WIDTH, "height": HEIGHT, "path": "".join(parts), "countries": _country_views(by_country)}


COUNTRY_SHAPES: dict | None = None


def write_borders() -> dict:
    """data/borders.json: Natural Earth 50m country outlines, for the map zoomed to chosen countries
    (fetched by the page only then): {"countries": {code: SVG path}, "other": SVG path} (other: places
    with no ISO code, such as Kosovo and Somaliland)."""
    detail = basemap("50m", 2)
    mine = set().union(*(set(v["outline"].split("Z")) for v in detail["countries"].values()))
    other = "".join(r + "Z" for r in detail["path"].split("Z") if r and r not in mine)
    out = {"countries": {k: v["outline"] for k, v in detail["countries"].items()}, "other": other}
    (DATA / "borders.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    basemap()  # back to the world map's shapes for anything that follows
    return detail["countries"]


def simplify_path(path: str, tolerance: float, digits: int = 1) -> str:
    """An SVG path of straight-line rings (M...L...Z), each simplified (Douglas-Peucker: no point moves
    more than `tolerance` map units) and rounded to `digits` decimals; rings left with fewer than three
    points keep their first three."""
    out = []
    for ring in path.split("Z"):
        pts = [tuple(map(float, p.split(","))) for p in ring.replace("M", "L").split("L") if p]
        if len(pts) < 3:
            continue
        keep, stack, t2 = {0, len(pts) - 1}, [(0, len(pts) - 1)], tolerance * tolerance
        while stack:
            a, b = stack.pop()
            (x1, y1), (x2, y2) = pts[a], pts[b]
            dx, dy = x2 - x1, y2 - y1
            n = dx * dx + dy * dy or 1e-12
            far, at = -1.0, -1
            for i in range(a + 1, b):
                x, y = pts[i]
                t = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / n))
                e = (x1 + t * dx - x) ** 2 + (y1 + t * dy - y) ** 2
                if e > far:
                    far, at = e, i
            if at > 0 and far > t2:
                keep.add(at)
                stack += [(a, at), (at, b)]
        kept = [pts[i] for i in sorted(keep)]
        if len(kept) < 3:
            kept = pts[:3]
        q: list[str] = []
        for x, y in kept:
            p = f"{round(x, digits):g},{round(y, digits):g}"
            if not q or q[-1] != p:
                q.append(p)
        if len(q) >= 3:
            out.append("M" + "L".join(q) + "Z")
    return "".join(out)


def country_shapes() -> dict:
    """{country: shapely geometry in basemap pixels}, for the areas step's labels."""
    from shapely.geometry import MultiPolygon, Polygon
    if COUNTRY_SHAPES is None:
        basemap()
    out = {}
    for a2, polys in COUNTRY_SHAPES.items():
        ps = [Polygon(rings[0], rings[1:]).buffer(0) for rings in polys if rings]
        parts = [q for p in ps for q in getattr(p, "geoms", [p]) if q.geom_type == "Polygon"]
        if parts:
            out[a2] = MultiPolygon(parts).buffer(0)
    return out


def _alpha2(numeric: str | None) -> str | None:
    """ISO 3166 alpha-2 code (lower case, as LinguaMeta writes them) for world-atlas's numeric id."""
    import pycountry  # only this step needs it: pip install pycountry
    c = pycountry.countries.get(numeric=numeric) if numeric else None
    return c.alpha_2.lower() if c else None


FRAME_MIN_SHARE = 0.01  # of the largest polygon's area: smaller islands don't widen a country's frame
FRAME_REACH = 0.6       # of the frame's size: how far away a large polygon can be and still join it
FRAME_REACH_MIN = 8     # pixels (about 300 km): an archipelago of small islands is framed whole
FRAME_MAIN_ONLY = {"us", "no"}  # framed on the mainland: the contiguous US (not Alaska), Norway (not Svalbard)


def _frame(rings: list, a2: str = "") -> list[float]:
    """The box a country is framed by: its largest polygon, grown to take in the other large ones near it
    (New Zealand's two main islands, Indonesia's, Great Britain and Northern Ireland), but not distant
    ones (French Guiana, Alaska) or small islands (the Canaries, the Galápagos)."""
    def extent(r):
        xs, ys = [x for x, _ in r], [y for _, y in r]
        return [min(xs), min(ys), max(xs), max(ys)]

    def area(r):
        return abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(r, r[1:] + r[:1]))) / 2

    sizes = [area(r) for r in rings]
    big = max(range(len(rings)), key=sizes.__getitem__)
    box, left = extent(rings[big]), [i for i in range(len(rings)) if i != big and sizes[i] >= FRAME_MIN_SHARE * sizes[big]]
    if a2 in FRAME_MAIN_ONLY:
        left = []
    grown = True
    while grown:
        grown = False
        for i in list(left):
            e, reach = extent(rings[i]), max(FRAME_REACH_MIN, FRAME_REACH * max(box[2] - box[0], box[3] - box[1]))
            gap = max(box[0] - e[2], e[0] - box[2], box[1] - e[3], e[1] - box[3], 0)
            if gap <= reach:
                box = [min(box[0], e[0]), min(box[1], e[1]), max(box[2], e[2]), max(box[3], e[3])]
                left.remove(i)
                grown = True
    return box


def _country_views(by_country: dict[str, list[list[tuple[float, float]]]]) -> dict[str, dict]:
    """Country -> {"box": [x0, y0, x1, y1], "outline": SVG path}: the box frames the country's main land
    (_frame), the outline is all of it."""
    return {a2: {"box": [round(v, 1) for v in _frame(rings, a2)],
                 "outline": "".join("M" + "L".join(f"{x:g},{y:g}" for x, y in r) + "Z" for r in rings)}
            for a2, rings in by_country.items()}


def linguameta_dir():
    """LinguaMeta's data folder, from a sparse clone at the pinned commit (backbone.LINGUAMETA_COMMIT)."""
    from .backbone import LINGUAMETA_COMMIT
    repo = CACHE / "url-nlp"
    if not repo.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "clone", "-q", "--filter=blob:none", "--sparse",
                        "https://github.com/google-research/url-nlp", str(repo)], check=True)
        subprocess.run(["git", "-C", str(repo), "sparse-checkout", "set", "linguameta/data"], check=True)
    if subprocess.run(["git", "-C", str(repo), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip() != LINGUAMETA_COMMIT:
        subprocess.run(["git", "-C", str(repo), "fetch", "-q", "--filter=blob:none", "origin", LINGUAMETA_COMMIT], check=True)
        subprocess.run(["git", "-C", str(repo), "checkout", "-q", LINGUAMETA_COMMIT], check=True)
    return repo / "linguameta" / "data"


def point(d: dict, origin: str | None = None) -> tuple[float, float] | None:
    geo = [(l.get("locale", {}).get("iso_3166_code"), l["geolocation"], l.get("speaker_data", {}).get("number_of_speakers") or 0)
           for l in d.get("language_script_locale", []) if l.get("geolocation", {}).get("latitude") is not None]
    if not geo:
        return None
    if origin:
        for cc, g, _ in geo:
            if cc == origin:
                return g["latitude"], g["longitude"]
    cc, g, _ = max(geo, key=lambda x: x[2])
    return g["latitude"], g["longitude"]


def country_point(records: dict[str, dict], country: str) -> tuple[float, float] | None:
    best = None
    for d in records.values():
        for l in d.get("language_script_locale", []):
            g = l.get("geolocation", {})
            n = l.get("speaker_data", {}).get("number_of_speakers") or 0
            if l.get("locale", {}).get("iso_3166_code") == country and g.get("latitude") is not None \
                    and (best is None or n > best[0]):
                best = (n, (g["latitude"], g["longitude"]))
    return best[1] if best else None


# What the map shows when a region is chosen: lon/lat boxes framing each M49 region's land (config/m49_regions.csv)
REGION_VIEW = {
    "Africa": (-20, -36, 55, 38),
    "North Africa": (-18, 8, 40, 38),            # with Sudan
    "Sub-Saharan Africa": (-20, -36, 55, 25),
    "East Africa": (20, -27, 60, 18),            # Eritrea to Madagascar and Zimbabwe
    "Central Africa": (8, -19, 32, 24),          # M49's Middle Africa: Chad to Angola
    "Southern Africa": (11, -35, 33, -17),
    "West Africa": (-18, 3, 16, 28),             # Senegal to Niger (Cape Verde lies off the frame)
    "Americas": (-170, -56, -30, 72),
    "Latin America and the Caribbean": (-118, -56, -33, 33),
    "Caribbean": (-86, 10, -59, 28),
    "Central America": (-118, 7, -77, 33),       # with Mexico
    "South America": (-82, -56, -34, 13),
    "North America": (-170, 24, -20, 75),        # with Greenland
    "Asia": (25, -11, 150, 56),                  # Turkey to Japan and Indonesia (Russia is in Europe)
    "Central Asia": (46, 35, 88, 56),
    "East Asia": (73, 18, 146, 54),
    "Southeast Asia": (92, -11, 141, 29),
    "South Asia": (44, 5, 98, 40),               # with Iran and Afghanistan
    "West Asia": (25, 12, 63, 43),               # Turkey and the Caucasus to Yemen
    "Europe": (-25, 34, 65, 72),                 # to the Urals; the region's Siberian languages lie beyond
    "Eastern Europe": (12, 40, 65, 70),
    "Northern Europe": (-25, 49, 32, 72),
    "Southern Europe": (-10, 34, 30, 48),
    "Western Europe": (-6, 42, 17, 56),
    "Oceania": (110, -48, 180, 2),
    "Australia and New Zealand": (110, -48, 180, -9),
    "Melanesia": (130, -23, 180, 0),
    "Micronesia": (130, -2, 180, 22),
    "Polynesia": (-180, -28, -128, -1),          # east of the date line
}


def region_views() -> dict[str, dict]:
    """Region group -> {"box": [x0, y0, x1, y1], "outline": SVG path}: its lon/lat frame on the basemap
    (curved, as Equal Earth bends meridians) and the box around it."""
    out = {}
    for name, (w, s, e, n) in REGION_VIEW.items():
        ring = [to_svg(lon, s) for lon in range(w, e + 1)] + [to_svg(e, lat) for lat in range(s, n + 1)] + \
               [to_svg(lon, n) for lon in range(e, w - 1, -1)] + [to_svg(w, lat) for lat in range(n, s - 1, -1)]
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        out[name] = {"box": [min(xs), min(ys), max(xs), max(ys)],
                     "outline": "M" + "L".join(f"{x},{y}" for x, y in ring) + "Z"}
    return out


def main() -> None:
    from .backbone import records as backbone_records, scope as backbone_scope
    from .glottolog import coordinates as glotto_coords

    slice_rows = {r["code"]: r for r in read_csv(CONFIG / "language_overrides.csv")}
    records = backbone_records()

    by_gc, by_iso = glotto_coords()
    in_scope = set(backbone_scope(records))
    corrected = {r["code"]: (float(r["latitude"]), float(r["longitude"])) for r in read_csv(CONFIG / "map_points.csv")}
    langs_by_code = {l["code"]: l for l in json.loads((DATA / "languages.json").read_text(encoding="utf-8"))} \
        if (DATA / "languages.json").exists() else {}

    out = []
    for code, d in records.items():
        scope = d.get("language_scope", {}).get("scope")
        if scope == "MACROLANGUAGE" and code not in slice_rows and code not in in_scope:
            continue
        origin = (slice_rows.get(code) or {}).get("origin") or None
        p = point(d, origin)
        if p is None:  # fall back to a member language's location (e.g. macrolanguages)
            for m in d.get("individual_language_bcp_47_codes", []):
                if m in records and (p := point(records[m])):
                    break
        if p is None:  # fall back to Glottolog 5.4 coordinates by glottocode, then ISO 639-3
            lang_meta = langs_by_code.get(code, {})
            gc = d.get("glottocode") or lang_meta.get("glottocode") or ""
            iso = (d.get("iso_639_3_code") or lang_meta.get("iso_639_3") or "").lower()
            p = by_gc.get(gc) or by_iso.get(iso)
            if p is None:
                for m in d.get("individual_language_bcp_47_codes", []):
                    md = records.get(m, {})
                    p = by_gc.get(md.get("glottocode") or "") or by_iso.get((md.get("iso_639_3_code") or "").lower())
                    if p is not None:
                        break
        if p is None:  # no point at all: where the most-spoken language of the origin or primary country sits
            cc = origin or (langs_by_code.get(code, {}).get("countries") or [{}])[0].get("code")
            if cc:
                p = country_point(records, cc)
        p = corrected.get(code, p)  # placed far from where the language is spoken in the source
        if p is None:
            continue
        name = next((n["name"] for n in d.get("name_data", []) if n.get("bcp_47_code") == "en" and n.get("is_canonical")),
                    next((n["name"] for n in d.get("name_data", []) if n.get("bcp_47_code") == "en"), code))
        lang = langs_by_code.get(code)  # the name and count its own page has, corrections included
        x, y = to_svg(p[1], max(p[0], LAT_MIN))
        out.append([code, lang["name"] if lang else name, x, y, (lang["speakers"] if lang else d.get("total_population")) or 0])
    (DATA / "world_languages.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    detailed = write_borders()
    world = basemap()
    # countries too small for the 110m map (Andorra, Singapore, Malta...) take their frame from 50m
    world["countries"] = {k: v for k, v in detailed.items() if k not in world["countries"]} | world["countries"]
    (DATA / "basemap.json").write_text(json.dumps(world | {"regions": region_views()}), encoding="utf-8")
    missing = [c for c in slice_rows if c not in {r[0] for r in out}]
    print(f"{len(out)} language points; basemap written; scored languages without a point: {missing or 'none'}")


if __name__ == "__main__":
    main()
