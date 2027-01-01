import unittest

from ltdi.opportunities import find, rank
from ltdi.records import Record


def facts(**kw):
    return {k: Record("xx", k, v, "x", "test", "http://example.org") for k, v in kw.items()}


def titles(fs, type_=None):
    return [o["title"] for o in find(fs) if type_ is None or o["type"] == type_]


FULL = dict(kb_gboard=1, kb_apple=1, kb_apple_features=4, asr_google=1, asr_azure=1, asr_apple=1,
            asr_whisper_fleurs_wer=4, cv_validated_hours=2000, tts_google=1, mt_google=1, mt_azure=1,
            mt_deepl=1, mt_open_nllb=1, llm_global_mmlu_rel=100, belebele=1, cldr_coverage=3,
            web_text_words=1e12, wikipedia_active_editors=100000,
            ui_ios=1, ui_windows=1, ui_office=1, ocr_google=1, ocr_azure=1, ocr_apple=1, proof_office=1,
            va_siri=1, va_chatgpt_voice=1, va_claude_voice=1, lid_glotlid=1, lid_cld3=1, kb_swiftkey=1, asr_amazon=1,
            tts_azure=1, tts_amazon=1, va_alexa=1, llm_app_gemini=1, llm_app_copilot=1,
            tts_openai=1, llm_app_chatgpt=1, mt_amazon=1, mt_alibaba=1, llm_app_claude=1, llm_app_meta=1,
            llm_app_mistral=1, llm_app_qwen=1, asr_elevenlabs=1, asr_deepgram=1, asr_assemblyai=1,
            asr_speechmatics=1, tts_elevenlabs=1, tts_deepgram=1, asr_xai=1, tts_xai=1, mt_cohere=1,
            llm_app_cohere=1, ocr_abbyy=1, ocr_mistral=1, va_bixby=1, ui_android=1,
            asr_youtube=1, tts_apple=1, mt_apple=1, asr_mistral=1, asr_alibaba=1, tts_mistral=1, tts_alibaba=1,
            mt_samsung=1, llm_app_apple=1, llm_app_grok=1, llm_app_amazon=1, llm_app_samsung=1, ocr_amazon=1,
            proof_google=1, proof_apple=1, proof_deepl=1, proof_grammarly=1, va_copilot_voice=1, va_gemini_live=1, asr_meta=1,
            lid_amazon=1, lid_azure=1)


