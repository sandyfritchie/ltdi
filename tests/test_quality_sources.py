"""F5: every published quality figure says who measured it and on what (config/quality.csv)."""

import csv
import tempfile
import unittest
from collections import Counter, defaultdict
from pathlib import Path

from ltdi import DATA, quality
from ltdi.config import quality_measures, services


class QualitySourceTests(unittest.TestCase):
    def test_every_quality_figure_has_a_test_set(self):
        for s in services():
            if s["quality"] or s["role"] == "measured":
                with self.subTest(s["id"]):
                    self.assertTrue(s["test_set"], "test_set")
                    self.assertIn(s["quality_by"], ("own", "independent"))
                    self.assertIn(s["test_public"], ("yes", "no"))

    def test_test_columns_only_where_there_is_a_figure(self):
        for s in services():
            if not (s["quality"] or s["role"] == "measured"):
                self.assertFalse(s["test_set"] or s["test_size"] or s["test_public"], s["id"])

    def test_one_row_per_service_and_test_set(self):
        rows = quality_measures()
        ids = {s["id"] for s in services()}
        self.assertEqual([k for k, n in Counter((m["service"], m["benchmark"]) for m in rows).items() if n > 1], [])
        self.assertEqual([k for k, n in Counter(m["service"] for m in rows if m["main"] == "yes").items() if n > 1], [])
        self.assertEqual([m["service"] for m in rows if m["service"] not in ids], [])


class RecordNameTests(unittest.TestCase):
    def test_no_two_record_files_share_a_name_for_a_language(self):
        """Two sources under one indicator name would overwrite each other, whichever file sorts last winning."""
        files = defaultdict(set)
        for p in [*(DATA / "records").glob("*.csv"), *(DATA / "manual").glob("*.csv")]:
            if not p.name.endswith(".lists.csv"):
                with p.open(encoding="utf-8") as f:
                    for r in csv.DictReader(f):
                        files[r["language"], r["indicator"]].add(p.name)
        self.assertEqual({k: v for k, v in files.items() if len(v) > 1}, {})


class BandTests(unittest.TestCase):
    def test_marks(self):
        b = quality.band
        self.assertEqual([b("speech_input", "wer", v) for v in (10, 10.1, 30, 30.1)], ["good", "fair", "fair", "low"])
        self.assertEqual([b("mt", "chrf_into_english", v) for v in (55, 54.9, 45, 44.9)], ["good", "fair", "fair", "low"])
        self.assertEqual([b("ocr", "cer", v) for v in (2, 11, 12)], ["good", "fair", "low"])
        self.assertIsNone(b("langid", "f1", 99))

    def test_character_errors_have_their_own_marks(self):
        self.assertEqual(quality.band("speech_input", "cer", 8.5), "fair")  # would be good as a word error rate
        self.assertEqual(quality.band("speech_input", "wer", 8.5), "good")


class EvaluationTests(unittest.TestCase):
    HEAD = "language,technology,service,benchmark,measure,value\n"

    def read(self, text):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "q.csv"
            p.write_text(self.HEAD + text, encoding="utf-8")
            return quality.evaluations(p)

    def test_two_results_for_one_test_set_are_refused(self):
        self.assertEqual(len(self.read("aa,mt,mt_x,flores,c,50\naa,mt,mt_x,bouquet,c,40\n")), 2)
        with self.assertRaises(ValueError):
            self.read("aa,mt,mt_x,flores,c,50\naa,mt,mt_x,flores,c,51\n")

    @unittest.skipUnless(quality.SCORES.exists(), "LTDI's own evaluations aren't committed yet")
    def test_a_service_holds_figures_from_several_test_sets(self):
        f = quality.figures()
        for lang in ("cmn", "en", "fil", "id", "ja", "ko", "ms", "th", "vi", "yue"):
            self.assertLessEqual({"gigaspeechbench", "fleurs"}, set(f[lang, "asr_google"]), lang)


if __name__ == "__main__":
    unittest.main()
