"""The public site's pages: the home page, a page for every language at /language/<code>, pages for the
About and Opportunities views at /about and /opportunities, a 404 page and the sitemap.

The site is one app. build_site writes its parts as files the browser caches between pages and visits
(app.css, app.js and data/index.js, each linked with its content hash so a new edition is picked up at
once), and a small home page that loads them. Each language then gets its own small page,
site/language/<code>.html, served by GitHub Pages at /language/<code>: the same app, with the
language's own title, description, link preview and canonical address, so search engines can find it
and a shared link shows the language rather than the home page. The app reads the address and opens
the language. 404.html is the app too, so an unknown address opens the ranking.

The language pages and the sitemap are written when the site is published (pages.yml runs
python -m ltdi.pages), not committed: they come from the committed data, and there are 7,450.

The preview (site/artifact.html) keeps everything inline and uses #lang-<code>, since it can't serve paths."""

from __future__ import annotations

import hashlib
import json
import re
import shutil
from html import escape

from . import DATA
from .build_site import NOT_PLACES, SHARD_SIZE, SITE, add_census

SITE_URL = "https://langtechindex.org"
# The GoatCounter site code (https://<code>.goatcounter.com) that counts visits on the public site, or ""
# for none. Only the public pages get it, not the preview.
GOATCOUNTER = "langtechindex"


def _counter() -> str:
    if not GOATCOUNTER:
        return ""
    return ('<script>window.goatcounter = {no_onload: true}</script>\n'  # the app counts each view itself
            f'<script data-goatcounter="https://{GOATCOUNTER}.goatcounter.com/count" async '
            'src="https://gc.zgo.at/count.js"></script>\n')


def _v(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:10]


def write_app(page: str, data_js: str, jsonld: str = "") -> str:
    """Split the assembled page (site/src assembled, with its data) into app.css, app.js and data/index.js plus
    the home page's HTML; write them and return the home page. jsonld: the Dataset description for search
    engines (dataset_jsonld), on the home page only."""
    head, _, body = page.partition('<div class="wrap">')
    css = re.search(r"<style>(.*?)</style>", head, re.S)
    js = body[body.rindex("<script>") + len("<script>"):body.rindex("</script>")]
    js = re.sub(r"^\s*//.*\n", "", js, flags=re.M)  # its comments are in site/src/js: a sixth of the download
    skeleton = body[:body.index('<script id="ltdi-data"')]
    # the site serves its own fonts (tools/web_fonts.py) in place of Google Fonts, which the preview keeps
    fonts = SITE / "src" / "fonts.css"
    if fonts.exists():
        head = re.sub(r'<link rel="preconnect" href="https://fonts\.(googleapis|gstatic)\.com"[^>]*>\n', "", head)
        head = re.sub(r'<link rel="stylesheet" href="https://fonts\.googleapis\.com/[^"]*">\n',
                      '<link rel="preload" href="/fonts/source-sans-3-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>\n'
                      '<link rel="preload" href="/fonts/archivo-latin.woff2" as="font" type="font/woff2" crossorigin>\n', head)
    files = {"app.css": (fonts.read_text(encoding="utf-8") if fonts.exists() else "") + css.group(1), "app.js": js, "data/index.js": data_js}
    for name, text in files.items():
        (SITE / name).write_text(text, encoding="utf-8")
    v = {k: _v(t) for k, t in files.items()}
    head = head.replace(css.group(0), f'<link rel="stylesheet" href="/app.css?v={v["app.css"]}">')
    head = head.replace('<meta name="claude:viewport-fit-sides" content="cover">\n', "")  # the preview's, not the site's
    # the Opportunities and About tabs link to their own pages (write_view_pages), which search engines can
    # find; the preview, which can't serve paths, keeps their # addresses
    skeleton = skeleton.replace('href="#opportunities" id="tab-opportunities"', 'href="/opportunities" id="tab-opportunities"')
    skeleton = skeleton.replace('href="#about" id="tab-about"', 'href="/about" id="tab-about"')
    html = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
            '<base href="/">\n' + head + jsonld + '</head>\n<body>\n<div class="wrap">' + skeleton
            + _counter()
            + f'<script src="/data/index.js?v={v["data/index.js"]}"></script>\n'
            + f'<script src="/app.js?v={v["app.js"]}"></script>\n</body>\n</html>\n')
    (SITE / "index.html").write_text(html, encoding="utf-8")
    not_found = re.sub(r'(<main id="view"[^>]*>)<h2 class="sronly">.*?(?=<noscript>)', r"\1", strip_jsonld(html), flags=re.S)  # Home's opening isn't its
    not_found = not_found.replace("<title>", '<meta name="robots" content="noindex">\n<title>', 1)
    (SITE / "404.html").write_text(not_found, encoding="utf-8")
    return html


