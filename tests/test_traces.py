"""Hugging Face tags that say nothing about a language, and data too slight to score (traces)."""

import unittest

from ltdi.collectors.hf_hub import BLANKET, meant, named
from ltdi.config import load_config
from ltdi.opportunities import find
from ltdi.records import Record
from ltdi.score import SCORED_LEXICON, fill_from_members, rank_key, score_language, tier_of


def facts(**values):
    return {k: Record("xx", k, v, "bool" if k.startswith("asr_") else "", "s", "") for k, v in values.items()}


NOTHING = dict(web_text_words=0, open_speech_hours=0, lexicon_panlex=0, hf_datasets=0, asr_google=0)


class TagTests(unittest.TestCase):
    def test_a_dataset_tagged_with_nearly_every_language_counts_for_none(self):
        self.assertFalse(meant("yo", "someone/language_tags", BLANKET + 1, {}))
        self.assertTrue(meant("yo", "someone/wide-corpus", BLANKET, {}))

    def test_a_code_that_means_something_else_needs_the_language_in_the_name(self):
        needs = named()
        self.assertFalse(meant("dna", "multimolecule/gencode-human", 1, needs))
        self.assertTrue(meant("dna", "someone/dani-stories", 1, needs))
        self.assertFalse(meant("aa", "someone/test", 1, needs))
        self.assertTrue(meant("aa", "Charif-Ayfarah/Afar-language-speech-transcription", 1, needs))
        self.assertTrue(meant("yo", "someone/test", 1, needs))


class TraceTests(unittest.TestCase):
    def setUp(self):
        self.cfg = load_config()

    def scored(self, **values):
        f = facts(**{**NOTHING, **values})
        s = score_language(f, self.cfg)
        return s, tier_of(s["ltdi"], f, s["dimensions"], self.cfg)

    def test_traces_order_languages_at_the_floor_without_scoring(self):
        none, tier_none = self.scored()
        words, tier_words = self.scored(lexicon_panlex=200)
        both, _ = self.scored(lexicon_panlex=200, untranscribed_hours=2)
        self.assertEqual({none["ltdi"], words["ltdi"], both["ltdi"]}, {self.cfg["meta"]["floor"]})
        self.assertLess(rank_key(none), rank_key(words))
        self.assertLess(rank_key(words), rank_key(both))
        self.assertEqual((tier_none, tier_words), ("ln", "ld"))

    def test_traces_dont_order_languages_above_the_floor(self):
        base = dict(web_text_words=1e9, open_speech_hours=500)
        a, _ = self.scored(**base)
        b, _ = self.scored(**base, untranscribed_hours=50)
        self.assertEqual(rank_key(a), rank_key(b))

    def test_traces_alone_mean_start_with_documentation_and_the_card_says_what_there_is(self):
        o = find(facts(**{**NOTHING, "script_encoded": 1, "lexicon_panlex": 200}, untranscribed_hours=2))
        self.assertEqual([x["key"] for x in o], ["document"])
        self.assertIn("a short word list and untranscribed recordings", o[0]["detail"])


class MacrolanguageTests(unittest.TestCase):
    def test_a_short_list_doesnt_keep_out_a_members_dictionary(self):
        self.assertEqual(SCORED_LEXICON, load_config()["dimensions"]["data"]["indicators"]["lexicon_panlex"]["min"])
        by = {"cr": facts(lexicon_panlex=234), "a": facts(lexicon_panlex=50), "b": facts(lexicon_panlex=36526)}
        langs = [{"code": "cr", "members": ["a", "b"]}, {"code": "a", "name": "A", "speakers": 9}, {"code": "b", "name": "B", "speakers": 1}]
        fill_from_members(by, langs, ["cr"])
        self.assertEqual(by["cr"]["lexicon_panlex"].value, 36526)


if __name__ == "__main__":
    unittest.main()
