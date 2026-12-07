"""README's sources table names every service that's scored, so it can't drift from config/services.csv."""
import unittest

from ltdi import ROOT
from ltdi.config import load_config, services


class ReadmeTests(unittest.TestCase):
    def test_every_service_is_in_the_sources_table(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        rows = [line for line in readme.splitlines() if line.startswith("| Tech |")]
        techs = load_config()["dimensions"]["tech"]["technologies"]
        missing = []
        for s in services():
            label = "Services covering some regions" if s["role"] == "regional" else techs[s["technology"]]["label"]
            row = next((r for r in rows if r.split("|")[2].strip().startswith(label)), "")
            names = [s["name"], s["provider"].capitalize()] if s["role"] == "measured" else [s["name"]]
            if not any(n.lower() in row.lower() for n in names):
                missing.append(f"{s['id']} ({s['name']}) not in README row {label!r}")
        self.assertEqual(missing, [])

    def test_headline_counts_match_the_config(self):
        """The README's opening counts: technologies and services from the config, indicators from the scores."""
        import json  # noqa: PLC0415
        import re  # noqa: PLC0415
        from ltdi import DATA  # noqa: PLC0415
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        m = re.search(r"(\d+) technologies, (\d+) services and (\d+)\s+indicators", readme)
        self.assertIsNotNone(m, "the README's opening counts")
        techs, svcs, inds = map(int, m.groups())
        self.assertEqual(techs, len(load_config()["dimensions"]["tech"]["technologies"]))
        self.assertEqual(svcs, len(services()))
        path = DATA / "scores.json"
        if path.exists():
            facts = json.loads(path.read_text(encoding="utf-8"))["facts"]
            self.assertEqual(inds, len({i for f in facts.values() for i in f}))


if __name__ == "__main__":
    unittest.main()