def home_hero(home: dict) -> str:
    """Home's opening (build_site.home_opening), in the page so it shows before the app loads; the app then draws the
    same (homeHero in home.js), in the same place."""
    return ('<h2 class="sronly">Home</h2><div class="home-hero"><p class="home-lede">' + home["lede"] + '</p><div class="home-story">'
            + "".join(f"<p>{x}</p>" for x in home["story"]) + "</div></div>")


def language_head(l: dict, tiers: dict, n_ranked: int) -> str:
    """A language page's heading, likewise: its name, codes, rank, tier and score (language() in language.js)."""
    code = lambda x: f'<span class="code">{escape(x)}</span>'
    auto = " · ".join(n for _, n in l["autonyms"]) if l.get("autonyms") else l.get("autonym")
    auto = f'<span class="auto" lang="{escape(l["code"])}">{escape(auto)}</span> ' if auto and auto != l["name"] else ""
    rank = f"{'=' if l.get('tied') else ''}#{l['rank']:,} of {n_ranked:,}" if l.get("rank") else "Extinct · not ranked"
    codes = " · ".join(code(x) for x in (l["code"], l.get("iso_639_3"), l.get("glottocode")) if x)
    return (f'<div class="lhead lang"><div class="lmain"><h2>{escape(l["name"])} {auto}<span class="codesline"><span class="codes">{codes}</span>'
            # the shortlist button's place, so nothing moves when the app puts it there
            '<button type="button" class="slbtn inl" disabled aria-hidden="true">+</button></span></h2></div>'
            f'<div class="lscore"><div class="lsc-top"><div class="lsub"><div class="lrk"><div class="lrank">{rank}</div>'
            f'<span class="tier {escape(l["tier"])}">{escape(tiers.get(l["tier"], l["tier"]))}</span></div></div><div class="big">{l["ltdi"]:.3f}</div></div></div></div>')


LICENCE_URL = "https://creativecommons.org/licenses/by-sa/4.0/"  # the data's licence (CC BY-SA 4.0)


def dataset_jsonld(edition: str, n_ranked: int) -> str:
    """schema.org Dataset markup for the home page, so Google Dataset Search and other search engines can
    list the Index with its edition, licence and downloads."""
    d = {
        "@context": "https://schema.org", "@type": "Dataset",
        "name": "Language Technology Development Index (LTDI)", "alternateName": "LTDI",
        "description": (f"Scores for {n_ranked:,} living languages on technology support (keyboards, "
                        "speech-to-text, text-to-speech, translation, language models, OCR, spelling and grammar, "
                        "interfaces, voice assistants, language identification and locale data) and open data "
                        "(web text, parallel text, speech, Wikipedia and treebanks), plus gaps and opportunities. "
                        "Every value links to its source."),
        "url": f"{SITE_URL}/", "sameAs": "https://github.com/sandyfritchie/ltdi",
        "version": edition, "dateModified": edition, "license": LICENCE_URL, "isAccessibleForFree": True,
        "creator": {"@type": "Person", "name": "Sandy Ritchie"},
        "keywords": ["language technology", "low-resource languages", "underrepresented languages", "digital language support",
                     "speech recognition", "machine translation", "language data", "linguistic diversity"],
        "spatialCoverage": "Worldwide", "inLanguage": "en",
        "variableMeasured": ["LTDI score", "Data availability", "Technology support", "Tier", "Rank"],
        "distribution": [
            {"@type": "DataDownload", "name": "Scores", "encodingFormat": "text/csv",
             "contentUrl": f"{SITE_URL}/data/ltdi-{edition}.csv"},
            {"@type": "DataDownload", "name": "Services offering each language", "encodingFormat": "text/csv",
             "contentUrl": f"{SITE_URL}/data/ltdi-{edition}-services.csv"},
            {"@type": "DataDownload", "name": "JSON API", "encodingFormat": "application/json",
             "contentUrl": f"{SITE_URL}/api/v1/index.json"}],
    }
    text = json.dumps(d, ensure_ascii=False, indent=1).replace("</", "<\\/")
    return f'<script type="application/ld+json">\n{text}\n</script>\n'


def strip_jsonld(html: str) -> str:
    """The page without the home page's Dataset markup (language pages, the 404 page)."""
    return re.sub(r'<script type="application/ld\+json">.*?</script>\n', "", html, count=1, flags=re.S)


# Languages with their own link-preview card (site/og/<code>.png, drawn at publish time by
# tools/og_image.py --languages): every ranked language with at least this many speakers. The rest use the
# site's card (site/og.png).
CARD_MIN_SPEAKERS = 100_000


def has_card(l: dict) -> bool:
    return bool(l.get("rank")) and (l.get("speakers") or 0) >= CARD_MIN_SPEAKERS


