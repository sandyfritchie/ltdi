# Language Technology Development Index (LTDI)

How well technology supports each of the world's languages, and how much data
exists to build more. Modelled on the UN's Human Development Index: two
dimension indices, each 0–1, combined with a geometric mean so a gap in either
pulls the score down.

    LTDI = √(data × technology)

Whether a language's main script is encoded in Unicode is reported, not scored:
nearly every recorded script is, so it told languages apart only by whether a
script was recorded at all. Locale data (CLDR) counts as a technology.

Builds on van Esch, Ritchie et al. (2024),
[Connecting Language Technologies with Rich, Diverse Data Sources Covering Thousands of Languages](https://aclanthology.org/2024.lrec-main.331/),
with language metadata from [LinguaMeta](https://github.com/google-research/url-nlp/tree/main/linguameta),
including its endangerment levels (UNESCO's scale), and scripts from [QQ](https://github.com/WPoelman/qwanqwa) (Poelman, Chen & de Lhoneux,
[arXiv:2603.00620](https://arxiv.org/abs/2603.00620)) where LinguaMeta has none. QQ's data is CC BY-SA 4.0, so
LTDI data derived from it carries the same licence (see [Licence](#licence)).

## Status

Every language in LinguaMeta (7,452 after macrolanguage rules), 11 technologies, 135 services and 244
indicators, scored end to end with a static site. Commercial coverage is read from each
provider's published language lists; data from FineWeb-2, OPUS, Universal Dependencies, Wikipedia,
open speech datasets, the Hugging Face Hub and public benchmarks.

## Pipeline

```
python -m ltdi.wikipedia_speakers   # speaker counts from Wikipedia infoboxes where LinguaMeta has none
python -m ltdi.wikipedia_speakers --l2   # first- plus second-language totals for the 250 most spoken
python -m ltdi.qq              # scripts from QQ where LinguaMeta has none -> data/qq.csv (pip install qwanqwa)
python -m ltdi.backbone        # every LinguaMeta language (macrolanguage rules in config/macrolanguages.csv)
python tools/check_speakers.py # counts more than 10x off Wikipedia's -> .cache/speaker_check.csv, to check
python tools/speaker_copies.py # counts shared by related languages in one country, not yet seen (--write records them)
                               #   and correct in config/language_overrides.csv
python -m ltdi.collectors      # the collectors -> data/records/*.csv (git, plus the sites each one names)
python -m ltdi.collectors --monthly   # the slow Hugging Face and Wikipedia ones (GitHub Actions, monthly)
python -m ltdi.collectors.history     # coverage history -> data/history.csv (clones two repos)
python -m ltdi.geo             # map: a point for every LinguaMeta language + Natural Earth basemap
python -m ltdi.areas           # map's tier view: Glottography language areas, projected and simplified
python -m ltdi.collectors.census_languages  # census languages by country -> data/census_languages.csv
python -m ltdi.collectors.udhr # Article 1 of the UDHR for each language's page, transliterated where ICU can (pip install PyICU) -> data/udhr_article1.csv
python tools/script_types.py /path/to/silnrsi/wstr  # each script's type (abugida, abjad...) from SIL's Writing Systems Technical Resources -> config/script_types.csv
python -m ltdi.collectors.udhr_audio   # Article 1 read aloud (GitHub Actions) -> data/udhr_audio.csv
python -m ltdi.score           # records + config/methodology.toml -> data/scores.json, data/editions/<edition>.csv
python -m ltdi.sensitivity     # rank ranges under 1,000 alternative methods -> data/sensitivity.csv
python tools/validate.py       # compare with Joshi et al. and SIL's DLS levels -> data/validation.json
python -m ltdi.build_site      # data/scores.json -> site/ (home page, app.js, app.css, data/index.js, data/lang/*.json,
                               #   and a page per language: site/language/<code>.html)
```

The pipeline (backbone, scoring, the site, the API and the database) needs only the Python 3.11+ standard library;
the tests need pytest and jsonschema. A few collectors and tools that read large datasets need more, listed as
optional dependencies in `pyproject.toml`: PyICU (romanisations), fastText (language ID), PyArrow, Hugging Face Hub,
openpyxl, soundfile, zstandard, and Shapely, qwanqwa and pycountry for the map's areas and script data.

Every push and pull request is checked on GitHub Actions (`.github/workflows/check.yml`): the tests
run, then scoring and the site build, and the check fails if the committed `site/` differs from what
the build makes. So after changing data, config or code, run `python -m ltdi.score` and
`python -m ltdi.build_site` and commit `site/` with the change. The build gives the same bytes on
every run.

The page carries an index of every language (scores, coverage, gaps and the top
opportunities); each language's own detail is in `site/data/lang/<n>.json` (150
languages per file), loaded when one of its pages opens. Serve the folder
(`python -m http.server -d site`) or use GitHub Pages; opened straight from disk,
only small builds work, because then the detail is embedded.

## Layout

| Path | What it is |
| --- | --- |
| `config/language_overrides.csv` | Names, region overrides, map origins and notes for particular languages |
| `config/sil_scripts.csv` | Scripts added from SIL's Writing Systems Technical Resources: in use, current, in a country the language is spoken in, with a CLDR or SLDR locale |
| `config/script_behaviours.csv` | Each script's behaviours and word spacing from SIL (tools/script_types.py), for the download |
| `config/udhr_texts.csv` | Article 1 from elsewhere (Wikisource) for a language with a recording of it but no text in UDHR in XML, with an ICU transliteration |
| `config/autonyms.csv` | Endonyms in the language's main script, each from CLDR or the language's Wikipedia article, where LinguaMeta's is in another script or a romanisation |
| `config/script_types.csv` | Each script's type (abugida, abjad, syllabary...) from SIL's Writing Systems Technical Resources (CC BY-SA 4.0), named on language pages; Latin and Cyrillic left out |
| `config/macrolanguages.csv` | Which macrolanguages are scored as one language, which members they absorb, and where macrolanguage labels go otherwise |
| `config/crosswalk.csv` | Source language codes → LTDI codes where the standard resolution gets them wrong |
| `config/written_standards.csv` | Spoken varieties and the standard language their speakers write |
| `config/language_names.csv` | Vendor language names → LTDI codes where LinguaMeta's English names don't match |
| `config/countries_extra.csv` | Populations and internet use the World Bank has none for (Taiwan, territories), merged in by the connectivity collector |
| `config/census_names.csv` | Census language names → LTDI codes where the Index's names don't match (several codes for a name the Index splits, `-` to leave one out) |
| `config/methodology.toml` | Indicators, goalposts, weights, tiers, floor |
| `config/services.csv` | Every service: technology, role (commercial, open, benchmark), name, provider, depth indicator |
| `ltdi/records.py` | The common record every collector emits, with provenance |
| `ltdi/collectors/` | One module per source |
| `data/records/` | Automated collector output |
| `data/manual/` | Lists read by hand where no page can be parsed (`*.lists.csv`: languages, notes, URL, date) |
| `data/editions/` | Each edition's scores (`<edition>.csv`) and what produced them (`<edition>.json`: method version, config and records hashes, column descriptions) |
| `tools/og_image.py` | The link-preview image, `site/og.png`, with the edition's headline figures (re-run each edition) |
| `tools/validate.py` | Compares LTDI with Joshi et al.'s classes and SIL's Digital Language Support levels (`data/validation.json`, shown on the About page) |
| `tools/edition_diff.py` | Splits the change in scores since an earlier commit into the method's part and the data's |
| `site/src/` | The page's source: HTML, styles and the script as ES modules (see its README) |
| `site/` | Build output |

## Technology scores

Each technology starts from a presence score: 0.25 for being offered at all,
plus 0.75 times the share of the commercial services checked that offer it
(one of four scores 0.44; all four score 1.0). An open model alone scores 0.25.
Because a score is a share of the services tracked, adding a service that doesn't list a language lowers
that language's score: `tools/edition_diff.py` separates that from real change between editions, and
`ltdi.sensitivity` leaves each provider out in turn (`providers_left_out` in `data/sensitivity.json`). A service
with depth indicators (features, voice types, partial translation) earns half its
share for offering the language and half for the depth it offers, so offering a language always
counts, however little depth the service has. Error rates and benchmark scores measured independently of the service's
maker, in the last two years (`quality_max_age`), work as quality factors on the service they measure
(below); companies' own figures, older results and the MMLU-ProX LLM results are shown on language pages but not scored. LLMs score
availability in the official app language lists, times a quality factor from those benchmarks: 0.5 + 0.5 × the
measured quality, so a poor result halves the score and an unmeasured language counts in full (being
measured never lowers a score). A language measured by a benchmark but in no app list counts at the
0.25 base for availability. Language identification is scored as presence rather than share: full
credit when any tracked identifier, open or commercial, recognises the language, since it's a building
block inside other technologies and the commercial services cover far fewer languages than GlotLID.
It, voice assistants and locale data count at half weight: a voice assistant is built mostly from parts already scored in full
(speech-to-text, text-to-speech and, for the AI apps' voice modes, an LLM), so half weight credits the
finished product without counting those twice; locale data is a prerequisite rather than a product.

## Ranks and tiers

Each dimension has a floor of 0.05 so a language with nothing recorded in one still has a score.
Ranks use the unfloored values as a tie-break: languages are ordered by LTDI, then by the mean of their
unfloored dimension scores, so any language with something recorded ranks above every language with
nothing. Languages still level share a rank ("=1,914"), and the page shows the score before the floor
where the floor lifts it.

Tiers are in `[tiers]` in `config/methodology.toml`. The top three are set by score (Very high from
0.9, High from 0.75, Medium from 0.6). Below Medium, where scores are close and small differences
mean little, the tier is a stage, by what's recorded for the language: Commercial (a commercial or
regional service in a main technology other than keyboards — speech-to-text, text-to-speech, translation,
LLMs or voice assistants — or two services in any technology, so OCR, an interface or proofing tools alone
aren't enough), Keyboard only (keyboard layouts on Gboard, SwiftKey or iOS, and no other commercial
service), Open only (open tools only), Data only (data or locale data, CLDR's or SIL's, but no technology),
and None recorded. Stages
say what exists, not how much: they aren't ordered by score, so a language in Open only can outscore
one in Commercial.

A service counts in a technology's share when its company sells it worldwide and publishes a list of the
languages it supports. Services covering only some regions (Yandex, Baidu, Naver Papago, Sarvam AI,
Bhashini, Lelapa AI, GhanaNLP's Khaya, Sunbird AI, Intron) count together as one extra commercial service,
and only for the languages one of them offers, at the best credit among them. So such a service can raise a
language's score and close a gap, but never lowers the score of a language it doesn't serve. On the site,
providers are listed alphabetically (open source last) and aren't labelled by size or region.

## Sources

Vendor pages are read by `ltdi/collectors/vendors.py`: by language code where the page gives one, otherwise
by name, resolved through LinguaMeta's English names plus `config/language_names.csv`. The collector prints
any name it can't resolve.

| Dimension | Indicator | Source | Method |
| --- | --- | --- | --- |
| Reported, not scored | Main script encoded | Unicode CLDR script metadata | automated |
| Reported, not scored | Mobile operating systems (Android and iOS shares) | StatCounter Global Stats, mobile page views by country over the last 12 months, weighted by the language's speakers online in each country (`ltdi/collectors/mobile_os.py`, downloaded in GitHub Actions by `mobile-os.yml`) | automated |
| Data | Web text (words) | FineWeb-2 language distribution, or MADLAD-400's clean subset or HPLT 3.0 where one holds more words (they overlap, so the largest counts; `config/madlad_words.csv`, counted with `tools/text_words.py`; `config/hplt_words.csv`, estimated with `tools/hplt_words.py` from HPLT's characters, the words per character of up to 100 documents from each quality bin and the share GlotLID assigns to the language, since HPLT's language labels aren't audited); scaled by 1 − 0.5 × the share of the language's documents from Bible-related sites (FineWeb-2's figure, or MADLAD-400's auditors' notes) | automated |
| Data | Parallel text with English (sentence pairs) | OPUS, all corpora for the pair, plus Google's professionally translated SMOL (SmolSent, SmolDoc) and GATITOS, which OPUS doesn't include (`config/smol_counts.csv`, counted with `tools/smol_counts.py`; files in both directions are counted once); web-mined corpora up to 20M pairs count at the share of distinct lines in a random sample that GlotLID identifies as the language (or a member, macrolanguage or indistinguishable neighbour) (`ltdi/collectors/opus_lid.py`, run on GitHub Actions) | automated |
| Data | Annotated text (treebank words) | Universal Dependencies, latest release (each treebank at its release tag) | automated |
| Data | Wikipedia articles and active editors | Meta-Wiki's List of Wikipedias (refreshed from each edition's statistics); articles count up to 1,000 per active editor (at least 10,000), since editions far beyond that are mostly bot-generated; an edition written in several of the Index's languages (Nahuatl, Emilian-Romagnol, Dutch Low Saxon, Dinka) is credited to none of them | automated |
| Data | Open speech data (hours) | Summed across Common Voice 27.0 (Scripted Speech) and Spontaneous Speech 5.0, YODAS2, WAXAL (automated) and Shrutilipi, Kathbath, IndicVoices, Vaani, NaijaVoices, Multilingual LibriSpeech, VoxPopuli, ParlaSpeech 4.0, ParlamentParla, KSC2, AISHELL-1, AISHELL-3, Zeroth-Korean, BembaSpeech, JSUT, African Next Voices (Swivuriso for South Africa, AfriVoices-KE for Kenya, RobotsMali's Bambara), SPRING-INX, Data Science Nigeria's WaZoBiaSpeech (African Voices Nigeria), Digital Umuganda's AfriVoice (Kinyarwanda and seven more languages; its Ethiopian and four other languages are the same recordings as WAXAL's, so they count once), South Africa's NCHLT Speech, OpenSLR's corpora for smaller languages (among them Jonathan Amith's non-commercial Mixtec, Nahuatl and Totonac corpora), Meta's Omnilingual ASR Corpus, WAXAL's TTS recordings and Bloom Library's read books (`config/speech_datasets.csv`, from each paper or card; where a dataset gives no hours per language, `tools/audio_hours.py` measures its files in GitHub Actions; the `basis` column, and each record's method, says how each figure was obtained: `measured` from the audio, `sampled` and scaled (YODAS2), `published` by its makers, or read from a `listing`; `tools/speech_overlap.py` flags sources that might overlap; the measured figures, and MADLAD-400's word counts, are re-measured every quarter by `.github/workflows/measured-refresh.yml` (`tools/measured.py`), which commits the results or, if a dataset shrank sharply, opens an issue instead; only transcripts made or corrected by people count, so GigaSpeech 2, WenetSpeech, automatic captions and model-labelled sets are left out), and the speech communities and organisations share on the Mozilla Data Collective under open or non-commercial licences (`ltdi/collectors/mdc.py`, from its catalog API; hours as each dataset states them). Datasets there sold for a fee or under a data licence agreement aren't open data: each language's page lists them without counting them (`data/licensed_speech.csv`), with corpora sold or licensed by other distributors, such as ACLCLP's Taiwanese Hokkien and Hakka corpora, ELRA's ÌròyìnSpeech (`config/licensed_speech.csv`) and the Linguistic Data Consortium's speech corpora (`config/ldc_speech.csv`, read from its catalog with `tools/ldc_speech.py`; evaluation sets for recognising speakers or languages left out) | automated and curated |
| Data | Datasets on the Hugging Face Hub | Hub API: the whole dataset listing, read once, by language tag; a dataset tagged with more than 20 languages counts 20 ÷ its languages for each | automated |
| Data | Dictionary entries (expressions with a meaning; 1,000 to 1 million, log scale) | PanLex's last database dump (2024-03-01), read from its Hugging Face copy (`cointegrated/panlex-meanings`, pinned), since PanLex's own download is offline; expressions counted across the language's varieties (`ltdi/collectors/panlex.py`, run on GitHub Actions) | automated |
| Data | Public benchmarks covering the language (twenty tracked; six or more is full marks) | FLORES+, Belebele, FLEURS, BOUQuET, NTREX-128, WMT24++, MILU, Global-MMLU, MMMLU, INCLUDE, XNLI, MGSM, IrokoBench, Global PIQA, MMLU-ProX, EuroEval, GigaSpeechBench, Sunbird Speech Benchmark, SEA-HELM, AmericasNLP | automated |
| Tech | Keyboards | Gboard, Apple iOS, SwiftKey; Keyman and Linux XKB (open; braille packs and keyboards for scripts Unicode doesn't encode aren't counted); depth: Apple's four keyboard feature lists | automated |
| Tech | Speech-to-text | Google Cloud STT, Azure AI Speech, iOS dictation, Amazon Transcribe, YouTube's automatic captions, ElevenLabs Scribe, Deepgram Nova, AssemblyAI Universal-2, Speechmatics, xAI Grok, Mistral Voxtral, Alibaba Cloud (any of its Model Studio speech recognition models; `ltdi/collectors/speech_vendors.py`, `docs_vendors.py` and `more_vendors.py`, refreshed by the monthly collectors since their pages can't be reached from everywhere) (OpenAI's API names no languages for its current transcription model, so it isn't counted); Whisper, MMS, Omnilingual ASR, SeamlessM4T v2 and Cohere Transcribe 2 (open); depth: Azure speech-to-text features; independent 2026 error rates (WER/CER) from GigaSpeechBench (`ltdi/collectors/gigaspeechbench.py`) for Google Chirp 3, Azure AI Speech, Deepgram Nova-3, Alibaba FunASR Realtime, Whisper large-v3 and Omnilingual ASR 3B | automated |
| Tech | Text-to-speech | Google Cloud TTS, Azure AI Speech, Amazon Polly, OpenAI API text-to-speech, ElevenLabs (Eleven v4 and v3), Deepgram Aura, xAI Grok, Mistral Voxtral TTS, Alibaba Cloud (any of its Model Studio speech synthesis models), iOS (Apple's VoiceOver voices) (Speechmatics' text to speech, in preview with English voices only, isn't counted); MMS-TTS, eSpeak NG, Piper, SeamlessM4T v2 and CosyVoice 2 (open); depth: number of Google voice types | automated |
| Tech | Translation | Google Translate (its language menu, read by hand: `ltdi/collectors/translate_app.py`), Azure Translator, DeepL, Amazon Translate, Apple Translate (the Translate app), Alibaba Cloud Machine Translation and Qwen-MT, Cohere Command A Translate (`ltdi/collectors/docs_vendors.py`), Samsung Galaxy AI's Live Translate and Interpreter (`ltdi/collectors/more_vendors.py`); NLLB-200, MADLAD-400 MT (with 2026 independent BOUQuET chrF++ quality scores from Meta), Wikimedia MinT, TartuNLP, OPUS-MT, IndicTrans2, SeamlessM4T v2 and Apertium (open; `ltdi/collectors/open_tools.py`); depth: DeepL and Azure Translator per-language features | automated |
| Tech | LLMs | Availability: the Gemini, Copilot (its text languages and its Copilot Voice languages), ChatGPT, Claude and Grok app language lists (ChatGPT's and Claude's are the languages of the app's language setting, and Grok's those of its App Store listing, so they count where they name a language and are left out where they don't: `listed_only` in methodology.toml), Apple Intelligence's and Samsung Galaxy AI's writing tools (Writing Tools, Writing Assist), and the model language lists of Meta AI (Llama 4), Mistral AI (`ltdi/collectors/docs_vendors.py`), Qwen (Qwen3), Cohere (Command A+, labelled "Model language list" on language pages; `ltdi/collectors/docs_vendors.py`) and Amazon Nova (the 15 languages it is optimised for; it accepts 200 but names only these; `ltdi/collectors/more_vendors.py`), and Cohere Labs' open-weight Tiny Aya as an open model (Gemma 4, Muse Glimmer and DeepSeek publish no list of languages, so they're left out); ChatGPT's transcribed by hand from OpenAI's help page (`ltdi/collectors/openai_docs.py`), and Claude, Meta AI, Qwen and Tiny Aya from each company's page (`ltdi/collectors/llm_lists.py`). Quality, scored: AfroBench's GPT-4o and Gemini 1.5 Pro translation from English into 56 African languages (FLORES-200 chrF, scaled from 25 to 50; at or above the top of the scale a result counts in full), Global PIQA (2026), the best of Gemini 3.1 Pro, GPT-5.4 and Claude Sonnet 4.6 in 111 languages, as "Frontier models" (accuracy, scaled from 70% to 90%; chance is 50%; `ltdi/collectors/llm_results.py`), and BOUQuET (2026), the best of six independently evaluated non-Meta models (Qwen3.5 397B, Gemma 4 31B, Command A+, DeepSeek-V4 Pro, Kimi K3.1 Pro, GPT-OSS 120B) as "Frontier & open LLMs" (chrF++ from English, scaled from 25 to 50; `ltdi/collectors/bouquet_results.py`); a BOUQuET result below 25 lowers the score of a language the apps list but doesn't by itself count a language as offered. Shown in their own row on language pages, with the result, but not scored: Anthropic's Global-MMLU for Claude Fable 5.2 and OpenAI's MMMLU for o3, which the companies measured themselves; and, for languages Global PIQA doesn't cover, MMLU-ProX (2025), the best of the published models (mostly open ones), as "Published models" | automated; Anthropic's scores read by hand |
| Tech | Interface language | iOS system languages, Android system translations (the Android Open Source Project's framework resources, since Google publishes no list; `ltdi/collectors/docs_vendors.py`), Windows display languages, Microsoft 365 display languages; Firefox, LibreOffice and WordPress (open, volunteer-translated; LibreOffice only where at least 70% of its development branch's interface is translated, by its Weblate's statistics, and WordPress's language packs, which are built only for a locale mostly translated); MediaWiki (Wikipedia's software; open, translated on translatewiki.net), counted where at least 100 of its core interface messages were translated or updated in the past year, or 90% are translated (`ltdi/collectors/mediawiki.py`; translatewiki.net's own statistics can't be read by a script); depth: full or partial translation on Windows and Microsoft 365 | automated |
| Tech | Text recognition (OCR) | Google Cloud Vision, Azure AI Vision, iOS Live Text, ABBYY FineReader, Mistral OCR (`ltdi/collectors/docs_vendors.py`), Amazon Textract (its text detection languages, `ltdi/collectors/more_vendors.py`); Tesseract, EasyOCR and Surya (open); depth: Google's supported vs experimental, Azure handwriting | automated |
| Tech | Spelling and grammar | Microsoft 365 proofing tools, Google Chrome's spell checker (the dictionaries Chromium ships; Google Docs' spelling and grammar suggestions cover six of its languages), Apple's spelling correction on macOS, DeepL Write, Grammarly (`ltdi/collectors/more_vendors.py` and `deepl.py`); LibreOffice Hunspell dictionaries and LanguageTool (open) | automated |
| Checklists only | Word-frequency lists (not scored: the web text behind them is mostly what FineWeb-2 measures) | Corpus Crawler's language table (pinned), linking each language's list; shown in the keyboard and spelling readiness checklists and on language pages (`ltdi/collectors/corpuscrawler.py`) | automated |
| Tech | Voice assistant (half weight) | Each company's assistant, old and new generations together: Google Assistant / Gemini for Home (speakers and displays; Gemini for Home's early-access languages are read from Google's help page), Siri, and Alexa / Alexa+ (Alexa's skills languages; Amazon publishes no language list for Alexa+, so Alexa+'s are those named in Amazon's launch announcements, or a country's main language where only the country is named; checked November 2026), Samsung's Bixby (the languages in Samsung's October 2026 announcement, `ltdi/collectors/docs_vendors.py`), and the AI apps' voice modes, ChatGPT Voice and Claude voice mode (each app's voice language setting, read from the app in November 2026, since neither company publishes a list) and Copilot Voice (Microsoft's list of its spoken languages; Gemini Live, Meta AI's voice and Grok's voice mode publish none) | automated, and read by hand |
| Tech | Services covering some regions | Translation: Yandex, Baidu, Naver Papago, Tilde, Sarvam AI, Reverie, Bhashini, Lelapa AI, GhanaNLP Khaya, Sunbird AI, Lesan AI. Speech recognition: Yandex SpeechKit, Sarvam, Reverie, Bhashini, Lelapa, Khaya, Sunbird, Intron. Text-to-speech: Yandex SpeechKit, Sarvam, Reverie, Bhashini, Khaya, Sunbird, Intron | read by hand from each provider's language list (`ltdi/collectors/regional.py`) |
| Tech | Language identification (half weight) | Amazon Comprehend and Azure AI Language language detection; GlotLID v3, CLD3 and AfroLID (open) | automated |
| Tech | Locale data (half weight) | Unicode CLDR coverage level: basic, moderate or modern; without it, a locale with a character set in SIL's SLDR counts as half of basic | automated |

## Spoken varieties and their written standard

Many languages are mostly spoken, and their speakers read and write a standard
language: Egyptian Arabic and Modern Standard Arabic, Wu and Mandarin, Marwari
and Hindi, Swiss German and German. `config/written_standards.csv` lists them
(92 so far). Such a variety is scored, ranked, tiered and shown everywhere on
what exists for it alone: the standard's written data and text technologies count
for the standard, not again for each of its varieties.

Only its opportunities take account of the standard. Its technology opportunities
use the standard's values, where higher, for written data, locale data and the text
technologies (keyboard, translation, LLMs, interface language, text recognition,
proofing), as set in `[written_standard]` in `config/methodology.toml`, so no one is
told to build a Kölsch keyboard to type German; keyboards, translation and LLMs get
cards for adapting the standard's to the variety (for keyboards, prediction and
autocorrect that follow the variety's own spellings). Text-to-speech counts in part (`partial`):
the standard's score at half its value, since an existing voice reads the standard
aloud but isn't how its speakers talk. Data opportunities and starter kits use the
variety's own records.

A variety is listed when its speakers' schooling, press and official writing are in the standard, so
what is written in the variety itself is mostly informal (Cantonese in Hong Kong's messaging, Swiss
German in texts). Varieties with a written standard, literature or official status of their own, such
as Saraiki, Western Punjabi, Low German, Scots, Sicilian, Neapolitan, Venetian and Montenegrin, are
scored as languages in their own right, however close they are to a larger language.

Two are different: Dari, whose written form is Persian as written in Afghanistan,
and Southern Pashto, whose speakers write standard Pashto. Sources label their
text and tools `fa` and `ps`, so an "own" score would measure labelling rather
than gaps. Marked `shares_written_form` in `config/written_standards.csv`, they
are scored and ranked with the standard's written resources as their own, with
their speech resources still their own.

## Map

The charts page's map shows each language as a dot, or, under **Tier areas**, the areas where
languages are spoken today shaded by tier: Glottography's digitisation of Asher & Moseley's *Atlas of
the World's Languages* (2007), contemporary version (CC BY 4.0), the same source as the glossodesy
project in its traditional version. About 2,300 scored languages have an area. Areas overlap, so the
land shares in the legend count the best-covered language in each place; the basemap's Equal Earth
projection keeps areas true, so pixel shares are land shares.

## Charts and regions

"No commercial service" has one definition everywhere it appears (the Ranking page's speaker figures,
the Technology support column's red and pale tiles, and the Charts bars): no commercial or regional
service found for the language, so an open model or a benchmark result alone still counts as a gap. A
spoken variety counts only its own services. The LLM figure counts languages in no
official assistant app's language list; the models may still answer in them.

Languages are grouped into Africa, South Asia, Rest of Asia, Europe, Americas
and Oceania, from the UN M49 region of the country with the most speakers
(South Asia is M49 Southern Asia), with overrides in `config/language_overrides.csv`.
Every view on the site can be filtered by region, country and tier, and by language family and script; a
language counts in every region and country where it's spoken, with its speakers there. The family filter
lists Glottolog's top-level families with 30 or more living languages or 10 million speakers, and the script
filter every script a language is written in. While any filter is on, Reset filters also shows to the left
of the search box. Ranking and Opportunities each download what's in view as CSV.
The Charts view can also be filtered by provider. A provider's view counts its
own services only: the map and the region chart show the share of that
provider's services (and published benchmarks) covering each language, the
coverage bars show its services one technology at a time, and history appears
where a source has one (DeepL; Meta's NLLB-200 and Belebele; OpenAI's Whisper).
Shares aren't comparable across providers, since the number of services tracked
differs (one for DeepL; nine for Google: seven commercial services, an open model and a benchmark).

The opportunities list can be filtered by provider too: it then shows only
opportunities whose technology the provider's main product doesn't yet cover in
the language (as the Ranking's orange icons), and names that product on each card.
With Show opportunities on, the Ranking lists the same languages in the same order,
and each orange icon opens its card.

The Map tab shows where each language is spoken (Glottography's language areas) or a dot for each
of LinguaMeta's ~6,450 individual languages with a location, placed in the country with most speakers
(or the origin country given in `config/language_overrides.csv`). Scored languages are coloured by tier;
the rest are white. It has the region, country, tier, family and script
filters but not the provider filter; with a region chosen, the countries outside it are faded. Each language's page has a small map of its area, or its dot.
Areas are Glottography's digitisation of Asher & Moseley's *Atlas of the World's Languages* (2007,
contemporary version), except where Glottography's digitisation of Wikipedia's list of official languages
by country (2024) fits the language's countries clearly better (`ltdi/areas.py`): English, Swahili, Korean,
Lao, Kyrgyz and Guarani. French, Spanish, Portuguese and Arabic are always drawn that way too (the atlas draws
Arabic's spoken varieties, not the standard language). The fit is scored against LinguaMeta's countries and speakers, so a whole-country
area for a minority language (Hindi across India, Bolivia's 36 official languages across Bolivia) scores
low and isn't used. Glottography's official-language data has no area for English in the Philippines.
The basemap is Natural Earth (via world-atlas) in the Equal Earth projection.

## Writing sample

Each language's page shows Article 1 of the Universal Declaration of Human Rights in the language, where
there's a translation: 437 languages, from the UDHR in XML project (`ltdi/collectors/udhr.py`; Eric Muller's
continuation of Unicode's "UDHR in Unicode", repository eric-muller/udhr, pinned commit), which puts the
translations collected by the UN human rights office and others into one form. Only its "reasonably
complete" texts (stage 4) are used. Where several texts map to one language (dialects, scripts, older
orthographies), the one shown is in the language's main script, then tagged for the language itself rather
than a variety, then the plainest. It isn't scored.

Where Wikimedia Commons has a recording of Article 1 being read, the page plays it
(`ltdi/collectors/udhr_audio.py`, run on GitHub Actions since Wikimedia's sites aren't reachable from every
network). Most were read for LibriVox's UDHR project and are in the public domain; the rest carry the licence
Commons gives, shown on the page with the reader. Only free licences are taken: public domain, CC0, CC BY
and CC BY-SA. The language comes from the file's Commons categories or the
code in its name (LibriVox uses the codes the UN's human rights office gives its translations, which UDHR in
XML's index maps to ISO 639-3). Where a language has several, the shortest whole reading of Article 1 is used.

## About page

The site's About tab sets out the Index's aims, how a language is scored, how many languages each source
covers (computed at build time by `coverage()` in `ltdi/build_site.py`, so it stays current), and the
caveats below in plain language. Keep it in step with this README when sources or methods change.

## Countries

A language's countries, and its speakers in each, are LinguaMeta's, which lists the languages traditionally
spoken in a country. Immigrant and diaspora languages come from national censuses
(`ltdi/collectors/census_languages.py`): the UN Statistics Division's census table of population by language
(each country's latest census; 86 countries and territories are used) and, for the United States, the Census
Bureau's American Community Survey 2017–2021 (over 500 languages spoken at home). A census count is used only
where LinguaMeta doesn't list the language in that country, or lists it without a count, and only at 1,000
speakers or more. It changes the country and region filters, the speakers counted in them and each country's
opportunities; LinguaMeta's own figures, each language's world total and the scores stay as they are. A
language's page names the censuses it takes figures from.

The Charts view shows how many languages each technology reaches today, how
coverage has grown since 2019, and where each language stands by region. The
history (`ltdi/collectors/history.py`) comes from sources with a public record:

| Series | Source of history |
| --- | --- |
| At least 10 hours of open transcribed speech | Every Common Voice release since 2019 |
| Full locale data | Every CLDR release's modern-coverage locales, dated from npm |
| Commercial translation | Git history of DeepL's docs language table, from May 2025 |
| Open translation model, open speech recognition model, reading benchmark | NLLB-200, Whisper and Belebele release dates, with today's language lists |

## Varieties

Each language's dialects and regional varieties (`ltdi/varieties.py`, `data/varieties.csv`) come from Global
Recordings Network's Registry of Language Varieties (ROLV), used with GRN's permission, and Glottolog's
dialects (the lowest level of its tree), as one list. GRN publishes the registry as three lists: codes,
alternate names and changes. `.github/workflows/rolv.yml` downloads them into `data/sources/rolv_*.csv`
(`python -m ltdi.collectors.rolv --fetch`); where GRN's site refuses the download, files saved by hand
convert the same way (`--from <folder>`). Codes whose latest change retired them are left out, and each
language goes to the Index language it's scored as. A Glottolog dialect whose name matches a ROLV variety's
name or other name in the same language, leaving out accents, brackets and the language's own name, or
differs only by an ending of up to three letters (Nigeria, Nigerian English), is listed once; stages of a
language (Middle Cornish) are left out. Names are shown without the language's own (Kenyan English is Kenyan under English, Spanish of Equatorial Guinea is Equatorial Guinea), each once; a variety named only as its language is (Glottolog's Nuclear Botlikh, say) is left out. `data/checks/varieties_match.csv` gives each language's counts by
source, the dialects Glottolog places under a language that ROLV places under another, and codes with no
Index language. A language's page lists its varieties, Plan and Shortlist count them, search finds a
language by a variety's name, and the database and API list them with their codes, places and other names.
The count isn't part of the score: it reflects how well a language is catalogued as well as how varied it is.

## Plan

The Plan tab (`#plan`) answers a product team's question: given what we support today, which languages
next? Choose a technology and a starting point (nothing, a tracked service's list, a pasted list of
codes or names, or "well-served languages", which counts as covered every well-served language and
lists the rest, the underrepresented languages: well served is offered by at least half the worldwide services tracked for the technology (or at
least three of them, `full_min`), the line behind the site's "full" coverage, and either an LTDI of at least 0.63,
a little above where Medium starts so languages just over the line stay in (`served_min`), or, below that, with enough open data for the technology (`well_served`) and no
poor accuracy measured independently), and optionally regions, countries or tiers, the same menus as the
other tabs (in the filter panel; the rest sit in a row above the table, as on Compare and Opportunities). The languages not yet supported are ranked by the people they'd reach online in five years.
Each row shows the language's code,
its scripts and countries as ISO 15924 and ISO 3166 codes (leaving out countries where only immigrant
communities speak it, so code, script and country give a locale such as `pnb-Arab-PK`), the people
online in five years with their share of its speakers, the open models listed for it with their
published quality and licence (a note under the table says who measured each), and the open data for
that technology: for speech, hours by kind (read, spontaneous, media, and test sets such
as FLEURS (shown as a tick), kept apart since a test set should stay out of training; the kinds are in `SPEECH_KIND` in
`ltdi/build_site.py`). A data target (1,000 hours of speech data, a million sentence pairs for translation, 100
million words of web text otherwise) adds how far each language is short of it. The CSV adds every country, the
locales, the family, engineering flags, readiness and its missing ingredients, the commercial services
already offering it, the hours by kind and the shortfall.

Switches and menus: **Include varieties of major languages** (off by default) counts spoken varieties
whose speakers mostly write a standard language (`config/written_standards.csv`); **Commercially
usable data and models only** counts only open data and models whose licence permits commercial use
(`commercial` in `config/resources.csv`). A dataset whose terms rule out a technology, or that is unsuited to it, isn't counted for
it, here, in opportunities or in starter kits (`not_for`): Swivuriso's terms exclude text-to-speech, and
YODAS2's YouTube audio, often over music and sound effects with subtitles that don't match the speech,
counts for speech-to-text but not towards building a voice. Other speech-recognition data counts for
both, since voices are now often trained on many speakers' recordings. Omnilingual ASR's published error rates aren't
shown: each is measured on held-out data from that language's own training sources, for most small
languages a few readers of Bible recordings, so they read far better than the model does on everyday
speech. For speech, ticks mark the languages with a public test set (FLEURS or Common Voice's test split) and those in FLORES+ (`ltdi/collectors/flores_plus.py`), the text FLEURS speakers read aloud. The CSV adds **readiness**, the ingredients a team would look for before
building (transcribed speech, an open model, a public test set and text for a language model, for
speech-to-text). **Ready to build** marks the languages with enough data to build
from and a public test set: for speech-to-text, 100 hours or more of speech (test sets aside;
commercially licensed with the commercial-use switch on) and FLEURS or Common Voice; for text-to-speech,
10 hours of speech suited to voices (judged by listening, so no recorded test set); for translation, 100,000
sentence pairs with English and FLORES+; for LLMs, 100 million words of web text and Belebele or
FLORES+. Sorting by that column puts them first, each group by reach. The state is kept in the
address, so a plan can be shared.

The **shortlist** (`#shortlist?codes=...`) collects languages from the + in the Plan table or on
language pages into one table with the same columns and their combined reach. The link carries the
list and any region or country chosen, so a colleague opens the same table; reach there is speakers online,
added up language by language. It also downloads as CSV. Below it, a table marks each language's support
for each technology, and the builder pack (CSV or JSON) gives, for each language, its family, scripts,
engineering flags, speakers, support by technology, better-supported relatives, Hugging Face datasets
(repository and config) and page address. Language and opportunity pages have the same + beside their title.

The Compare tab (`#compare`) shows which languages providers support now: one technology across several
providers (starting with the two companies whose main products cover the most languages for it) (`#compare?m=p&t=speech_input&c=google.apple`), or one provider across several technologies
(`#compare?m=t&p=apple`), never both at once. Each provider counts by its main product for a technology, as
on Charts; "Some" means only some of its main products offer the language (Google's speech-to-text in
Cloud but not Gboard, say). Regions, countries and tiers are in the filter panel; the rest sits in a row
above the table: what to compare, the technology or provider, a menu to add columns (each removed with the
× in its heading), and "Show differences only", which keeps the languages the columns don't all agree on
(`&d=1`), and "Show languages none of them support" (`&n=1`), off at first. The link carries all of it, and
the table downloads as CSV.

Language pages say how much open speech is licensed for commercial use (Yoruba: about 590 of
1,197 hours), and starter kits have a commercial-use column.

## Families and engineering flags

`ltdi/families.py` gives each language its groups in Glottolog's classification (pinned release),
family first; macrolanguages scored as one take the groups their members share, and Glottolog's
non-genealogical groupings (sign languages, pidgins, artificial languages) aren't families. Opportunity
pages, the API and the database list up to three better-scored relatives, the usual starting point for a
new language: only from its own Glottolog group or the one above it, and only those written in the same
main script.

`ltdi/engineering.py` flags what raises the cost of building for a language: right-to-left, complex
shaping, no spaces between words and input methods (CLDR's script metadata for its main script), more
than one script (LinguaMeta), and look-alike letters from another script in its web text (FineWeb-2's
character sample: Greek ε for ɛ in Fanti, Cyrillic а е о р for Latin in Baba Malay). Tone or vowel
marks left out in everyday writing, and spelling that varies, aren't in any source tracked, so have no
flag.

## Demand, organisations and changes

Language pages show **demand signals** beside the speaker count: the countries where the language is
official (Unicode CLDR's territory data: official, official in practice, or official in a region;
`ltdi/demand.py`), adult literacy there, page views of its Wikipedia over the last 12 months
(`wikipedia_views` collector, Wikimedia's pageviews API, people only), and the models on the Hugging
Face Hub made for it: tagged with it and at most five languages, downloaded at least ten times in 30
days (`hf_models` collector). Official countries are in bold in the Plan table, and the CSV carries all
four. First- and second-language speakers counted separately would be the most useful signal of all,
but no open source records them across languages.

**Growth over time.** The Charts page shows how each kind of support has grown since 2019, counting
languages or their speakers, and when each source added languages, half-year by half-year, so the
large expansions stand out (Common Voice's September 2025 release, DeepL's beta languages that
October). The history (`data/history.csv`, `python -m ltdi.collectors history`) is rebuilt from each
source's own records: DeepL's documentation history (read by language code, so renamed entries match),
every Common Voice, CLDR and Universal Dependencies release, and the release dates of NLLB-200, Whisper
and Belebele. Language pages list their own additions, and `/changes.xml` is an Atom feed of them
(`ltdi/changes.py`). The rebuilt history reports additions only, since matching old documents can make
a renamed entry look like a dropped language; from the second edition, each edition's services table
is compared with the last, for every service and benchmark, both ways.

## Checks

`python -m pytest tests` covers the pipeline. `tests/browser/smoke.js` opens every view of the built site
in a browser and fails on a script error, a missing file, a page wider than the screen (at 1280, 400
and 320px), a wrong address, or an accessibility problem found by axe-core, in light and dark.
`tests/js/modules.mjs` checks the site's script modules (`site/src/README.md`). All three run on every
push (`.github/workflows/check.yml`). To run the browser and module checks locally:

    python tools/serve.py &          # serves site/ the way GitHub Pages does
    npm ci && npx playwright install chromium
    node tests/js/modules.mjs
    node tests/browser/smoke.js

## Addresses

Each language has its own address, `https://langtechindex.org/language/<code>` (`/language/yo`), with its
own title, description and link preview, so search engines can find it and a shared link shows the
language. About and Opportunities have their own pages too, `/about` and `/opportunities` (`/#about`
moves there; Opportunities with a filter on keeps its `#` address, `/#opportunities?r=Africa`). The
other views keep `#` addresses on the home page (`/#plan?t=mt`, `/#charts`); old `/#lang-yo` links move
to `/language/yo`. The home page describes the Index as a schema.org Dataset (edition, licence, CSV and
API downloads), so Google Dataset Search can list it. The site is one app: `app.js`, `app.css` and `data/index.js`
are cached files (linked with their content hash, so a new edition loads at once), and every page,
including the 7,450 language pages, the About and Opportunities pages, `404.html` and the home page, is a
small file that loads them (`ltdi/pages.py`). These pages and `sitemap.xml` are generated when the site is published, like
the JSON API, rather than committed. The preview (`site/artifact.html`) keeps everything inline and uses
`#lang-<code>`.

## JSON API

One file per language at a stable address, for other people's tools:

    https://langtechindex.org/api/v1/index.json             every language, with its score and file
    https://langtechindex.org/api/v1/languages/yo.json      one language
    https://langtechindex.org/api/v1/schema.json            JSON Schema for the language files
    https://langtechindex.org/api/v1/services.json          services and benchmarks, by technology
    https://langtechindex.org/api/v1/indicators.json        each indicator's unit and usual note
    https://langtechindex.org/api/v1/sources.json           sources, by the id each value cites
    https://langtechindex.org/api/v1/languages.ndjson.gz    every language file in one, a line each (gzipped)
    https://langtechindex.org/api/v1/lookup.json            ISO 639-3 codes, Glottocodes and names to the Index's code

Within v1, fields are only added, never renamed or removed. Values change with each edition (`edition`);
a change of method raises `methodology_version`; breaking changes go to `/api/v2/`, with v1 kept
alongside for at least one edition. The files are generated when the site is published
(`python -m ltdi.api` in `pages.yml`), since they come entirely from the committed data and config.

## Database download

The site's `#download` page offers every recorded value as tables, without the Index's scores:
`site/data/ltdi-database-<edition>.zip` (one CSV per table, a README describing every column, and a
Data Package `datapackage.json`) and `ltdi-database-<edition>-sqlite.zip` (the same tables in one
indexed SQLite file). Tables: `languages`, `technologies`, `services`, `service_languages` (with each
listing's source), `datasets` (licence,
commercial use, open or licensed), `dataset_languages` (amount, `how_counted`, and where to get it:
`repository`, `subset`, `access_url`), `language_facts`, `not_collected` and `indicators`. Where to get
each dataset comes from `data/dataset_access.csv` (`tools/access_ids.py`, monthly) and the Mozilla Data
Collective's datasets one by one from `data/mdc_datasets.csv` (written by its collector). The files and
`site/data/database.json` (sizes, row counts and columns, for the page) are written when the site is
published (`python -m ltdi.export` in `pages.yml`) and aren't committed. Licensed CC BY-SA 4.0, like the
rest of the data; the datasets listed keep their own licences.

## Opportunities

`ltdi/opportunities.py` compares what each language has with what each technology
needs, and proposes one of three kinds of action:

| Type | Meaning |
| --- | --- |
| Share or ship | Launch the product, or open up what exists |
| Improve | Support exists but quality lags |
| Collect | The data really is scarce |

Priority = reach × gap × need × weight: the impact on the language's community if the technology
existed. Reach is log10(potential users) − 4, need is 1 minus the language's current score for that
technology, and weight is the technology's weight in the index (1 for data collection). Missing
benchmarks and locale data don't get cards of their own: they join the "still needed" list of the
technology they hold back (`FOLD` in `ltdi/opportunities.py`). Every main technology that a major
service tracked doesn't offer gets a card: where no other rule finds a starting point (a service, an
open model, some data), it gets the first step towards it (`FIRST`). On share and improve cards, need counts
commercial and regional services only, not open models.

Each opportunity also has an effort size, S, M, L or XL, judged from what the open world offers for
the language, not any company's own models (`EFFORT`); it only breaks ties. Shipping a technology
is S where an open model covers the language, M where only open data does (for text-to-speech, 10 hours
of speech a voice can be built from, so not YODAS2's YouTube audio), and L otherwise. An open
model counts only where a company could ship it: its licence allows commercial use (not NLLB-200, MMS or
Tiny Aya), it isn't formant synthesis (eSpeak NG), and for speech-to-text the language is in FLEURS or
has 50 hours of open speech. No open voice tracked meets that bar (MMS-TTS is non-commercial and eSpeak
NG is formant synthesis), so shipping text-to-speech is M at best, and a voice assistant L;
collecting speech is M with 5 hours or more of open speech, L with less and XL with none. A voice
assistant joins speech-to-text, an LLM and text-to-speech: L where shippable open models cover two of
them and XL for one or none (all three would be M, but no open voice can be shipped yet). Open LLMs are those whose makers publish a list of
languages (Qwen3, Llama 4 and Tiny Aya).

Each rule fires only where its prerequisites exist, so the cards are about steps a team could take
next. Text technologies, locale data, LLM and reading benchmarks need some written text (web text,
Wikipedia, a treebank or parallel text); the Wikipedia card needs a Wikipedia; measuring speech
recognition needs an open model or some open speech. A language with nothing recorded in any
source gets one card instead, about documentation and first recordings with its speakers. Before a
language is chosen, the Opportunities page groups the cards by language, 20 languages at a time, the
languages whose opportunities would reach most people first, and those with only a documentation card
together at the end. Scoring prints
how many cards each rule produced.

Each opportunity carries a priority for three ways of counting potential users (the site ranks by
users in five years):

- **All speakers**, from LinguaMeta.
- **Users today**: speakers online, from World Bank internet-use data weighted by
  LinguaMeta's per-country speaker counts, for voice and text technologies alike
  (an estimate of who can also text, from Global Findex, was dropped: too few
  countries are surveyed).
- **Users in five years** (default): internet use projected on its recent trend
  (at most 4 points a year, slowing near saturation) times population growth,
  with a momentum boost of 1 + log2(growth in users) / 2, capped at 2.

`python -m ltdi.collectors connectivity` needs access to `api.worldbank.org`.

### For builders

Each opportunity also carries what a team needs to decide whether to act:

- **Teams** that could take it on (keyboards, speech, text-to-speech, translation,
  LLMs, text recognition, spelling and grammar, voice assistants, data collection,
  evaluation, standards and localisation, funding), so the site can filter
  by "what does your team work on?", and by effort.
- **A plain-language reason**: who it would reach, now and in five years, and
  which open resources are ready.
- **A starter kit**: the open datasets and models available for that language,
  with sizes and licences, from `config/resources.csv`.
- **What's still needed**, as practical steps (collect the data, create or use a test set, train and test,
  launch), with notes from what the language already has (`steps` in `find`).
- **Reach by country**, and the full ranking breakdown.
- **For builders**: the language's engineering flags, its better-supported relatives (see Families and
  engineering flags) and a `load_dataset("repo", "config")` line, ready to copy, for each of the starter
  kit's datasets on the Hugging Face Hub (`data/dataset_access.csv`; SIL's Bloom speech, which needs its own
  loading script, is left out).

Every opportunity has its own shareable page at `#opp-<language>-<rule>`, for
example `#opp-sw-tts-share`. Wording names
platforms and open resources, never companies. Each opportunity is tagged with
the coalition workstream it fits.

## Known limitations

- Keyboard and text-to-speech depth still come from one vendor each (Apple, Google); speech, translation and LLMs have two.
- LLM provider lists cover Gemini, Copilot, ChatGPT, Claude, Grok, Apple Intelligence, Galaxy AI, Meta AI, Mistral AI, Qwen, Cohere and Amazon Nova, plus the open Tiny Aya. Gemma 4, Muse Glimmer and DeepSeek give language counts but no list, so they aren't tracked; Grok publishes none either, so its App Store listing's languages stand in. Nor are Samsung Keyboard, Facebook, WhatsApp or Google Search's interface, which publish no list of their languages. Meta publishes no list for the Meta AI app, so Llama 4's model card stands in; Qwen3.5 says it supports 201 languages but publishes no list, so Qwen3's stands in. Lists copied by hand (ChatGPT, Claude, Meta AI, Mistral AI, Qwen and the regional providers) can't notice a change to their page, so `tools/stale_lists.py` lists any copied more than three months ago, and the monthly collectors open a GitHub issue for them.
- Spelling and grammar's commercial services other than Microsoft 365 (Chrome, macOS, DeepL Write, Grammarly) cover
  mostly large languages, so a language only Microsoft 365 checks scores 0.4 for it. Google's assistant list covers
  speakers and displays; Gemini Live on phones has no full public language list yet. Siri's list is by country,
  so Portuguese, Russian and Japanese are inferred from Brazil, Russia and Japan.
- Open speech hours are a sum: YODAS2 counts hours of video with manually uploaded subtitles, not checked
  transcriptions, and many subtitles are in another language (English on Georgian, Tamil or Yoruba videos), so
  each language's hours are multiplied by the share of a sample of its subtitle text that is in the language
  (`tools/yodas_check.py` writes `config/yodas_language_share.csv`); IndicVoices is measured from every clip's duration in its Hugging Face release (`audio_hours.py --ranged` reads only that column) and Vaani's hours are those its card gives per language;
  FLEURS (a nominal 12 hours) is a test set, so it is shown but not counted in the total. NaijaVoices is non-commercial.
- OPUS counts overlap between corpora, and most sentence pairs are web-mined (the share is in each note).
- Web-crawled data for underrepresented languages is often not in the language at all (Kreutzer et al. 2022,
  "Quality at a Glance", TACL). FineWeb-2 filters with GlotLID per language; Wikipedia articles are capped per
  active editor and mass-tagged Hugging Face datasets counted in part (above). OPUS's web-mined corpora are
  checked by language identification on a random sample of lines, which catches wrong-language and
  non-language text but not poor translations, so the count is still an upper bound.
- Hub dataset counts depend on how authors tag their datasets.
- Font support is checked but not scored (`ltdi/collectors/fonts.py`, `data/records/fonts.csv`): every Noto
  Regular font and Noto Sans CJK, against Hyperglot's orthographies (with its HarfBuzz shaping checks) or
  CLDR's exemplar characters. Noto displays 755 of the 764 languages with a documented character set; the
  other 9 fail on quirks in the reference data (a stray combining overline in Hyperglot's Japanese, "ჳ/უ̂"
  as one Laz letter) or on strict shaping thresholds, so the indicator would add nothing. For 1,205 more
  languages the letters come from a sample of their FineWeb-2 web text (`data/fineweb_chars.csv`, sampled
  on GitHub Actions by `ltdi/collectors/fineweb_chars.py`); Noto displays all of them (3 fail only on
  quoted Arabic). The samples also show letters from another script standing in for a language's own:
  Greek ε for ɛ (Bambara, Mossi, Fon, Fanti, Kabyle), Greek ͻ and Cyrillic Ԑ for ɔ and Ɛ (Twi), Cyrillic
  ӡ for ʒ (Aja), Cyrillic ә for ə (Tatar). About 5,100 languages remain with only their script checked.
- English isn't in FineWeb-2 and is recorded at a nominal value above the goalpost.
- LLM quality is measured independently for few languages: AfroBench (2025) and Global PIQA (2026) count; Anthropic's Global-MMLU and OpenAI's MMMLU results are the companies' own, and MMLU-ProX's best results are mostly open models', so they're shown but not scored (`scored = no` in services.csv for MMLU-ProX). Both Global PIQA and MMLU-ProX count as benchmarks covering a language.
- LinguaMeta records no script for about 1,000 languages and no speaker count for about 1,900; Wikipedia's
  infoboxes fill 834 of those counts (most of the rest are extinct, or their article covers several languages). QQ gives
  scripts for about 690 more; another 71 are held in `config/qq_scripts_held.csv` until checked (several scripts, or a
  rare one): remove a row once checked, and put any correction in `config/language_overrides.csv` (scripts column). Without speakers, opportunities can't be ranked by reach.
- Speaker counts aim to count everyone who speaks the language. For the 250 most spoken, Wikipedia's first- plus
  second-language total (`data/wikipedia_l2.csv`) is used where larger than LinguaMeta's; per-country counts stay
  LinguaMeta's. Countries Glottolog lists that LinguaMeta doesn't are added without a count (constructed languages
  excepted), and count toward online reach only for a language with no other countries.
- Umbrella macrolanguages whose resources are filed under their members (Pashto, Cree, Inupiaq, Fula, Ojibwa, Sardinian,
  Kanuri, Kongo: `[macrolanguage]` in `config/methodology.toml`) take their most-spoken member's value for an indicator
  they have none of, or 0.
- Published quality discounts a service where it's poor, but only where it was measured independently in the
  last two years (`quality_year` and `quality_by` in `config/services.csv`). Vendors' own recent figures
  (ElevenLabs' and AssemblyAI's WER bands) are shown but not scored. Results more than two years old, such as
  Google Translate's FLORES-200 chrF++ (Robinson et al., WMT 2023), Meta's NLLB-200 scores (2022) and Whisper's
  FLEURS word error rates (2023), are neither shown nor scored (`quality_max_age` in
  `config/methodology.toml`). Unmeasured services count in full.
- Speech locales such as `ar-EG` count for the variety spoken in that country (Egyptian Arabic;
  `config/crosswalk_speech.csv`): a recogniser sold for Egypt is trained on speech recorded there. A country's
  text-to-speech voice counts for both the variety and the standard language, since it speaks with the
  country's accent but mostly reads the standard written language. Text services' locales count as the standard.
- Endangerment levels are UNESCO's, from LinguaMeta, or, where it has none, from Glottolog's Agglomerated
  Endangerment Status (`ltdi/glottolog.py`), mapped as LinguaMeta maps it: not endangered is safe, threatened
  is vulnerable, shifting is definitely endangered, moribund is severely endangered, nearly extinct is
  critically endangered, and extinct is extinct.
- LinguaMeta's endangerment levels sometimes belong to a minority variety rather than the whole language (Latvian's
  is Latgalian's); `config/endangerment_overrides.csv` corrects the clear cases (Slovenian, Armenian, Latvian, Swati),
  and gives a level for some widely used languages LinguaMeta doesn't assess (reviewed by the project lead).
  Where LinguaMeta gives no level, Glottolog's current one is used (`ltdi/glottolog.py`, release pinned), unless
  its assessment names a different variety; a macrolanguage with none takes its most-spoken absorbed member's.
  Where LinguaMeta, Glottolog and the UNESCO Atlas (from Wikidata's P1999) differ by more than one step, the level
  was reviewed (December 2026; `data/checks/endangerment_review.csv`): the middle of the three where all exist,
  otherwise Glottolog's when it assesses the language itself, except where it calls a language with speakers extinct.
- A language listed as extinct but with speakers recorded is "Revitalizing" (Cornish, Manx, Wampanoag), or takes
  Glottolog's level where that isn't extinct; second-language-only languages (N'Ko) get no level.
- A language is extinct when LinguaMeta's endangerment level says so and no speaker count is recorded (a few languages
  marked extinct have revival speakers). Extinct languages keep their pages but are left out of the ranking, totals and charts.
- Most massively multilingual datasets on the Hub tag hundreds of languages each, so almost every language has a few.
- Wikipedia article counts include bot-generated stubs: Urdu (708K) outranks Hindi (172K).
- Reach uses national averages, which overstate connectivity for rural and minority-language speakers (Quechua in Peru).
- Immigrant languages are counted only where a census asks about language and reports it (above). Many countries
  with large immigrant communities have no usable census figures: France, Germany, Spain, Italy, the Netherlands,
  Sweden, Norway and Denmark, the Gulf states, Japan, South Korea, Brazil
  and Nigeria, among others, either don't ask about language or don't report it to the UN. Their views show only
  the languages LinguaMeta lists for them. Estimating these from migration statistics would be possible, but the
  numbers would be modelled rather than counted, so it isn't done.
- Censuses ask different questions (mother tongue, language spoken at home, main language; some count a person in
  each language they name), so census counts aren't comparable between countries. Some are old (the UK's is the 2011
  census), and some tables group languages: "Chinese" not further specified is shared among the Chinese languages the
  census names, or counted as Mandarin where it names none, although in some countries many are Cantonese speakers.
  Tables that don't count speakers are left out: the Philippines (households), Rwanda (literacy), Sri Lanka,
  Russia and Ireland (ability to speak), Ghana (ethnic groups).

## How stable the ranks are

`python -m ltdi.sensitivity` re-scores every language 1,000 times, each time with the method's working
choices drawn at random within reasonable ranges: every technology and data weight from 0.5 to 1.5
times its value, each log-scale data goal up to ten times higher or lower (the benchmark goal 0.5 to
1.5 times), and the floor from 0.025 to 0.075. It writes each language's 5th, 50th and 95th percentile
rank and LTDI to `data/sensitivity.csv`, and a summary to `data/sensitivity.json`. Seeded, so the
output is reproducible; CI re-runs it and checks the committed files.

Language pages show the 5th–95th percentile range ("Rank range 69–79"), and the ranking table shows
it on hovering a rank. The top 60 move by a median of 4 places and ranks 61–200 by 16, but ranks
201–1,000 by 274: there, the tier says more than the exact rank. Fixed scenarios test the weights the
review questioned: voice assistants at full weight or left out move no language in the top 300 by
more than 10 places; weighting every technology equally moves 14.

Each language page also says what its technology score rests on: how many entries in services'
language lists, and how many quality measurements (benchmarks, error rates, translation scores),
with the year of the oldest. 6,668 of the 6,818 ranked languages have no quality measurement at all.

## Validation

`tools/validate.py` compares LTDI with two earlier classifications and lists the 30 languages where
each disagrees most (by the gap between a language's percentile in LTDI and in the other measure):

- Joshi et al. (2020)'s resource classes 0–5, which QQ gives for 2,032 ranked languages: rank
  correlation 0.60, and LTDI's median rises with every class (0.05, 0.23, 0.58, 0.77, 0.88, 0.98).
- Simons, Thomas and White (2022)'s Digital Language Support levels, from 143 tools' language lists
  (May 2021). Only a 10% systematic sample is public ([sil-ai/dls-results](https://github.com/sil-ai/dls-results));
  it's fetched when the tool runs, not stored here. 671 of its languages match ranked ones: rank
  correlation 0.68 with the DLS score, 0.63 with the level.

On the 188 languages all three cover, LTDI agrees with each study more closely than the two studies
agree with each other: Joshi et al. against DLS 0.56, LTDI against Joshi et al. 0.62, LTDI against
DLS 0.74. No two such measures agree exactly, since each draws on different, incomplete sources from
a different year. Both studies are older than LTDI's sources, so some disagreement is progress
since; the lists are for checking LTDI's method and data language by language. Re-run the tool after scoring changes (it needs
network for the DLS sample); the About page shows the result.

## Reproducibility

- **Retrieval dates are download dates.** `ltdi/http.py` keeps, beside each cached page, the day its
  bytes were downloaded and their SHA-256; a record's `retrieved` date is the download day of the
  oldest bytes its collector used, so re-running a collector on cached pages doesn't make old data
  look new. `python -m ltdi.collectors --refresh` downloads everything again; `--max-age DAYS`
  re-downloads anything cached longer than that.
- **A manifest of what was read.** Each collector run updates `data/sources_manifest.csv`: every URL
  (or repository and commit) the collector read, with its SHA-256 and download day.
- **Pinned sources.** Every source in a repository is read at a fixed commit or tag: CLDR, FineWeb-2's
  distribution, GlotLID, CLD3, Firefox's locales, Whisper, OpenAI's simple-evals, FLORES-200,
  FLORES+ and OLDI-Seed (their Hugging Face file lists), Belebele, DeepL's language table, Common Voice, LinguaMeta, Tesseract, the LibreOffice dictionaries,
  LanguageTool and Keyman (each pin is the commit whose content the current records came from), and
  each Universal Dependencies treebank at its release tag. Updating a pin is a deliberate change.
  Not pinnable: vendors' documentation pages, Wikipedia, the Hugging Face Hub listing and the World
  Bank API, which are live; the manifest's hashes record what was read. Three Hugging Face speech files
  (`ltdi/collectors/speech.py`) are still read from `main`, since the Hub isn't reachable from where
  pins were checked. Vendor pages aren't archived in the repository, as they're the vendors' content.
- **Lists can't silently shrink.** A collector run prints, for every indicator, the languages added
  and removed since the last run, and stops without writing if a list lost more than 5% of its
  languages or any of the 100 most-spoken, unless run with `--accept`.
- **Every language match is recorded.** Each collector run writes how it matched every language label
  and name in its sources (an exact code, a member scored with its macrolanguage, a macrolanguage
  credited to its most-spoken member, a label shortened by dropping its script or country, a name
  with its brackets dropped, or nothing) to `data/checks/mappings.csv`. `python tools/mapping_review.py`
  lists the kinds that have gone wrong before in `data/checks/mapping_review.csv`; the Mapping audit
  workflow runs every collector this way (`python -m ltdi.collectors --all --map-only`, which writes no
  records) at the start of each quarter.
- **Collectors whose sources need the open internet** (the World Bank, vendors' documentation) can be run
  on GitHub Actions by name: Actions → Run collectors, or `gh workflow run collectors.yml -f names="..."`.
  It commits their records with the site rebuilt.
- **Scores can't silently jump.** Before a data workflow commits, `python -m ltdi.guard` compares the
  new edition table with the last committed one and lists languages whose index score moved more than
  0.10, whose tier moved two or more steps, or whose speakers (over a million) more than doubled or
  halved, and whether more than 2% changed tier. A scheduled run that trips it stops there, unpublished,
  and GitHub emails the failure, with the list in the run's summary; a run started by hand is taken as
  reviewed and goes through.
- **Tests.** Besides the scoring, opportunity and parser tests: checks on the committed records (no
  language with an indicator twice, every scored indicator and service collected, valid values and
  dates), monotonicity (adding a service or more data never lowers a score), crosswalk cases, the
  vendor parsers re-run on the cached pages they last read (skipped where the cache is absent), and
  `tests/fixtures/golden.csv`: the top 50 and sentinel languages, so any change that moves them shows
  up for review (`UPDATE_GOLDEN=1 python -m pytest tests/test_golden.py` after a deliberate change).
- **Every value's source on the page.** Each panel on a language page ends with a list of every value's
  source, retrieval date and note, which opens by click, tap or keyboard.

## Editions and citation

`python -m ltdi.score` writes the edition's scores to `data/editions/<edition>.csv`, one row per
language: rank (shared by ties), tier, both dimensions before and after the floor, each technology's
score, and for a spoken variety the standard its speakers write. `<edition>.json` beside it gives the
methodology version (`[meta] methodology_version`: the major number changes with the formula,
dimensions or tiers, the minor with weights, goalposts or services), SHA-256 hashes of `config/` and
of the records scored, and a description of each column. Both are committed, checked by CI, and
published on the site (`data/ltdi-<edition>.csv`), linked from the ranking and About pages. A new
edition starts by changing `[meta] edition`; earlier editions' files stay as they were.

Scores move between editions for two reasons, and `tools/edition_diff.py OLD_REF` separates them. It
scores the earlier commit's records with the earlier method (what was published), the same records
with today's method, and today's records with today's method, then reports each part's mean change,
rank correlation and largest moves (`--csv` writes every language's three scores).

To cite: Ritchie, Sandy (2026). Language Technology Development Index (LTDI), edition 2026-11
(methodology 1.0). https://langtechindex.org

## References

Works and standards the Index draws on (also listed on the About page):

- Adebara, Ife, AbdelRahim Elmadany, Muhammad Abdul-Mageed and Alcides Alcoba Inciarte (2022). AfroLID: A Neural Language Identification Tool for African Languages. Proceedings of the 2022 Conference on Empirical Methods in Natural Language Processing (EMNLP 2022). https://aclanthology.org/2022.emnlp-main.128/
- Ardila, Rosana, Megan Branson, Kelly Davis, Michael Henretty, Michael Kohler, Josh Meyer, Reuben Morais, Lindsay Saunders, Francis M. Tyers and Gregor Weber (2020). Common Voice: A Massively-Multilingual Speech Corpus. Proceedings of the Twelfth Language Resources and Evaluation Conference (LREC 2020). https://aclanthology.org/2020.lrec-1.520/
- Asher, R. E. and Christopher Moseley (eds.) (2007). Atlas of the World's Languages. 2nd edn. London: Routledge. https://www.routledge.com/Atlas-of-the-Worlds-Languages-2nd-Edition/Asher-Moseley/p/book/9780415310741
- Bandarkar, Lucas, et al. (2024). The Belebele Benchmark: a Parallel Reading Comprehension Dataset in 122 Language Variants. Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (ACL 2024). https://aclanthology.org/2024.acl-long.44/
- Barrault, Loïc, et al. (2023). Seamless: Multilingual Expressive and Streaming Speech Translation. arXiv:2312.05187. https://arxiv.org/abs/2312.05187
- Batsuren, Khuyagbaatar, et al. (2022). UniMorph 4.0: Universal Morphology. Proceedings of the Thirteenth Language Resources and Evaluation Conference (LREC 2022). https://aclanthology.org/2022.lrec-1.89/
- Chang, Tyler A., Catherine Arnett, et al. (2025). Global PIQA: Evaluating Physical Commonsense Reasoning Across 100+ Languages and Cultures. arXiv:2510.24081. https://arxiv.org/abs/2510.24081
- Conneau, Alexis, Min Ma, Simran Khanuja, Yu Zhang, Vera Axelrod, Siddharth Dalmia, Jason Riesa, Clara Rivera and Ankur Bapna (2023). FLEURS: Few-Shot Learning Evaluation of Universal Representations of Speech. 2022 IEEE Spoken Language Technology Workshop (SLT). https://arxiv.org/abs/2205.12446
- Dryer, Matthew S. and Martin Haspelmath (eds.) (2013). The World Atlas of Language Structures Online (WALS). Leipzig: Max Planck Institute for Evolutionary Anthropology. https://wals.info
- van Esch, Daan, Sandy Ritchie, Sebastian Ruder, Julia Kreutzer, Clara Rivera, Ishank Saxena and Isaac Caswell (2024). Connecting Language Technologies with Rich, Diverse Data Sources Covering Thousands of Languages. Proceedings of the 2024 Joint International Conference on Computational Linguistics, Language Resources and Evaluation (LREC-COLING 2024): 3729–3746. https://aclanthology.org/2024.lrec-main.331/
- Gala, Jay, et al. (2023). IndicTrans2: Towards High-Quality and Accessible Machine Translation Models for all 22 Scheduled Indian Languages. Transactions on Machine Learning Research (TMLR). https://arxiv.org/abs/2305.16307
- Global Recordings Network (2026). Registry of Language Varieties (ROLV). Used with permission. https://globalrecordings.net/en/rolv
- Hammarström, Harald, Robert Forkel, Martin Haspelmath and Sebastian Bank (2026). Glottolog 5.4. Leipzig: Max Planck Institute for Evolutionary Anthropology. https://glottolog.org
- Joshi, Pratik, Sebastin Santy, Amar Budhiraja, Kalika Bali and Monojit Choudhury (2020). The State and Fate of Linguistic Diversity and Inclusion in the NLP World. Proceedings of the 58th Annual Meeting of the Association for Computational Linguistics (ACL 2020): 6282–6293. https://aclanthology.org/2020.acl-main.560/
- Kargaran, Amir Hossein, Ayyoob Imani, François Yvon and Hinrich Schütze (2023). GlotLID: Language Identification for Low-Resource Languages. Findings of the Association for Computational Linguistics: EMNLP 2023: 6155–6218. https://aclanthology.org/2023.findings-emnlp.410/
- Kreutzer, Julia, et al. (2022). Quality at a Glance: An Audit of Web-Crawled Multilingual Datasets. Transactions of the Association for Computational Linguistics 10: 50–72. https://aclanthology.org/2022.tacl-1.4/
- Kudugunta, Sneha, et al. (2023). MADLAD-400: A Multilingual And Document-Level Large Audited Dataset. Advances in Neural Information Processing Systems 36 (NeurIPS 2023), Datasets and Benchmarks Track. https://arxiv.org/abs/2309.04662
- Li, Xinjian, Shinnosuke Takamichi, Takaaki Saeki, William Chen, Sayaka Shiota and Shinji Watanabe (2023). YODAS: YouTube-Oriented Dataset for Audio and Speech. 2023 IEEE Automatic Speech Recognition and Understanding Workshop (ASRU). https://arxiv.org/abs/2406.00899
- List, Johann-Mattis, et al. (2022). Lexibank: A Public Repository of Standardized Wordlists with Computed Phonological and Lexical Features. Scientific Data 9: 316. https://lexibank.clld.org
- de Marneffe, Marie-Catherine, Christopher D. Manning, Joakim Nivre and Daniel Zeman (2021). Universal Dependencies. Computational Linguistics 47(2): 255–308. https://aclanthology.org/2021.cl-2.11/
- Moran, Steven and Daniel McCloy (eds.) (2019). PHOIBLE 2.0. Jena: Max Planck Institute for the Science of Human History. https://phoible.org
- Moseley, Christopher (ed.) (2010). Atlas of the World's Languages in Danger. 3rd edn. Paris: UNESCO Publishing. https://unesdoc.unesco.org/ark:/48223/pf0000187026
- NLLB Team, Marta R. Costa-jussà, et al. (2022). No Language Left Behind: Scaling Human-Centered Machine Translation. arXiv:2207.04672. https://arxiv.org/abs/2207.04672
- Oepen, Stephan, et al. (2026). HPLT 3.0: Very Large-Scale Multilingual Resources for LLMs and MT. Proceedings of the Fifteenth Language Resources and Evaluation Conference (LREC 2026): 1409–1434. https://arxiv.org/abs/2511.01066
- Ojo, Jessica, Odunayo Ogundepo, Akintunde Oladipo, Kelechi Ogueji, Jimmy Lin, Pontus Stenetorp and David Ifeoluwa Adelani (2025). AfroBench: How Good are Large Language Models on African Languages?. Findings of the Association for Computational Linguistics: ACL 2025: 19048–19095. https://aclanthology.org/2025.findings-acl.976/
- Omnilingual ASR team: Gil Keren, et al. (2025). Omnilingual ASR: Open-Source Multilingual Speech Recognition for 1600+ Languages. arXiv:2511.09690. https://arxiv.org/abs/2511.09690
- Omnilingual MT Team, Pierre Andrews, et al. (2025). BOUQuET: dataset, Benchmark and Open initiative for Universal Quality Evaluation in Translation. Proceedings of the 2025 Conference on Empirical Methods in Natural Language Processing (EMNLP 2025). https://aclanthology.org/2025.emnlp-main.1400/
- Open Language Data Initiative. FLORES+. Multilingual machine translation evaluation benchmark. https://huggingface.co/datasets/openlanguagedata/flores_plus
- Penedo, Guilherme, Hynek Kydlíček, Vinko Sabolčec, Bettina Messmer, Negar Foroutan, Amir Hossein Kargaran, Colin Raffel, Martin Jaggi, Leandro von Werra and Thomas Wolf (2025). FineWeb2: One Pipeline to Scale Them All: Adapting Pre-Training Data Processing to Every Language. arXiv:2506.20920. https://arxiv.org/abs/2506.20920
- Poelman, Wessel, Yanran Chen and Miryam de Lhoneux (2026). QQ: A Language Metadata Toolkit for Multilingual NLP. arXiv:2603.00620. https://arxiv.org/abs/2603.00620
- Pratap, Vineel, et al. (2024). Scaling Speech Technology to 1,000+ Languages. Journal of Machine Learning Research 25(97): 1–52. https://jmlr.org/papers/v25/23-1318.html
- Radford, Alec, Jong Wook Kim, Tao Xu, Greg Brockman, Christine McLeavey and Ilya Sutskever (2023). Robust Speech Recognition via Large-Scale Weak Supervision. Proceedings of the 40th International Conference on Machine Learning (ICML 2023). https://arxiv.org/abs/2212.04356
- Ritchie, Sandy, Daan van Esch, Uche Okonkwo, Shikhar Vashishth and Emily Drummond (2024). LinguaMeta: Unified Metadata for Thousands of Languages. Proceedings of the 2024 Joint International Conference on Computational Linguistics, Language Resources and Evaluation (LREC-COLING 2024): 10530–10538. https://aclanthology.org/2024.lrec-main.921/
- SIL International. Writing Systems Technical Resources. https://writingsystems.info
- SIL International. ISO 639-3 code set. Registration Authority for ISO 639-3. https://iso639-3.sil.org
- SIL International. SIL Locale Data Repository (SLDR). https://github.com/silnrsi/sldr
- Simons, Gary F., Abbey L. L. Thomas and Chad K. K. White (2022). Assessing Digital Language Support on a Global Scale. Proceedings of the 29th International Conference on Computational Linguistics (COLING 2022): 4299–4305. https://aclanthology.org/2022.coling-1.379/
- Singh, Shivalika, et al. (2025). Global MMLU: Understanding and Addressing Cultural and Linguistic Biases in Multilingual Evaluation. Proceedings of the 63rd Annual Meeting of the Association for Computational Linguistics (ACL 2025): 18761–18799. https://aclanthology.org/2025.acl-long.919/
- Skirgård, Hedvig, et al. (2023). Grambank reveals the importance of genealogical constraints on linguistic diversity and highlights the impact of language loss. Science Advances 9(16): eadg6175. https://doi.org/10.1126/sciadv.adg6175
- SpeechColab (2026). GigaSpeechBench: Multilingual Real-World Speech Recognition Benchmark. https://github.com/SpeechColab/GigaSpeechBench
- Tiedemann, Jörg (2012). Parallel Data, Tools and Interfaces in OPUS. Proceedings of the Eighth International Conference on Language Resources and Evaluation (LREC 2012): 2214–2218. https://aclanthology.org/L12-1246/
- Unicode Consortium (2026). Unicode Common Locale Data Repository (CLDR), version 49. https://cldr.unicode.org

## Maintainer, corrections and what's included

The Index is maintained by Sandy Ritchie, an independent researcher previously at Google and Google
DeepMind; it isn't affiliated with any organisation or company. Corrections: corrections@langtechindex.org,
or a GitHub issue
using the correction or new-source form (`.github/ISSUE_TEMPLATE/`); anything else: support@langtechindex.org. A service is included when it's
a product or open tool used across many languages and its maker publishes an official language list
(or, for a benchmark, per-language results) that can be read, cited and re-checked; the About page
says what's tracked and what's known to be missing. `data/checks/vendor_spotcheck.csv` records hand
checks of the most visible lists against their official pages.

## Licence

The code is under the [MIT licence](LICENSE). The data the Index publishes (`data/`, the site's data
files and the scores) is under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/),
which QQ's licence requires of data derived from it. Each upstream source keeps its own terms;
[NOTICE](NOTICE) lists them.