class FindTests(unittest.TestCase):
    def test_fully_supported_language_has_no_opportunities(self):
        self.assertEqual(find(facts(**FULL)), [])

    def test_keyboard_on_one_platform_is_share(self):
        fs = facts(**{**FULL, "kb_apple": 0})
        self.assertIn("A keyboard layout exists but isn't on every keyboard tracked", titles(fs, "share"))

    def test_tts_gap_is_always_a_share_card(self):
        none = {"tts_google": 0, "tts_azure": 0, "tts_amazon": 0, "tts_openai": 0, "tts_elevenlabs": 0, "tts_deepgram": 0, "tts_xai": 0,
                "tts_apple": 0, "tts_mistral": 0, "tts_alibaba": 0}
        self.assertTrue(any("text-to-speech" in t for t in titles(facts(**{**FULL, **none}), "share")))
        self.assertIn("Text-to-speech is offered by 9 of 10 services sold worldwide", titles(facts(**{**FULL, "tts_amazon": 0}), "share"))
        thin = facts(**{**FULL, **none, "cv_validated_hours": 3})  # thin speech data: the first voice, no separate data card
        self.assertIn("No text-to-speech voice found among those tracked", titles(thin, "share"))
        self.assertFalse(any("text-to-speech" in t.lower() for t in titles(thin, "collect")))

    def test_speech_collect_counts_every_open_dataset(self):
        thin = facts(**{**FULL, "cv_validated_hours": 5})
        self.assertTrue(any(t.startswith("Only 5") for t in titles(thin, "collect")))
        rich = facts(**{**FULL, "cv_validated_hours": 5, "open_speech_hours": 1600, "speech_shrutilipi": 1595})
        self.assertFalse(any("open transcribed speech" in t for t in titles(rich, "collect")))

    def test_open_ocr_without_a_service_is_share(self):
        fs = facts(**{**FULL, "ocr_google": 0, "ocr_azure": 0, "ocr_apple": 0, "ocr_abbyy": 0, "ocr_mistral": 0, "ocr_amazon": 0, "ocr_open_tesseract": 1})
        self.assertIn("An open text recognition model exists, but no service sold worldwide", titles(fs, "share"))
        fs = facts(**{**FULL, "ocr_google": 0, "ocr_azure": 0, "ocr_apple": 0, "ocr_abbyy": 0, "ocr_mistral": 0, "ocr_amazon": 0, "ocr_open_tesseract": 0})
        self.assertIn("No text recognition found, open or commercial, in the services tracked", titles(fs, "collect"))

    def test_proofing_shares_open_dictionary_or_builds_from_text(self):
        none = {"proof_office": 0, "proof_google": 0, "proof_apple": 0, "proof_deepl": 0, "proof_grammarly": 0}
        fs = facts(**{**FULL, **none, "proof_hunspell": 1})
        self.assertIn("An open spell-checker exists that more writing tools could adopt", titles(fs, "share"))
        fs = facts(**{**FULL, **none, "proof_hunspell": 0, "web_text_words": 5e7})
        self.assertIn("A spell-checker could be built from web text", titles(fs))

    def test_assistant_follows_speech_and_voice(self):
        no_va = {"va_siri": 0, "va_alexa": 0, "va_bixby": 0, "va_chatgpt_voice": 0, "va_claude_voice": 0,
                 "va_copilot_voice": 0, "va_gemini_live": 0}
        fs = facts(**{**FULL, **no_va})
        self.assertIn("The building blocks for a voice assistant exist", titles(fs, "share"))
        self.assertEqual(titles(facts(**{**FULL, **no_va, "tts_google": 0, "tts_azure": 0, "tts_amazon": 0, "tts_openai": 0,
                                                   "tts_elevenlabs": 0, "tts_deepgram": 0, "tts_xai": 0, "tts_apple": 0,
                                                   "tts_mistral": 0, "tts_alibaba": 0}), "share")
                         .count("The building blocks for a voice assistant exist"), 0)

    def test_open_keyboard_without_a_platform_is_share(self):
        fs = facts(**{**FULL, "kb_gboard": 0, "kb_apple": 0, "kb_swiftkey": 0, "kb_open_keyman": 1})
        self.assertIn("Open keyboard layouts exist, but no phone keyboard tracked", titles(fs, "share"))

    def test_benchmarked_language_missing_from_apps_is_share(self):
        fs = facts(**{**FULL, "llm_app_copilot": 0})
        self.assertIn("Listed by 11 of 12 providers", titles(fs, "share"))

    def test_interface_from_volunteer_translation(self):
        fs = facts(**{**FULL, "ui_ios": 0, "ui_windows": 0, "ui_office": 0, "ui_android": 0, "ui_firefox": 1})
        self.assertIn("Volunteers translate Firefox, but no platform tracked", titles(fs, "share"))

    def test_an_unlisted_llm_that_works_in_tests_says_so(self):
        listed = lambda k: k.startswith("llm_") and not k.startswith("llm_global")
        fs = facts(**{k: v for k, v in FULL.items() if not listed(k)} | {"llm_global_piqa": 0.95})
        llm = next(o for o in find(fs) if o["technology"] == "llm")
        self.assertIn("handle it in independent tests", llm["title"])
        fs = facts(**{k: v for k, v in FULL.items() if not listed(k)} | {"llm_global_piqa": 0.7})
        self.assertFalse(any("handle it in independent tests" in o["title"] for o in find(fs)))

    def test_unmeasured_llm_joins_the_llm_card(self):
        fs = facts(**{k: v for k, v in FULL.items() if k not in ("llm_global_mmlu_rel", "llm_app_copilot")})
        opps = find(fs)
        self.assertNotIn("llm-measure", [o["key"] for o in opps])
        llm = next(o for o in opps if o["technology"] == "llm")
        self.assertTrue(any(a[0].startswith("Not in the LLM benchmark results tracked here") for a in llm["also"]))

    def test_no_assistant_and_no_building_blocks_still_gets_a_card(self):
        fs = facts(va_gemini_live=0, va_siri=0, asr_google=0, tts_google=0, asr_open_omnilingual=1,
                   web_text_words=1e7)
        va = next(o for o in find(fs) if o["technology"] == "assistant")
        self.assertEqual((va["key"], va["size"]), ("va-none", "XL"))

    def test_wording_never_names_companies(self):
        sparse = facts(kb_gboard=1, kb_apple=1, kb_apple_features=0, asr_google=1, cv_validated_hours=30,
                       web_text_words=1e7, cldr_coverage=1, asr_whisper_fleurs_wer=100, mt_google=1,
                       mt_open_nllb=1, wikipedia_active_editors=5, ui_ios=0, ui_windows=1, ui_office=0,
                       ocr_google=1, ocr_azure=0, ocr_apple=0, proof_office=0, proof_hunspell=1,
                       va_gemini_live=1, va_siri=0, lid_glotlid=0, lid_cld3=0, kb_swiftkey=0,
                       kb_open_keyman=1, tts_azure=1, tts_amazon=0, tts_open_mms=1, llm_app_gemini=1,
                       llm_app_copilot=0, llm_global_mmlu_rel=80)
        text = " ".join(o["title"] + " " + o["detail"] for o in find(sparse))
        for name in ("Apple", "Google", "Microsoft", "Azure", "DeepL", "OpenAI", "Anthropic", "Meta", "Gboard",
                     "Siri", "Windows", "Claude", "Mistral", "Qwen", "Alibaba", "Llama", "Firefox", "Mozilla", "Tesseract", "Hunspell", "LanguageTool", "Office",
                     "Amazon", "Alexa", "Polly", "SwiftKey", "Keyman", "Gemini", "Copilot", "MMS", "Whisper"):
            self.assertNotIn(name, text)


