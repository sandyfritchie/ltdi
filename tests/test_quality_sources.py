"""F5: every published quality figure says who measured it and on what (config/quality.csv)."""

import csv
import tempfile
import unittest
from collections import Counter, defaultdict
from pathlib import Path

from ltdi import DATA, quality
from ltdi.config import load_config, quality_measures, services
from ltdi.records import Record
from ltdi.score import coverage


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
        # language identification: marks for the Quality tab only (labels() gives languages none)
        self.assertEqual([b("langid", "f1", v) for v in (95, 94.9, 80, 79.9)], ["good", "fair", "fair", "low"])
        self.assertIsNone(b("langid", "recall", 99))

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

    def test_a_service_holds_figures_from_several_test_sets(self):
        f = quality.figures()
        for lang in ("cmn", "en", "fil", "id", "ja", "ko", "ms", "th", "vi", "yue"):
            self.assertLessEqual({"gigaspeechbench", "fleurs"}, set(f[lang, "asr_google"]), lang)


def ev(lang, tech, service, bench, measure, value):
    return dict(language=lang, technology=tech, service=service, benchmark=bench, measure=measure, value=value, run_date="2026-12-16", url="")


class CountedTests(unittest.TestCase):
    """Which figure counts for a service, and what it does to the language."""

    def levels(self, records=(), rows=()):
        return {(r.language, r.indicator): r.value for r in quality.counted(list(records), list(rows))}

    def test_level_and_band_agree(self):
        for t, m, vals in (("mt", "chrf_into_english", (20, 35, 44.99, 45, 54.99, 55, 80)), ("speech_input", "wer", (0, 10, 10.01, 30, 30.01, 60)),
                           ("speech_input", "cer", (4, 4.01, 12, 12.01, 25)), ("ocr", "cer", (2, 2.01, 11, 11.01, 40))):
            for v in vals:
                self.assertEqual(quality.band_of_level(quality.level(t, m, v)), quality.band(t, m, v), (t, m, v))

    def test_first_test_set_counts(self):
        rows = [ev("aa", "mt", "mt_google", "bouquet", "chrf_into_english", 80), ev("aa", "mt", "mt_google", "flores", "chrf_into_english", 45)]
        self.assertEqual(self.levels(rows=rows), {("aa", "mt_google_quality"): 0.5})

    def test_everyday_speech_counts_only_where_fleurs_has_no_language(self):
        gsb = [Record(l, "asr_google_gsb_err", 50, "% WER", "GigaSpeechBench (2026)", "") for l in ("aa", "bb")]
        rows = [ev("aa", "speech_input", "asr_amazon", "fleurs", "wer", 10)]
        self.assertEqual(self.levels(gsb, rows), {("aa", "asr_amazon_quality"): 1, ("bb", "asr_google_quality"): 0})

    def test_makers_own_figures_dont_count(self):
        own = [Record("aa", "asr_elevenlabs_wer", 50, "% WER", "ElevenLabs (2026)", "")]
        self.assertEqual(self.levels(own), {})

    def test_label_is_the_best_commercial_services(self):
        cfg = load_config()
        on = {i: Record("aa", i, 1, "bool", "", "") for i in ("mt_google", "mt_azure", "mt_open_nllb", "asr_google")}
        level = {i: Record("aa", i, v, "level", "", "") for i, v in (("mt_google_quality", 0.2), ("mt_azure_quality", 0.6), ("mt_open_nllb_quality", 1))}
        self.assertEqual(quality.labels({**on, **level}, cfg), {"mt": "fair", "speech_input": "none"})

    def test_english_has_no_label_for_what_is_measured_into_english(self):
        cfg = load_config()
        on = {i: Record("en", i, 1, "bool", "", "") for i in ("mt_google", "asr_google")}
        self.assertEqual(quality.labels(on, cfg, "en"), {"mt": "na", "speech_input": "none"})

    def test_low_quality_is_never_well_served(self):
        cfg = load_config()
        facts = {i: Record("aa", i, 1, "bool", "", "") for i in ("mt_google", "mt_azure", "mt_amazon", "mt_deepl")}
        self.assertEqual(coverage(facts, cfg, 0.9)["under"]["mt"], "w")
        facts["mt_google_quality"] = Record("aa", "mt_google_quality", 0.4, "level", "", "")
        self.assertEqual(coverage(facts, cfg, 0.9)["under"]["mt"], "q")

    def test_pages_get_each_offered_services_figure(self):
        on = {"asr_google": Record("aa", "asr_google", 1, "bool", "", ""), "asr_amazon": Record("aa", "asr_amazon", 0, "bool", "", "")}
        rows = [ev("aa", "speech_input", s, "fleurs", "wer", 39.45) | {"value_2": "17.72", "model": "chirp_3"} for s in ("asr_google", "asr_amazon")]
        facts = on | {r.indicator: r for r in quality.counted([], rows)}
        # the model tested comes last, for a service with more than one (Alibaba's translation)
        self.assertEqual(quality.shown(facts), {"asr_google": ["low", 39.45, "% WER", 17.72, "FLEURS", "2026-12-16", "", "chirp_3"]})


if __name__ == "__main__":
    unittest.main()
