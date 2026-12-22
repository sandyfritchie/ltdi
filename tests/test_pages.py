"""The per-language pages: their title, description and address (ltdi/pages.py)."""

import unittest

import json
import re

from ltdi.pages import _meta, dataset_jsonld, describe, strip_jsonld, view_pages

CFG = {"tiers": {"cutoffs": [["vh", "Very high", 0.9]], "stages": [["lc", "Commercial", ""]]},
       "dimensions": {"tech": {"technologies": {"llm": {"label": "LLMs"}, "assistant": {"label": "Voice assistant"},
                                                "mt": {"label": "Machine translation"}}}},
       "meta": {"edition": "2026-11"}}
LANG = {"code": "yo", "name": "Yoruba", "autonym": "Èdè Yorùbá", "speakers": 28_000_000, "ltdi": 0.5861, "rank": 75,
        "tier": "lc", "dimensions": {"data": {"score": 0.61}, "tech": {"score": 0.56}},
        "gaps": {"llm": "open", "assistant": "none"}, "levels": {"mt": "full", "llm": "open"},
        "countries": [{"name": "Nigeria"}, {"name": "United States", "census_only": True}]}
HOME = ('<title>LTDI</title><meta name="description" content="x"><meta property="og:title" content="x">'
        '<meta property="og:description" content="x"><meta property="og:url" content="https://langtechindex.org/">'
        '<link rel="canonical" href="https://langtechindex.org/"><main id="view"><noscript>top 20</noscript></main>')


class PageTests(unittest.TestCase):
    def test_description(self):
        title, desc, static = describe(LANG, CFG, 6817)
        self.assertEqual(title, "Yoruba: language technology support · LTDI")
        self.assertIn("Yoruba (28 million speakers): LTDI 0.586, ranked 75 of 6,817, Commercial tier.", desc)
        self.assertNotIn("No commercial service yet", desc)  # too strong a claim: an unlisted language may still work
        self.assertIn("Spoken in Nigeria.", static)  # census-only countries left out
        self.assertNotIn("United States", static)
        self.assertIn('<span class="auto" lang="yo">Èdè Yorùbá</span>', static)
        self.assertIn('<div class="lrank">#75 of 6,817</div><span class="tier lc">Commercial</span>', static)  # shown before the app loads

    def test_head_rewritten(self):
        page = _meta(HOME, "Yoruba & co", 'Says "hi"', "https://langtechindex.org/language/yo", "<p>static</p>")
        self.assertIn('<link rel="canonical" href="https://langtechindex.org/language/yo">', page)
        self.assertIn('<meta property="og:url" content="https://langtechindex.org/language/yo">', page)
        self.assertIn("<title>Yoruba &amp; co</title>", page)
        self.assertIn('content="Says &quot;hi&quot;"', page)
        self.assertIn('<main id="view"><p>static</p></main>', page)
        self.assertNotIn("top 20", page)

    def test_dataset_markup_on_the_home_page_only(self):
        block = dataset_jsonld("2026-11", 6818)
        d = json.loads(re.search(r">\n(.*)\n</script>", block, re.S).group(1))
        self.assertEqual((d["@type"], d["version"]), ("Dataset", "2026-11"))
        self.assertIn("https://langtechindex.org/data/ltdi-2026-11.csv", [x["contentUrl"] for x in d["distribution"]])
        self.assertIn("6,818 living languages", d["description"])
        page = HOME.replace("</title>", "</title>" + block)
        self.assertEqual(strip_jsonld(page), HOME)

    def test_view_pages(self):
        mk = lambda ps: [{"priority_5y": p, "title": f"T{p}", "short": f"S{p}", "key": f"k{p}"} for p in ps]
        langs = [{**LANG, "opportunities": mk((3, 2, 1))},
                 {**LANG, "code": "wuu", "name": "Wu", "written_in": "zh", "opportunities": mk((9,))}]
        pages = {p: (t, d, st) for p, t, d, st in view_pages({"edition": "2026-11", "languages": langs}, 6818)}
        self.assertEqual(set(pages), {"about", "opportunities"})
        self.assertIn("6,818 living languages", pages["about"][1])
        self.assertIn("4 gaps", pages["opportunities"][1])
        st = pages["opportunities"][2]
        self.assertIn('<a href="/language/yo">Yoruba</a>: S3; S2; S1', st)  # each language with all its cards
        self.assertNotIn("Wu", st)  # varieties of a written standard are off when the view opens

    def test_extinct_pages_not_indexed(self):
        from ltdi.pages import language_page
        small = {**LANG, "speakers": 1000}  # no preview card, so the test's home page needs no og:image
        self.assertNotIn("noindex", language_page(small, HOME, CFG, 6818))
        la = language_page({**small, "code": "la", "name": "Latin", "extinct": True}, HOME, CFG, 6818)
        self.assertIn('<meta name="robots" content="noindex">\n<title>', la)


if __name__ == "__main__":
    unittest.main()