class RankTests(unittest.TestCase):
    def test_need_lowers_priority_for_well_supported_languages(self):
        opp = lambda: [{"type": "share", "technology": "llm", "gap": 1.0, "size": "S"}]
        scores = lambda ltdi: {"ltdi": ltdi, "dimensions": {"tech": {"indicators": {}},
                                                             "writing": {"score": 1}, "data": {"score": 1}}}
        lang = {"speakers": 1e8}
        strong = rank(lang, opp(), scores(0.95))[0]["priority"]
        weak = rank(lang, opp(), scores(0.5))[0]["priority"]
        self.assertGreater(weak, strong)


class ReachTests(unittest.TestCase):
    base = {"ltdi": 0.5, "dimensions": {"tech": {"indicators": {}}, "writing": {"score": 1}, "data": {"score": 1}}}

    def test_growing_user_base_ranks_higher_in_five_years(self):
        opp = lambda: [{"type": "share", "technology": "tts", "gap": 1.0, "size": "S"}]
        flat = facts(reach_voice_share=0.4, reach_voice_share_5y=0.4, speaker_growth_5y=1.0)
        rising = facts(reach_voice_share=0.4, reach_voice_share_5y=0.8, speaker_growth_5y=1.0)
        a = rank({"speakers": 1e7}, opp(), self.base, flat)[0]
        b = rank({"speakers": 1e7}, opp(), self.base, rising)[0]
        self.assertEqual(a["priority_now"], b["priority_now"])
        self.assertGreater(b["priority_5y"], a["priority_5y"])
        self.assertEqual(b["momentum"], 1.5)




