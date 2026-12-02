import tempfile
import unittest
from pathlib import Path

from ltdi.records import Record, read_lists, read_records, write_lists, write_records

LANGS = ["en", "hi", "sw"]


def rec(lang, ind, value, unit="bool", note=""):
    return Record(lang, ind, value, unit, "Src", "https://example.org", "2026-11-08", "manual", note)


class RecordFileTests(unittest.TestCase):
    def roundtrip(self, records, write, read):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.csv"
            write(p, records)
            return {(r.language, r.indicator): r for r in read(p, LANGS)}

    def test_zero_rows_fold_and_expand(self):
        recs = [rec("en", "a", 1), rec("hi", "a", 0), rec("sw", "a", 0, note="Beta only")]
        back = self.roundtrip(recs, write_records, read_records)
        self.assertEqual(back, {(r.language, r.indicator): r for r in recs})

    def test_common_zero_note_folds(self):
        recs = [rec("en", "a", 3), rec("hi", "a", 0, note="Not listed"), rec("sw", "a", 0, note="Not listed")]
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.csv"
            self.assertEqual(write_records(p, recs), 2)  # en, and one "*" row for the two zeros
            back = {(r.language, r.indicator): r for r in read_records(p, LANGS)}
        self.assertEqual(back, {(r.language, r.indicator): r for r in recs})

    def test_folded_row_links_each_language_its_own_page(self):
        url = lambda l: f"https://example.org/api?source={l}&target=en"
        recs = [Record(l, "p", v, "pairs", "Src", url(l), "2026-11-08", "download", "") for l, v in
                (("en", 5), ("hi", 0), ("sw", 0))]
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.csv"
            write_records(p, recs)
            back = {r.language: r for r in read_records(p, LANGS + ["yo"])}
        self.assertEqual({l: r.url for l, r in back.items()}, {l: url(l) for l in ("en", "hi", "sw", "yo")})

    def test_unshared_zero_rows_keep_their_notes(self):
        recs = [Record(l, "d", 0, "datasets", "Src", f"https://example.org/?language={l}", "2026-11-08", "download",
                       f"tags: {l}") for l in ("en", "hi")]
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.csv"
            write_records(p, recs)
            back = {r.language: r for r in read_records(p, ["en", "hi", "yo"])}
        self.assertEqual((back["en"].note, back["hi"].note, back["yo"].note), ("tags: en", "tags: hi", ""))
        self.assertEqual(back["yo"].url, "https://example.org/?language=yo")

    def test_vendor_lists_round_trip(self):
        recs = [rec("en", "f", 4, "features of 4", "All"), rec("hi", "f", 2, "features of 4", "All"),
                rec("sw", "f", 0, "features of 4", "None"), rec("en", "b", 1), rec("hi", "b", 0), rec("sw", "b", 1)]
        back = self.roundtrip(recs, write_lists, read_lists)
        self.assertEqual(back, {(r.language, r.indicator): r for r in recs})


if __name__ == "__main__":
    unittest.main()
