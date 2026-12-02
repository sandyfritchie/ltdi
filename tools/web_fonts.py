"""The site's web fonts, served from langtechindex.org itself rather than Google Fonts (so no visitor's
address goes to a third party, and no second server is waited on): the faces the site uses, in the
same subsets Google serves (each downloaded only for pages with characters in its range).

    npm install --prefix /tmp/webfonts @fontsource-variable/archivo @fontsource/source-sans-3 @fontsource/ibm-plex-mono
    pip install fonttools brotli
    python tools/web_fonts.py /tmp/webfonts/node_modules

writes site/fonts/*.woff2 (with the fonts' licences) and site/src/fonts.css, which ltdi.pages puts at the
top of app.css. The preview (site/artifact.html) keeps Google Fonts: its host serves fonts only from there.
Archivo is cut to the widths and weights the site uses (75-100%, 500-800), as Google's link asks for."""

from __future__ import annotations

import io
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site" / "fonts"

# family, package, files' stem, [(weight, style)], subsets
FACES = [
    ("Source Sans 3", "@fontsource/source-sans-3", "source-sans-3", [("400", "normal"), ("600", "normal"), ("400", "italic")],
     ["cyrillic-ext", "cyrillic", "greek-ext", "greek", "vietnamese", "latin-ext", "latin"]),
    ("IBM Plex Mono", "@fontsource/ibm-plex-mono", "ibm-plex-mono", [("400", "normal"), ("500", "normal")],
     ["cyrillic-ext", "cyrillic", "vietnamese", "latin-ext", "latin"]),
]
ARCHIVO_SUBSETS = ["vietnamese", "latin-ext", "latin"]


def ranges(css: str) -> dict[str, str]:
    """unicode-range of each subset, from a fontsource stylesheet's comments ("/* x-latin-ext-400-normal */")."""
    out = {}
    for name, rng in re.findall(r"/\* ([\w-]+) \*/\s*@font-face\s*{[^}]*?unicode-range:\s*([^;]+);", css):
        out[name] = rng.strip()
    return out


def face(family: str, file: str, weight: str, style: str, rng: str, stretch: str = "") -> str:
    return ("@font-face { font-family: \"%s\"; font-style: %s; font-weight: %s;%s font-display: swap;\n"
            "  src: url(/fonts/%s) format(\"woff2\"); unicode-range: %s; }\n"
            % (family, style, weight, f" font-stretch: {stretch};" if stretch else "", file, rng))


def main() -> None:
    mods = Path(sys.argv[1])
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    css = ["/* The site's own copies of its fonts (tools/web_fonts.py): SIL Open Font License, site/fonts/*-OFL.txt */\n"]

    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont
    pkg = mods / "@fontsource-variable/archivo"
    rng = ranges((pkg / "wdth.css").read_text(encoding="utf-8"))
    for sub in ARCHIVO_SUBSETS:
        src = f"archivo-{sub}-wdth-normal"
        font = instantiateVariableFont(TTFont(pkg / "files" / f"{src}.woff2"), {"wdth": (75, 100), "wght": (500, 800)})
        font.flavor = "woff2"
        buf = io.BytesIO()
        font.save(buf)
        (OUT / f"archivo-{sub}.woff2").write_bytes(buf.getvalue())
        css.append(face("Archivo", f"archivo-{sub}.woff2", "500 800", "normal", rng[src], "75% 100%"))
    shutil.copyfile(pkg / "LICENSE", OUT / "archivo-OFL.txt")

    for family, name, stem, styles, subsets in FACES:
        pkg = mods / name
        for weight, style in styles:
            sheet = f"{weight}{'-italic' if style == 'italic' else ''}.css"
            rng = ranges((pkg / sheet).read_text(encoding="utf-8"))
            for sub in subsets:
                src = f"{stem}-{sub}-{weight}-{style}"
                shutil.copyfile(pkg / "files" / f"{src}.woff2", OUT / f"{src}.woff2")
                css.append(face(family, f"{src}.woff2", weight, style, rng[src]))
        shutil.copyfile(pkg / "LICENSE", OUT / f"{stem}-OFL.txt")

    (ROOT / "site" / "src" / "fonts.css").write_text("".join(css), encoding="utf-8")
    total = sum(p.stat().st_size for p in OUT.glob("*.woff2"))
    print(f"wrote {len(list(OUT.glob('*.woff2')))} fonts ({total / 1e3:.0f} KB) to site/fonts and site/src/fonts.css", file=sys.stderr)


if __name__ == "__main__":
    main()