class GateTests(unittest.TestCase):
    """Each rule fires only where its prerequisites exist (Fable's review, B4)."""

    def keys(self, **kw):
        return {o["key"] for o in find(facts(**kw), fold=False)}  # the rules themselves, before folding

    def test_nothing_recorded_gets_one_documentation_card(self):
        fs = facts(web_text_words=0, wikipedia_articles=0, wikipedia_active_editors=0, cv_validated_hours=0,
                   asr_google=0, asr_whisper_fleurs_wer=100, cldr_coverage=0, ui_ios=0, ocr_google=0, belebele=0)
        self.assertEqual([o["key"] for o in find(fs)], ["document"])

    def test_documented_language_gets_stage_b_steps(self):
        fs = facts(web_text_words=0, wikipedia_articles=0, cv_validated_hours=0, asr_google=0)
        stage_a = find(fs, doc={"med": "wordlist_or_less", "med_label": "Wordlist or less"})[0]
        stage_b = find(fs, doc={"med": "long_grammar", "med_label": "Long grammar"})[0]
        self.assertEqual(stage_a["key"], "document")
        self.assertEqual(stage_b["key"], "document")
        self.assertNotEqual(stage_a["steps"], stage_b["steps"])
        self.assertIn("Long grammar", stage_b["fact"])
        self.assertIn("keyboard layout", stage_b["detail"])

    def test_wikipedia_card_needs_an_edition(self):
        self.assertNotIn("wiki-community", self.keys(web_text_words=1e5, wikipedia_articles=0, wikipedia_active_editors=0))
        self.assertIn("wiki-community", self.keys(web_text_words=1e5, wikipedia_articles=900, wikipedia_active_editors=3))

    def test_text_technologies_and_benchmarks_need_some_text(self):
        speech_only = dict(open_speech_hours=4, web_text_words=0, wikipedia_articles=0, cldr_coverage=0, ui_ios=0,
                           ocr_google=0, tts_google=0, belebele=0)
        got = self.keys(**speech_only)
        for k in ("llm-measure", "llm-reading", "cldr", "ui-none", "ocr-collect"):
            self.assertNotIn(k, got)
        self.assertIn("asr-collect", got)  # speech is still worth collecting
        with_text = self.keys(**{**speech_only, "web_text_words": 2e5})
        for k in ("llm-measure", "llm-reading", "cldr", "ui-none", "ocr-collect"):
            self.assertIn(k, with_text)

    def test_speech_measurement_needs_a_model_or_speech(self):
        self.assertNotIn("asr-measure", self.keys(web_text_words=1e5, asr_whisper_fleurs_wer=100, cv_validated_hours=0))
        self.assertIn("asr-measure", self.keys(web_text_words=1e5, asr_whisper_fleurs_wer=100, asr_open_omnilingual=1))
        self.assertNotIn("asr-improve", self.keys(web_text_words=1e5, asr_whisper_fleurs_wer=100))

    def test_improve_cards_follow_the_best_measured_service(self):
        from ltdi.quality import Counted
        def measured(i, level, figure, unit, test):
            return {f"{i}_quality": Counted("xx", f"{i}_quality", level, "level", "", "", test_set=test, figure=figure, figure_unit=unit)}
        def cards(fs):
            return {o["key"]: o for o in find(fs, fold=False)}
        # the best of the measured services sets the card, not the older Whisper figure
        fs = {**facts(**FULL), **measured("asr_google", 0.6, 26.0, "% WER", "fleurs"), **measured("asr_amazon", 0.4, 40.0, "% WER", "fleurs")}
        o = cards(fs)["asr-improve"]
        self.assertEqual(o["title"], "Speech-to-text makes about 26 errors per 100 words")
        self.assertIn("The best of 2 services tested on FLEURS", o["detail"])
        # a Good service: no card, whatever the others score
        fs |= measured("asr_azure", 1.0, 6.0, "% WER", "fleurs")
        self.assertNotIn("asr-improve", cards(fs))
        # translation gets the same card
        fs = {**facts(**FULL), **measured("mt_google", 0.7, 50.0, "chrF++ into English", "flores")}
        self.assertEqual(cards(fs)["mt-improve"]["title"], "Translation into English scores about 50 chrF++")
        self.assertNotIn("mt-improve", cards({**fs, **measured("mt_azure", 1.0, 60.0, "chrF++ into English", "flores")}))

    def test_benchmark_count_follows_the_config(self):
        from ltdi.opportunities import LLM
        o = next(o for o in find(facts(web_text_words=1e5), fold=False) if o["key"] == "llm-measure")
        self.assertIn(f"None of the {len(LLM)} ", o["detail"])