def _meta(html: str, title: str, description: str, url: str, static: str, image: tuple[str, str] | None = None) -> str:
    t, d, u = escape(title, quote=True), escape(description, quote=True), escape(url, quote=True)
    subs = [(r"<title>.*?</title>", f"<title>{t}</title>"),
            (r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{d}">'),
            (r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{t}">'),
            (r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{d}">'),
            (r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{u}">'),
            (r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{u}">'),
            (r'(<main id="view"[^>]*>).*?</main>', static)]  # the view's tag kept, its content replaced
    if image:  # the language's own card
        subs += [(r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{escape(image[0], quote=True)}">'),
                 (r'<meta property="og:image:alt" content="[^"]*">', f'<meta property="og:image:alt" content="{escape(image[1], quote=True)}">')]
    for pat, rep in subs:
        html, n = re.subn(pat, lambda m, r=rep: m.group(1) + r + "</main>" if m.re.groups else r, html, count=1, flags=re.S)
        assert n == 1, pat
    return html


def _people(n: float | None) -> str:
    if not n:
        return ""
    for div, unit in ((1e9, " billion"), (1e6, " million"), (1e3, ",000")):
        if n >= div or (div == 1e6 and n >= 999_500):  # 999,960 reads 1 million, not 1,000,000
            v = n / div
            return f"{v:,.0f}{unit}" if unit == ",000" else f"{v:.1f}".rstrip("0").rstrip(".") + unit
    return f"{n:,.0f}"


def describe(l: dict, cfg: dict, n_ranked: int) -> tuple[str, str, str]:
    """A language page's title, description and the text shown before the app opens."""
    tiers = {k: t for k, t, *_ in cfg["tiers"]["cutoffs"]} | {k: t for k, t, *_ in cfg["tiers"]["stages"]}
    techs = cfg["dimensions"]["tech"]["technologies"]
    name, tier = l["name"], tiers.get(l["tier"], l["tier"])
    d, t = l["dimensions"]["data"]["score"], l["dimensions"]["tech"]["score"]
    title = f"{name}: language technology support · LTDI"
    spk = _people(l.get("speakers"))
    where = f"ranked {l['rank']:,} of {n_ranked:,}" if l.get("rank") else "not ranked (no longer spoken)"
    desc = (f"{name}{f' ({spk} speakers)' if spk else ''}: LTDI {l['ltdi']:.3f}, {where}, {tier} tier. "
            f"Data availability {d:.2f}, technology support {t:.2f}.")
    # locale data isn't a service
    offered = [techs[k]["label"] for k, v in (l.get("levels") or {}).items() if v in ("full", "part") and "indicator" not in techs[k]]
    countries = [c["name"] for c in l.get("countries", []) if not c.get("census_only") and c.get("code") not in NOT_PLACES][:5]
    static = (language_head(l, tiers, n_ranked) + '<noscript><div class="static">'
              f"<p>{escape(desc)}</p>"
              + (f"<p>Spoken in {escape(', '.join(countries))}.</p>" if countries else "")
              + (f"<p>Commercial services cover: {escape(', '.join(offered))}.</p>" if offered else "")
              + f'<p>Enable JavaScript for the full profile, or download all scores as '
                f'<a href="/data/ltdi-{cfg["meta"]["edition"]}.csv">CSV</a> and this language as '
                f'<a href="/api/v1/languages/{escape(l["code"])}.json">JSON</a>.</p></div></noscript>')
    return title, desc, static


# The views with their own page as well as their # address: (path, title, description, static text)
def view_pages(scores: dict, n_ranked: int) -> list[tuple[str, str, str, str]]:
    """About and Opportunities: their own addresses (/about, /opportunities), so search engines can find
    them; the app opens the view as it does at /#about. Each says what it is before the app opens."""
    ed = scores["edition"]
    csv_link = f'<a href="/data/ltdi-{ed}.csv">CSV file</a>'
    about_desc = (f"How the Language Technology Development Index scores {n_ranked:,} living languages on data and "
                  "technology: sources, methodology, tiers and caveats.")
    about = (f'<noscript><div class="static"><h2>About the Index</h2><p>{escape(about_desc)}</p>'
             "<p>Each language is scored from 0 to 1 on open data (web text, parallel text, speech, Wikipedia "
             "and treebanks) and technology support (keyboards, speech-to-text, text-to-speech, translation, "
             "language models, OCR, spelling and grammar, interfaces, voice assistants, language identification and CLDR "
             "locale data). The two dimensions are combined with a geometric mean so a gap in either pulls the "
             "score down.</p>"
             f"<p>Enable JavaScript for the full methodology. Edition {escape(ed)} scores are available as a "
             f'{csv_link} (CC BY-SA 4.0), with all code and data on '
             '<a href="https://github.com/sandyfritchie/ltdi">GitHub</a>.</p></div></noscript>')
    # the languages first in the Opportunities view as it opens: ranked by the people their opportunities
    # would reach in five years, varieties of a written standard left out (the view's switch is off), the
    # languages with only a documentation card at the end, and each with all its cards
    opps = [(o.get("priority_5y") or o.get("priority") or 0, l, o) for l in scores["languages"]
            if not (l.get("written_in") and not l.get("shares_written")) for o in l.get("opportunities") or []]
    opps.sort(key=lambda x: (-x[0], x[1]["code"], x[2].get("key", "")))
    groups: dict[str, tuple[dict, list]] = {}
    for _, l, o in opps:
        groups.setdefault(l["code"], (l, []))[1].append(o)
    top = [g for g in groups.values() if not all(o.get("key") == "document" for o in g[1])][:20]
    n_all = sum(len(l.get("opportunities") or []) for l in scores["languages"])
    n_langs = sum(1 for l in scores["languages"] if l.get("opportunities"))
    opp_desc = (f"Where builders, researchers and funders can make the most difference: {n_all:,} gaps in "
                f"language technology and data across {n_langs:,} languages, ranked by reach.")
    items = "".join(f'<li><a href="/language/{escape(l["code"])}">{escape(l["name"])}</a>: '
                    + escape("; ".join(o.get("short") or o["title"] for o in os)) + "</li>" for l, os in top)
    opp = (f'<noscript><div class="static"><h2>Opportunities</h2><p>{escape(opp_desc)}</p><ol>{items}</ol>'
           "<p>Enable JavaScript for filters, evidence and starter kits.</p></div></noscript>")
    return [("about", "About · Language Technology Development Index", about_desc, about),
            ("opportunities", "Opportunities · Language Technology Development Index", opp_desc, opp)]


def language_page(l: dict, home: str, cfg: dict, n_ranked: int, detail: str = "") -> str:
    """One language's page: the app's page with its own title, description, preview and summary."""
    title, desc, static = describe(l, cfg, n_ranked)
    image = (f"{SITE_URL}/og/{l['code']}.png", f"{l['name']}: LTDI {l['ltdi']:.3f}, rank {l['rank']:,} of {n_ranked:,}") if has_card(l) else None
    page = _meta(home, title, desc, f"{SITE_URL}/language/{l['code']}", static, image)
    if detail:  # the file with its details, fetched along with the app rather than once that has started
        page = page.replace('<link rel="stylesheet"', f'<link rel="preload" href="{detail}" as="fetch" crossorigin>\n<link rel="stylesheet"', 1)
    if l.get("extinct"):  # kept for links and search on the site, but not offered to search engines
        page = page.replace("<title>", '<meta name="robots" content="noindex">\n<title>', 1)
    return page


def write_language_pages() -> int:
    """site/language/<code>.html for every language, and site/sitemap.xml (needs data/scores.json and
    the home page from build_site)."""
    scores = json.loads((DATA / "scores.json").read_text(encoding="utf-8"))
    add_census(scores)
    cfg = scores["config"]
    cfg["meta"]["edition"] = scores["edition"]
    home = (SITE / "index.html").read_text(encoding="utf-8")
    n_ranked = sum(1 for l in scores["languages"] if l.get("rank"))
    urls = [f"{SITE_URL}/"]
    for path, title, desc, static in view_pages(scores, n_ranked):
        url = f"{SITE_URL}/{path}"
        (SITE / f"{path}.html").write_text(_meta(strip_jsonld(home), title, desc, url, static), encoding="utf-8")
        urls.append(url)
    home = strip_jsonld(home)  # the Dataset markup is the home page's
    out = SITE / "language"
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    v = re.search(r'"v":"([0-9a-f]+)"', (SITE / "data" / "index.js").read_text(encoding="utf-8")).group(1)
    shard = {c: i // SHARD_SIZE for i, c in enumerate(sorted(l["code"] for l in scores["languages"]))}  # as core.js finds it
    for l in scores["languages"]:
        detail = f"/data/lang/{shard[l['code']]}.json?v={v}"
        (out / f"{l['code']}.html").write_text(language_page(l, home, cfg, n_ranked, detail), encoding="utf-8")
        if not l.get("extinct"):
            urls.append(f"{SITE_URL}/language/{l['code']}")
    ed = scores["edition"]
    (SITE / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"  <url><loc>{u}</loc><lastmod>{ed}</lastmod></url>\n" for u in urls) + "</urlset>\n", encoding="utf-8")
    return len(scores["languages"])


def main() -> None:
    n = write_language_pages()
    print(f"wrote {n:,} language pages to site/language, site/about.html, site/opportunities.html and site/sitemap.xml")


if __name__ == "__main__":
    main()