class WordingTests(unittest.TestCase):
    def test_no_title_asserts_that_something_does_not_exist(self):
        """Titles say what wasn't found in the sources tracked, not that it doesn't exist (re-review R3)."""
        import re
        sparse = facts(web_text_words=5e4, wikipedia_articles=10, wikipedia_active_editors=2, open_speech_hours=1,
                       asr_whisper_fleurs_wer=100, asr_open_omnilingual=1, cldr_coverage=0, ui_ios=0, ui_windows=0,
                       ui_office=0, ocr_google=0, ocr_azure=0, ocr_apple=0, tts_google=0, belebele=0, lid_glotlid=0,
                       lid_cld3=0, llm_app_gemini=0, llm_app_copilot=0, llm_app_chatgpt=0, proof_office=0)
        for o in find(sparse):
            t = o["title"]
            if re.match(r"(No|Not|None)\b", t) or "don't" in t or "doesn't" in t:
                self.assertRegex(t, r"found|tracked|in Unicode CLDR", t)


class EffortTests(unittest.TestCase):
    def test_voice_assistant_size_follows_open_components(self):
        from ltdi.opportunities import _assistant
        base = {"speech_input": True, "tts": True, "llm": True}
        self.assertEqual(_assistant(base), "M")
        self.assertEqual(_assistant(base | {"llm": False}), "L")
        self.assertEqual(_assistant(base | {"llm": False, "tts": False}), "XL")
        self.assertEqual(_assistant({k: False for k in base}), "XL")

    def test_every_rule_has_an_effort(self):
        from ltdi.opportunities import EFFORT, RULES
        self.assertEqual(set(EFFORT), set(RULES))


class FirstStepTests(unittest.TestCase):
    def test_multilingual_tags_alone_mean_start_with_documentation(self):
        fs = facts(hf_datasets=0.1, web_text_words=0, open_speech_hours=0, asr_google=0, script_encoded=1)
        self.assertEqual([o["key"] for o in find(fs)], ["document"])

    def test_no_text_gets_a_collect_text_card(self):
        o = next(o for o in find(facts(web_text_words=0, open_speech_hours=3, asr_google=0)) if o["key"] == "text-collect")
        self.assertEqual((o["short"], o["size"]), ("Collect text", "XL"))

    def test_keyboard_layout_needs_the_script_in_unicode(self):
        base = dict(web_text_words=1e5, kb_gboard=0, kb_apple=0, kb_open_keyman=0)
        self.assertIn("kb-none", {o["key"] for o in find(facts(**base, script_encoded=1))})
        self.assertNotIn("kb-none", {o["key"] for o in find(facts(**base, script_encoded=0))})

    def test_voice_assistant_needs_some_speech_to_build_on(self):
        base = dict(web_text_words=1e5, va_siri=0, asr_google=0)
        self.assertNotIn("va-none", {o["key"] for o in find(facts(**base, open_speech_hours=0))})
        self.assertIn("va-none", {o["key"] for o in find(facts(**base, open_speech_hours=2))})


if __name__ == "__main__":
    unittest.main()


def test_work_sits_within_its_size_and_falls_as_open_data_grows():
    from ltdi.opportunities import _effort_context, _work
    x = _effort_context({})
    o = {"key": "mt-first", "type": "share", "technology": "mt", "size": "L", "gap": 1.0}
    none, some = _work(o, x), _work(o, {**x, "parallel": 5e4})
    assert 3 <= some < none < 4  # the more sentence pairs there are, the less there is to do
    assert _work({**o, "key": "ui-none", "technology": "interface"}, x) < none  # an interface is less work than translation
