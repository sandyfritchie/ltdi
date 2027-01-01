# Language Technology Development Index (LTDI)

Tracks how well technology supports each of the world's languages, and how much open data exists to build more. Modelled on the UN Human Development Index, it combines two 0–1 dimension indices with a geometric mean so a gap in either pulls the score down:

    LTDI = √(data × technology)

Unicode script encoding is reported but not scored: nearly every documented script is already encoded, so it only separated languages by whether a script was recorded. Locale data (Unicode CLDR) counts under technology.

LTDI builds on van Esch, Ritchie et al. (2024), [Connecting Language Technologies with Rich, Diverse Data Sources Covering Thousands of Languages](https://aclanthology.org/2024.lrec-main.331/), with language metadata and UNESCO endangerment levels from [LinguaMeta](https://github.com/google-research/url-nlp/tree/main/linguameta) and fallback scripts from [QQ](https://github.com/WPoelman/qwanqwa) (Poelman, Chen & de Lhoneux, [arXiv:2603.00620](https://arxiv.org/abs/2603.00620)). Because QQ is CC BY-SA 4.0, derived LTDI data carries the same licence (see [Licence](#licence)).

## Status

Every language in LinguaMeta (7,452 after macrolanguage rules), 11 technologies, 144 services and 261 indicators, scored end to end with a static site. Commercial coverage comes from providers' published language lists; data comes from FineWeb-2, MADLAD-400, HPLT 3.0, OPUS, Universal Dependencies, Wikipedia, open speech datasets, the Hugging Face Hub and public benchmarks.

## Pipeline

```
python -m ltdi.wikipedia_speakers      # fallback speaker counts from Wikipedia infoboxes
python -m ltdi.wikipedia_speakers --l2 # first- plus second-language totals for the 250 most spoken
python -m ltdi.qq                      # fallback scripts from QQ -> data/qq.csv (pip install qwanqwa)
python -m ltdi.backbone                # LinguaMeta language table (macrolanguage rules in config/macrolanguages.csv)
python tools/check_speakers.py         # flags counts >10x off Wikipedia -> .cache/speaker_check.csv
python tools/speaker_copies.py         # flags counts shared by related languages in one country (--write records seen)
python -m ltdi.collectors              # automated collectors -> data/records/*.csv
python -m ltdi.collectors --monthly    # slow Hugging Face and Wikipedia collectors (GitHub Actions, monthly)
python -m ltdi.collectors.history      # coverage history -> data/history.csv (clones two repos)
python -m ltdi.geo                     # language coordinates + Natural Earth basemap
python -m ltdi.areas                   # Glottography language areas, projected and simplified
python -m ltdi.collectors.census_languages  # census languages by country -> data/census_languages.csv
python -m ltdi.collectors.udhr         # UDHR Article 1 samples with ICU transliteration -> data/udhr_article1.csv
python tools/script_types.py /path/to/silnrsi/wstr  # script types from SIL WSTR -> config/script_types.csv
python -m ltdi.collectors.udhr_audio   # UDHR Article 1 recordings (GitHub Actions) -> data/udhr_audio.csv
python -m ltdi.score                   # records + config/methodology.toml -> data/scores.json, data/editions/<edition>.csv
python -m ltdi.sensitivity             # rank ranges across 1,000 weight/goal variations -> data/sensitivity.csv
python tools/validate.py               # compare with Joshi et al. and SIL DLS -> data/validation.json
python -m ltdi.build_site              # data/scores.json -> site/ (index.html, app.js, app.css, data/index.js,
                                       #   data/lang/*.json, site/language/<code>.html)
```

The core pipeline (backbone, scoring, site build, API and database export) requires only the Python 3.11+ standard library; tests need `pytest` and `jsonschema`. Optional dependencies in `pyproject.toml` are used only by specific collectors and tools: PyICU (romanisations), fastText (language ID), PyArrow, Hugging Face Hub, openpyxl, soundfile, zstandard, Shapely, qwanqwa and pycountry.

CI (`.github/workflows/check.yml`) runs tests, scoring, sensitivity analysis and the site build on every push and pull request, failing if the committed `site/` differs from a fresh build. After changing data, config or code, run `python -m ltdi.score && python -m ltdi.sensitivity && python -m ltdi.build_site` and commit the resulting `site/` changes. Builds are byte-for-byte deterministic.

The site bundles a compact index of all languages (scores, coverage, gaps and top opportunities) and loads per-language details on demand from `site/data/lang/<n>.json` (50 languages per shard). Serve `site/` over HTTP (`python tools/serve.py` or GitHub Pages); opening `index.html` directly from disk only works for small builds where details are embedded.

## Layout

| Path | Purpose |
| --- | --- |
| `config/language_overrides.csv` | Manual overrides for names, regions, speakers, map origins and notes |
| `config/sil_scripts.csv` | Current scripts added from SIL Writing Systems Technical Resources with CLDR or SLDR locales |
| `config/script_behaviours.csv` | Script rendering behaviours and word spacing from SIL (`tools/script_types.py`), for the database export |
| `config/udhr_texts.csv` | Wikisource UDHR Article 1 texts (with ICU transliteration) for recorded languages missing from UDHR in XML |
| `config/autonyms.csv` | Endonyms in each language's main script (from CLDR or Wikipedia) where LinguaMeta uses another script or romanisation |
| `config/script_types.csv` | Script types (abugida, abjad, syllabary, etc.) from SIL WSTR (CC BY-SA 4.0), for each script's type in the JSON API |
| `config/macrolanguages.csv` | Macrolanguages scored as single entries, absorbed members, and macrolanguage label routing |
| `config/crosswalk.csv` | Source code → LTDI code overrides where standard resolution fails |
| `config/written_standards.csv` | Spoken varieties mapped to the standard language their speakers write |
| `config/language_names.csv` | Vendor language name → LTDI code mappings where English names differ from LinguaMeta |
| `config/countries_extra.csv` | Population and internet-use figures missing from the World Bank (Taiwan, territories) |
| `config/census_names.csv` | Census language name → LTDI code mappings (multiple codes for grouped names, `-` to exclude) |
| `config/methodology.toml` | Indicators, goalposts, weights, tiers and dimension floor |
| `config/services.csv` | Tracked services: technology, role (consumer, regional, open, measured), name, provider and depth fields |
| `config/quality.csv` | Published quality figures: one row per service and test set (who measured it, when, its poor and good marks); `main` marks the one scored and shown |
| `config/quality_bands.csv` | Good, Fair and Low marks for each quality measure |
| `ltdi/records.py` | Common record format emitted by collectors, with provenance |
| `ltdi/collectors/` | One collector module per source |
| `data/records/` | Automated collector outputs |
| `data/manual/` | Hand-transcribed lists where no machine-readable page exists (`*.lists.csv`) |
| `data/editions/` | Archived edition tables (`<edition>.csv`) and metadata (`<edition>.json`: method version, config/record hashes, column schema) |
| `tools/og_image.py` | Generates social preview cards (`site/og.png` and per-language cards in `site/og/`) |
| `tools/validate.py` | Compares LTDI with Joshi et al. and SIL DLS (`data/validation.json`, shown on About) |
| `data/records/parts/` | What a measure is made of (web crawls, OPUS corpora, treebanks), written by its collector (`records.write_parts`); the language page's data tiles open into these |
| `tools/panlex_words.py` | One CSV per language of its PanLex words with English and third-language translations, uploaded to the `panlex-words-*` releases (Actions → PanLex word lists); lists them in `data/panlex_words.csv` and points the PanLex links at them |
| `tools/edition_diff.py` | Splits score changes between commits into methodology changes vs data changes |
| `site/src/` | Site source: HTML, CSS and ES modules (see `site/src/README.md`) |
| `site/` | Built static site |

## Technology scores

Each technology starts with a presence score: 0.25 for being offered at all, plus 0.75 times how many commercial services offer the language, up to five (`score_cap`): 1 scores 0.4, 5 or more score 1.0. Apps and devices count 1; developer APIs (`api` in `config/services.csv`), which people can't use directly, count `api_weight` (0.5). A company's list counts as an app where its own products use it (Google's and Microsoft's speech lists). Where a technology has fewer apps than five (keyboards, interfaces, OCR), its apps are the cap. An open model alone scores 0.25. Because scoring counts services rather than taking a share, adding a new service doesn't lower a language's score, except that a new keyboard, interface or OCR app raises those technologies' cap; `tools/edition_diff.py` separates this from real coverage changes, and `ltdi.sensitivity` tests leaving each provider out (`providers_left_out` in `data/sensitivity.json`).

A service with depth indicators (typing features, voice types, partial vs full translation) earns half its credit for listing the language and half for depth, so any listed support adds value. Measured quality scales a service's credit for translation, speech-to-text and text recognition, from half (as far below the Low mark as Good is above it, or worse) through three quarters (at the Low mark) to full (Good); unmeasured services count in full. Each service counts one figure per language (`ltdi/quality.py`): LTDI's own evaluation (`data/quality_scores.csv`) on FLORES+, BOUQuET, NTREX-128 or SALT-31 for translation, FLEURS for speech and FLORES+ or BOUQuET pages for text recognition, or else a published independent one from the last two years (`quality_max_age`). GigaSpeechBench is everyday speech, harder than FLEURS, so it counts only for languages FLEURS lacks. The marks are in `config/quality_bands.csv`, and the best commercial service's band is the technology's label for the language: Good, Fair, Low or Not measured. Self-reported figures, older results and MMLU-ProX appear on language pages for reference without affecting scores.

For language models, availability comes from official language lists and is multiplied by a benchmark quality factor (`0.5 + 0.5 × measured_quality`). A language absent from app lists but measured above the benchmark minimum earns the 0.25 base.

Language identification is scored by presence (`any_tool`): full credit if any tracked open or commercial identifier recognises the language, since what matters is whether text can be detected at all. Language identification, voice assistants and locale data carry half weight: voice assistants largely combine already-scored components (speech-to-text, text-to-speech and LLMs), and locale data is a prerequisite rather than an end-user product.

## Ranks and tiers

Each dimension has a floor of 0.05 so an empty dimension does not zero out LTDI. Ranks break ties using the mean of unfloored dimension scores, so any language with recorded resources outranks those with none. Among languages at the floor, untranscribed recordings and PanLex lists of 20 to 1,000 words also count towards the order (`[dimensions.data.traces]`). Remaining ties share a rank (`=1,914`), and language pages display the unfloored score wherever the floor applies.

Tiers are defined in `[tiers]` in `config/methodology.toml`:
- **By score:** Very high (≥ 0.90), High (≥ 0.75) and Medium (≥ 0.60).
- **By stage (below Medium):** Commercial (a commercial or regional service for speech-to-text, text-to-speech, translation, language models or voice assistants, or two services in any technology), Keyboard only (layouts on Gboard, SwiftKey or iOS, with no other commercial service), Open only (open tools only), Data only (data or CLDR/SLDR locale data, with no technology), and None recorded. Stages describe type rather than volume, so an Open only language can outscore a Commercial one.

Worldwide commercial services with published language lists count in a technology's share. Regional providers (Yandex, Baidu, Naver Papago, Tilde, Sarvam AI, Reverie, Bhashini, Lelapa AI, GhanaNLP Khaya, Sunbird AI, Intron, Lesan AI) count together as one extra commercial service—only for the languages they offer, using the highest credit among them—so they can raise a language's score without penalising languages outside their regions. Providers appear alphabetically on the site, with open source last.

## Sources

Vendor pages are parsed by `ltdi/collectors/vendors.py` using language codes where given, or English names resolved via LinguaMeta and `config/language_names.csv`. Unresolved names are printed on each run.

| Dimension | Indicator | Source | Method |
| --- | --- | --- | --- |
| Reported, not scored | Main script encoded | Unicode CLDR script metadata | automated |
| Reported, not scored | Mobile OS shares (Android / iOS) | StatCounter Global Stats (12-month mobile page views by country, weighted by online speakers; `ltdi/collectors/mobile_os.py`, `mobile-os.yml`) | automated |
| Data | Web text (words) | Largest of FineWeb-2 (scaled by the in-language share of a sample of its lines: `data/fineweb2_lid.csv`, `tools/fineweb2_check.py`), MADLAD-400 clean (`config/madlad_words.csv`, `tools/text_words.py`) and HPLT 3.0 (`config/hplt_words.csv`, `tools/hplt_words.py`, sampled and verified with GlotLID). Discounted by `1 − 0.5 × bible_share` using FineWeb-2 or MADLAD-400 audit figures. | automated |
| Data | Parallel text (sentence pairs) | OPUS (all corpora with English, and whole corpora a language has only in another pairing: `config/opus_other_pairs.csv`) plus Google's professionally translated SMOL and GATITOS (`config/smol_counts.csv`, `tools/smol_counts.py`, deduplicated across directions). Web-mined OPUS corpora up to 20M pairs are scaled by the in-language share in a GlotLID sample (`ltdi/collectors/opus_lid.py`). | automated |
| Data | Annotated text (treebank words) | Universal Dependencies (latest release, pinned per treebank tag) | automated |
| Data | Wikipedia articles and active editors | Meta-Wiki List of Wikipedias. Articles are capped at 1,000 per active editor (minimum 10,000) to limit bot-generated stubs; multi-language editions (Nahuatl, Emilian-Romagnol, Dutch Low Saxon, Dinka) are excluded. | automated |
| Data | Open speech data (hours) | Sum of human-transcribed open datasets: Common Voice 27.0 (Scripted) and Spontaneous Speech 5.0, YODAS2, WAXAL, Shrutilipi, Kathbath, IndicVoices, Vaani, NaijaVoices, Multilingual LibriSpeech, VoxPopuli, ParlaSpeech 4.0, ParlamentParla, KSC2, AISHELL-1, AISHELL-3, Zeroth-Korean, BembaSpeech, JSUT, African Next Voices (Swivuriso, AfriVoices-KE, RobotsMali Bambara), SPRING-INX, RESPIN, WorldSpeech and EuroSpeech (only segments in the language, not repeated and not already in ParlaSpeech or ParlamentParla: `tools/parliament_speech.py`, `config/parliament_speech.csv`), WaZoBiaSpeech, AfriVoice (deduplicated against WAXAL), NCHLT Speech, OpenSLR corpora, Omnilingual ASR Corpus, WAXAL TTS, Bloom Library (`config/speech_datasets.csv`; `tools/audio_hours.py` measures datasets without per-language totals, re-checked quarterly by `measured-refresh.yml`; `tools/speech_overlap.py` flags overlaps; machine-transcribed sets like GigaSpeech 2 and WenetSpeech are excluded) and free Mozilla Data Collective datasets (`ltdi/collectors/mdc.py`). Paid or restricted corpora (`data/licensed_speech.csv`, `config/licensed_speech.csv`, `config/ldc_speech.csv`) are listed on language pages without affecting scores. | automated and curated |
| Data | Datasets on the Hugging Face Hub | Hub API listing by language tag; datasets tagging >20 languages count fractionally (`20 / n`), and >1,000 not at all. Codes that mean something else on the Hub are listed in `config/hf_tags.csv`. | automated |
| Data | Dictionary entries (1,000 to 1M, log scale) | PanLex 2024-03-01 dump via Hugging Face (`cointegrated/panlex-meanings`, pinned), summed across varieties (`ltdi/collectors/panlex.py`). | automated |
| Orders languages at the floor | Untranscribed speech (hours) | MMS ulab v2 via its segmented copy (`tools/untranscribed_speech.py`, `config/untranscribed_speech.csv`, `ltdi/collectors/untranscribed_speech.py`). | run by hand |
| Shown, not scored | Wiktionary in the language | Entries in the Wiktionary edition written in the language (words of all languages, explained in it), from Meta-Wiki's table of Wiktionaries (`ltdi/collectors/wiktionary.py`); shown with PanLex on the language page. | automated (monthly) |
| Data | Public benchmarks (21 tracked; 6+ = full marks) | FLORES+, Belebele, FLEURS, BOUQuET, NTREX-128, WMT24++, MILU, Global-MMLU, MMMLU, INCLUDE, XNLI, MGSM, IrokoBench, Global PIQA, MMLU-ProX, EuroEval, GigaSpeechBench, Sunbird Speech Benchmark, SEA-HELM, AmericasNLP, ALM-bench | automated |
| Tech | Keyboards | Gboard, Apple iOS, SwiftKey; Keyman and Linux XKB (open; braille and unencoded-script packs excluded). Depth: Apple's four keyboard features. | automated |
| Tech | Speech-to-text | Google Cloud STT, Azure AI Speech, iOS dictation, Amazon Transcribe, YouTube automatic captions, ElevenLabs Scribe, Deepgram Nova, AssemblyAI STT-3.7, Universal-2, Speechmatics, xAI Grok, Mistral Voxtral, Alibaba Cloud Model Studio, Meta Muse Voice Transcribe (`speech_vendors.py`, `docs_vendors.py`, `more_vendors.py`; OpenAI's GPT Transcribe and the Gemini API's transcription publish no language list). Open: Whisper, MMS, Omnilingual ASR, SeamlessM4T v2, Cohere Transcribe 2. Depth: Azure features. Quality: independent 2026 GigaSpeechBench error rates (`gigaspeechbench.py`) for Google Chirp 3, Azure AI Speech, Deepgram Nova-3, Alibaba FunASR Realtime, Whisper large-v3 and Omnilingual ASR 3B. | automated |
| Tech | Text-to-speech | Google Cloud / Gemini API (Cloud TTS and the Gemini API's TTS models), Azure AI Speech, Amazon Polly, OpenAI API text-to-speech, ElevenLabs (Eleven v4/v3), Deepgram Aura, xAI Grok, Mistral Voxtral TTS, Alibaba Cloud Model Studio, iOS VoiceOver (Speechmatics preview is English-only and excluded). Open: MMS-TTS, eSpeak NG, Piper, SeamlessM4T v2, CosyVoice 2. Depth: Google voice types. | automated |
| Tech | Translation | Google Translate (`translate_app.py`), Azure Translator, DeepL, Amazon Translate, Apple Translate, Alibaba Cloud Machine Translation / Qwen-MT, Cohere Command A Translate, Samsung Galaxy AI Live Translate and Interpreter. Open: NLLB-200, MADLAD-400 MT (with 2026 independent BOUQuET chrF++ scores), Wikimedia MinT, TartuNLP, OPUS-MT, IndicTrans2, SeamlessM4T v2, Apertium (`open_tools.py`). Depth: DeepL and Azure Translator features. | automated |
| Tech | Language models | Availability: Gemini, Copilot (text and voice), ChatGPT, Claude and Grok (`listed_only`: app-setting/App Store lists), Apple Intelligence Writing Tools, Samsung Galaxy AI Writing Assist, Meta AI (Llama 4), Mistral AI, Qwen (Qwen3), Cohere (Command A+), Amazon Nova (15 optimised languages); open: Tiny Aya and models made for a region's languages from their model cards (AfriqueLLM, Sunflower, InkubaLM, SEA-LION v5, Sailor2, Sarvam-105B; `ltdi/collectors/open_llms.py`) (Gemma 4, Muse Glimmer and DeepSeek publish no list). Scored quality: AfroBench (2025, GPT-4o and Gemini 1.5 Pro: translation, chrF 25–50; six other tasks as a share of the English score, 70–95%), Global PIQA (2026, Frontier models: best of Gemini 3.1 Pro, GPT-5.4, Claude Sonnet 4.6; 70–90%), and BOUQuET (2026, Frontier & open LLMs: best of 6 non-Meta models; chrF++ 25–50; scores <25 discount listed apps without counting unlisted languages as offered). Reference only (not scored): Anthropic Global-MMLU (Claude Fable 5.2), OpenAI MMMLU (o3), MMLU-ProX (Published models). | automated; some lists hand-transcribed |
| Tech | Interface language | iOS system languages, Android (AOSP framework resources), Windows display languages, Microsoft 365 display languages. Open: Firefox, LibreOffice (≥70% Weblate coverage), WordPress language packs, MediaWiki (`mediawiki.py`: ≥100 core messages updated in the past year or ≥90% translated). Depth: full vs partial on Windows and Microsoft 365. | automated |
| Tech | Text recognition (OCR) | Google Cloud Vision, Azure AI Vision, iOS Live Text, ABBYY FineReader, Mistral OCR, Amazon Textract. Open: Tesseract, EasyOCR, Surya. Depth: Google supported vs experimental; Azure handwriting. | automated |
| Tech | Spelling and grammar | Microsoft 365 proofing tools, Chrome spell check (Chromium dictionaries), macOS spelling correction, DeepL Write, Grammarly. Open: LibreOffice Hunspell dictionaries, LanguageTool. | automated |
| Checklists only | Word-frequency lists (not scored) | Corpus Crawler (pinned), shown in keyboard/spelling readiness checklists and on language pages (`corpuscrawler.py`). | automated |
| Tech | Voice assistants (half weight) | Siri, Alexa / Alexa+ (skills plus launch announcements, checked Nov 2026), Bixby (Oct 2026 announcement), ChatGPT Voice, Claude voice mode (in-app settings, Nov 2026), Copilot Voice and Gemini Live / Gemini for Home (the Gemini Live API's languages; the app publishes none, and Gemini is replacing Google Assistant). Meta AI voice and Grok voice publish no list. | automated and hand-read |
| Tech | Services covering some regions | Translation: Yandex, Baidu, Naver Papago, Tilde, Sarvam AI, Reverie, Bhashini, Lelapa AI, GhanaNLP Khaya, Sunbird AI, Lesan AI. Speech-to-text: Yandex SpeechKit, Sarvam, Reverie, Bhashini, Lelapa, Khaya, Sunbird, Intron. Text-to-speech: Yandex SpeechKit, Sarvam, Reverie, Bhashini, Khaya, Sunbird, Intron. | hand-read (`regional.py`) |
| Tech | Language identification (half weight) | Amazon Comprehend, Azure AI Language; open: GlotLID v3, CLD3, AfroLID. | automated |
| Tech | Locale data (half weight) | Unicode CLDR coverage (basic, moderate, modern); fallback: SIL SLDR character set counts as half of basic. | automated |

## Spoken varieties and their written standard

Many languages are primarily spoken while their speakers read and write a related standard language (for example, Egyptian Arabic / Modern Standard Arabic, Wu / Mandarin, Marwari / Hindi, Swiss German / German). `config/written_standards.csv` lists 92 such varieties. Each is scored, ranked and tiered on its own resources alone so the standard's written data and tools are not double-counted.

Only opportunity cards account for the standard. Technology opportunities inherit the standard's higher values for written data, locale data and text technologies (`[written_standard]` in `config/methodology.toml`) so teams are not told to build a Kölsch keyboard for German; instead, keyboards, translation and LLMs get adaptation cards for the variety's own informal spellings. Text-to-speech counts the standard at half weight (`partial`), since a standard voice is intelligible but not how people speak. Data opportunities and starter kits use the variety's own records.

Varieties are listed here when schooling, press and official writing use the standard and writing in the variety itself is mostly informal. Varieties with their own written standard, literature or official status (such as Saraiki, Western Punjabi, Low German, Scots, Sicilian, Neapolitan, Venetian and Montenegrin) are scored independently.

Two exceptions—Dari (written as standard Persian in Afghanistan) and Southern Pashto (written as standard Pashto)—are marked `shares_written_form`. Because corpora label their writing `fa` and `ps`, they inherit the standard's written resources in scoring while keeping their own speech resources.

## Map, Charts and filters

"No commercial service" has one definition across the site (Ranking summary, Technology support icons and Charts bars): no commercial or regional service found for the language. Open models and benchmark results alone still count as a gap; spoken varieties count only their own services; LLM counts reflect official language lists even though models may respond in unlisted languages.

Regions follow the UN M49 standard (`config/m49_regions.csv`, `ltdi/regions.py`): the five statistical regions (Africa, Americas, Asia, Europe and Oceania), their sub-regions and, in Africa and Latin America, their intermediate regions, shown by everyday names (South Asia for M49's Southern Asia, West Africa for Western Africa). A language is in every region where any of its countries is; its home region is that of its largest country (with overrides in `config/language_overrides.csv`). Every view supports filtering by region, country, tier, language family (Glottolog top-level families with ≥30 living languages or ≥10M speakers) and script; languages appear in every country and region where they are spoken. Ranking and Opportunities export the filtered view as CSV.

- **Charts (`#charts`):** Shows current coverage by languages and by speakers, regional score distributions, and growth since 2019. Can also filter by provider: coverage bars and regional strips then show only that provider's main products (shares are not directly comparable across providers because tracked product counts differ).
- **Opportunities (`#opportunities`):** Can filter by provider to show only gaps in that provider's main products, naming the product on each card. With **Show opportunities** enabled on Ranking, the table orders languages identically and each status icon opens its opportunity card.
- **Map (`#map`):** Displays either **Areas** (from Glottography, CC BY 4.0: mainly its digitisation of Asher & Moseley's *Atlas of the World's Languages*, 2007, contemporary version, with regional atlases where that has none; ~2,950 ranked languages) or **Languages** (one point per language, for all 6,958 ranked languages), on a Natural Earth Equal Earth basemap. Because Equal Earth preserves area, pixel shares in the legend match land shares (counting the highest-tier language where areas overlap). For English, Swahili, Persian, Urdu, Filipino, Korean, Lao, Kyrgyz, French, Spanish, Portuguese and Arabic, areas use Glottography's official-language polygons where they fit LinguaMeta's speaker distribution better (`ltdi/areas.py`). `ltdi/areas.py` also lists the languages that take another atlas's area instead (`PREFER`), those given an assumed area, the outline of the countries or provinces (Natural Earth) where they're mainly spoken (`ASSUMED`), and those cut to the countries where they're spoken (`CUT`). Areas shown nowhere because they're outside where the language is spoken are in `NOT_DRAWN`, and points corrected by hand or from Glottolog in `config/map_points.csv`. Language pages show a mini map of the same area or point.

## Writing samples and recordings

Language pages display Article 1 of the Universal Declaration of Human Rights where available (`ltdi/collectors/udhr.py`, stage-4 texts from `eric-muller/udhr`, plus Wikisource entries in `config/udhr_texts.csv`). Where multiple texts exist, the build picks the main script, then the language-level tag, then the plainest version. Languages with neither a UDHR text nor a UDHR recording fall back to an example sentence from Tatoeba or Wikipedia (`data/writing_samples.csv`).

Where Wikimedia Commons has a freely licensed (public domain, CC0, CC BY or CC BY-SA) reading of Article 1 up to 25 seconds long, the page embeds an audio player (`ltdi/collectors/udhr_audio.py`, run on GitHub Actions). Recordings are never paired with non-matching text.

## About page

The About tab (`#about` / `/about`) presents the Index's scope, methodology, source coverage (computed at build time by `coverage()` in `ltdi/build_site.py`), writing systems overview and caveats in plain language. Keep it in sync with this README when sources or methods change.

## Countries

Native speaker counts by country come from LinguaMeta. Immigrant, diaspora and additional Indigenous populations come from national censuses (`ltdi/collectors/census_languages.py`): the UNSD census database (86 countries and territories), US ACS 2017–2021, UK ONS 2021, Australia ABS 2021, Statistics Canada 2021 and Brazil IBGE 2022. Census counts apply only where LinguaMeta has no count for that country and at least 1,000 speakers are recorded; they affect country/region filters and reach estimates without altering world totals or scores.

Historical charts (`ltdi/collectors/history.py`) track coverage since 2019 from public records:

| Series | Source |
| --- | --- |
| 10+ hours of open transcribed speech | Common Voice releases since 2019 |
| Full locale data | CLDR modern-coverage locales per release (dated via npm) |
| Commercial translation | Git history of DeepL's language table (from May 2025) |
| Open MT, open ASR, reading benchmark | Release dates of NLLB-200, Whisper and Belebele with current language lists |

## Varieties

Dialects and regional varieties (`ltdi/varieties.py`, `data/varieties.csv`) combine Global Recordings Network's Registry of Language Varieties (ROLV, used with permission) and Glottolog's lowest-level dialects. `.github/workflows/rolv.yml` fetches ROLV (`python -m ltdi.collectors.rolv --fetch`, or `--from <folder>` for local files). Retired codes, historical stages (such as Middle Cornish) and redundant names are dropped; matching ROLV and Glottolog entries are deduplicated. Language pages list varieties, Plan and Shortlist display counts, search matches variety names, and the API and database export full metadata. Counts are not scored because they reflect cataloguing effort as much as linguistic diversity.

## Plan, Shortlist and Compare

- **Plan (`#plan`):** Helps product teams prioritise which languages to add next. Pick a technology and a starting point—nothing, a tracked service, a pasted list, or **well-served languages** (offered by at least half of tracked worldwide services or at least `full_min` = 3, with LTDI ≥ `served_min` = 0.63 or sufficient open data, and better than Low quality where measured). Remaining languages are ranked by projected online speakers in five years, showing scripts, native countries (forming locales like `pnb-Arab-PK`), open models, open data by category (for speech: read, spontaneous, media, plus FLEURS/Common Voice test-set ticks) and shortfall against a target (1,000 hours, 1M sentence pairs or 100M words).
  - **Switches:** **Include varieties of major languages** (off by default) includes spoken varieties from `config/written_standards.csv`; **Commercially usable data and models only** filters by `commercial = yes` in `config/resources.csv`. Datasets excluded for a technology (`not_for`, such as Swivuriso and YODAS2 for TTS) are omitted automatically.
  - **Ready to build:** Flags languages with both sufficient training data and a public evaluation set (100+ speech hours + FLEURS/Common Voice for ASR; 10+ voice-suited hours for TTS; 100K+ sentence pairs + FLORES+ for MT; 100M+ web words + Belebele/FLORES+ for LLMs). Self-reported model error rates (such as Omnilingual ASR's in-domain held-out rates) are excluded. All settings live in the URL for sharing, and CSV export includes readiness checklists and commercial coverage.
- **Shortlist (`#shortlist`):** Collects languages starred (`+`) from Plan, language or opportunity pages into a shareable table with combined online reach, a cross-technology support grid, and CSV/JSON **builder packs** (family, scripts, engineering flags, relatives, Hugging Face `load_dataset` configs and URLs).
- **Compare (`#compare`):** Compares one technology across providers (`#compare?m=p&t=speech_input&c=google.apple`) or one provider across technologies (`#compare?m=t&p=apple`), using each provider's main products. Includes **Show differences only** (`&d=1`), **Include unsupported languages** (`&n=1`), shareable URLs and CSV download.

## Families and engineering flags

`ltdi/families.py` records each language's Glottolog lineage (pinned release), excluding non-genealogical groupings (sign languages, pidgins, artificial languages). Opportunity pages, the API and the database list up to three better-scored relatives from the language's own Glottolog subgroup or the one above it (groups ≤ 100 languages) that share the same main script.

`ltdi/engineering.py` flags writing traits that increase engineering effort: right-to-left (`rtl`), complex shaping (`shaping`), no word spaces (`nospace`), input method required (`ime`, all from CLDR script metadata), multiple scripts (`scripts`, LinguaMeta) and cross-script look-alike letters in web text (`lookalike`, from FineWeb-2 character samples). Unmarked tone/vowels and orthographic variation have no cross-language source and are not flagged.

## Demand signals and changes

Language pages show demand context alongside speaker counts: official status by country (CLDR territory data; `ltdi/demand.py`), Wikipedia page views over the last 12 months (`wikipedia_views`), and Hugging Face Hub models targeting the language (≤ 5 languages tagged, ≥ 10 downloads in 30 days; `hf_models`). Official countries appear in bold in Plan and all four signals are included in the Plan CSV.

**Growth over time.** Charts show cumulative growth since 2019 and half-yearly additions (`data/history.csv`, `python -m ltdi.collectors history`). Language pages list their own additions, and `/changes.xml` publishes an Atom feed (`ltdi/changes.py`). Rebuilt history reports additions only so renamed entries do not look like removals; from the second edition onward, consecutive edition tables are compared in both directions.

## Checks

`python -m pytest tests` covers the pipeline. `tests/browser/smoke.js` opens every view in Chromium and fails on script errors, missing files, horizontal overflow (at 1280, 400 and 320px), broken routing or axe-core accessibility violations in light and dark mode. `tests/js/modules.mjs` verifies the ES modules (`site/src/README.md`). All three run in CI (`.github/workflows/check.yml`). To run the browser and module checks locally:

```
python tools/serve.py 8765 &     # serves site/ like GitHub Pages
npm ci && npx playwright install chromium
node tests/js/modules.mjs
node tests/browser/smoke.js
```

## Addresses

Each language has its own canonical URL (`/language/yo`) with its own title, description and social preview card. About and Opportunities also have dedicated URLs (`/about`, `/opportunities`; filtered Opportunities uses `/#opportunities?r=Africa`), while other views use hash routes (`/#plan?t=mt`, `/#charts`). Legacy `/#lang-yo` links redirect to `/language/yo`.

The home page includes schema.org `Dataset` metadata for Google Dataset Search. Every HTML page is a lightweight shell loading content-hashed `app.css`, `app.js` and `data/index.js` (`ltdi/pages.py`). Per-language pages, `/about`, `/opportunities`, `sitemap.xml` and the JSON API are generated at publish time rather than committed. The self-contained preview (`site/artifact.html`) inlines all assets and uses `#lang-<code>`.

## JSON API

Stable per-language JSON endpoints for external tools:

```
https://langtechindex.org/api/v1/index.json             all languages with scores and file links
https://langtechindex.org/api/v1/languages/yo.json      single language profile
https://langtechindex.org/api/v1/schema.json            JSON Schema for language files
https://langtechindex.org/api/v1/services.json          services and benchmarks by technology
https://langtechindex.org/api/v1/indicators.json        indicator units and usual notes
https://langtechindex.org/api/v1/sources.json           sources keyed by record source ID
https://langtechindex.org/api/v1/languages.ndjson.gz    all language files combined (gzipped NDJSON)
https://langtechindex.org/api/v1/lookup.json            ISO 639-3, Glottocode and name lookup
```

Within v1, fields are only added, never renamed or removed. Values update each edition (`edition`); method changes increment `methodology_version`; breaking changes move to `/api/v2/` while keeping v1 live for at least one edition. Generated at publish time by `python -m ltdi.api` in `pages.yml`.

## Database download

`#download` provides every recorded value as plain tables without LTDI scores: `site/data/ltdi-database-<edition>.zip` (CSVs, column README and `datapackage.json`) and `ltdi-database-<edition>-sqlite.zip` (indexed SQLite database). Tables: `languages`, `varieties`, `technologies`, `services`, `service_languages`, `datasets`, `dataset_languages`, `language_facts` and `indicators`.

Dataset locations come from `data/dataset_access.csv` (`tools/access_ids.py`, monthly) and per-dataset Mozilla Data Collective records (`data/mdc_datasets.csv`). The archives and `site/data/database.json` are generated at publish time (`python -m ltdi.export` in `pages.yml`) and are not committed. Licensed CC BY-SA 4.0; listed datasets retain their own licences.

## Opportunities

`ltdi/opportunities.py` compares each language's current resources against what each technology needs and proposes one of three actions:

| Type | Meaning |
| --- | --- |
| Share or ship | Launch the product, or open up what exists |
| Improve | Support exists, but quality lags (where services are also missing, this joins the share card for that technology: one card, its figure the best measured, its steps the improve card's then the launch) |
| Collect | Underlying data is scarce |

`Priority = reach × gap × need × weight`, where `reach = max(0, log10(potential users) − 4)`, `need = 1 − current_score` (counting commercial and regional services only on share/improve cards, never open models), and `weight` is the technology's index weight (`1` for data collection). Missing benchmarks and locale data do not generate standalone cards; they fold into the "Still needed" list of the technology they block (`FOLD`). Unserved main technologies without another rule get a first-step card (`FIRST`).

Each opportunity also carries an effort tag (`S`, `M`, `L` or `XL`, tie-breaker only) based solely on open resources (`EFFORT`):
- **Shipping a technology:** `S` if a commercially usable open model covers the language (excluding non-commercial models like NLLB-200, MMS and Tiny Aya, formant synthesis like eSpeak NG, and unverified ASR models lacking FLEURS or 50 hours of open speech); `M` if only open data suffices (≥10 hours of voice-suited speech for TTS, excluding YODAS2); `L` otherwise.
- **Collecting speech:** `M` with ≥5 hours of open speech, `L` with <5 hours, `XL` with none.
- **Voice assistants** (combining ASR, LLM and TTS): `M` if all three have shippable open models, `L` for two, `XL` for one or none. Open LLMs count only where makers publish a language list (Qwen3, Llama 4, Tiny Aya and the regional open models).

Rules fire only when prerequisites exist (for example, text technologies and benchmarks require written text; Wikipedia growth requires an existing Wikipedia). Languages with nothing recorded receive a single documentation card instead, grouped at the end of the Opportunities list.

Opportunities store priorities under three user counts (ranked by five-year users by default):
- **All speakers** (LinguaMeta).
- **Users today:** Speakers online (World Bank internet use weighted by per-country speakers).
- **Users in five years (default):** Projected internet use (capped at +4 percentage points/year, slowing near saturation) times population growth, with a momentum boost of `min(2, 1 + log2(user_growth) / 2)`.

`python -m ltdi.collectors connectivity` requires access to `api.worldbank.org`.

### For builders

Each opportunity detail page (`#opp-<language>-<rule>`, e.g. `#opp-sw-tts-share`) provides:
- **Teams** that can act (used by the team filter).
- **Plain-language summary** of coverage and available open resources.
- **Starter kit:** Ready-to-use open datasets and models with sizes, licences and commercial-use status (`config/resources.csv`).
- **Still needed:** Concrete next steps tailored to what the language already has (`steps` in `find()`).
- **Reach by country** and **For builders** (engineering flags, better-supported relatives, and ready-to-copy Hugging Face `load_dataset(...)` snippets from `data/dataset_access.csv`, excluding SIL Bloom speech which requires a custom script).

Card copy names platforms and open resources, never companies.

## Known limitations

- **Single-vendor depth:** Keyboard and TTS depth indicators come from one provider each (Apple and Google); ASR, translation and LLMs have two.
- **Unlisted and hand-read providers:** Gemma 4, Muse Glimmer, DeepSeek, Samsung Keyboard, Facebook, WhatsApp and Google Search publish no official language list and are excluded. Grok uses its App Store listing, Meta AI uses Llama 4's model card, and Qwen uses Qwen3's list (Qwen3.5 gives a count without a list). Hand-copied lists (ChatGPT, Claude, Meta AI, Mistral AI, Qwen and regional providers) are audited by `tools/stale_lists.py`, which opens a GitHub issue after three months.
- **Narrow proofing & assistant lists:** Most tracked proofing tools beyond Microsoft 365 cover only major languages. Google's voice assistant counts the Gemini Live API's languages; Siri's country-only list infers Portuguese, Russian and Japanese from Brazil, Russia and Japan.
- **Speech data heterogeneity:** Open speech hours sum disparate sources. YODAS2 hours are scaled by the in-language share of sampled subtitles (`tools/yodas_check.py`, `config/yodas_language_share.csv`). IndicVoices durations are measured directly (`audio_hours.py --ranged`); Vaani uses dataset card totals; FLEURS (test set) is excluded from training totals; NaijaVoices is non-commercial.
- **Web and parallel text noise:** Web crawls for underrepresented languages often contain wrong-language text (Kreutzer et al., 2022). FineWeb-2 filters with GlotLID, Wikipedia counts are capped per active editor, and mass-tagged Hugging Face datasets count fractionally. OPUS web-mined corpora are LID-sampled to filter out wrong languages, but poor translations remain, making OPUS totals an upper bound and overlapping across corpora.
- **Fonts (checked, not scored):** Google Noto renders 755 of 764 languages with documented orthographies in Hyperglot or CLDR (the remaining 9 fail on reference-data quirks) and all 1,205 languages sampled from FineWeb-2 (`ltdi/collectors/fineweb_chars.py`), leaving ~5,100 languages with only their script checked. FineWeb-2 character samples also expose cross-script look-alikes (such as Greek `ε` for `ɛ` in Bambara, Mossi, Fon, Fanti and Kabyle).
- **English placeholder:** English is absent from FineWeb-2 and recorded at a nominal value above the goalpost.
- **Scarce quality data:** Only LTDI's own evaluations and independent ones from the last two years (`quality_max_age`) discount scores. Recent self-reported bands (ElevenLabs, AssemblyAI) and benchmarks (Anthropic Global-MMLU, OpenAI MMMLU), plus MMLU-ProX, are shown without affecting scores. Results older than two years (Google Translate FLORES-200 2023, NLLB-200 2022, Whisper FLEURS 2023) are excluded. Unmeasured services count in full.
- **Metadata gaps:** LinguaMeta lacks scripts for ~1,000 languages (QQ fills ~690; 71 ambiguous entries are held in `config/qq_scripts_held.csv`) and speaker counts for ~1,900 (Wikipedia infoboxes fill 834). Languages without speakers cannot be ranked by reach. For the 250 most spoken languages, Wikipedia's L1+L2 total (`data/wikipedia_l2.csv`) replaces LinguaMeta's where larger; Glottolog fills missing countries without speaker counts (excluding constructed languages).
- **Umbrella macrolanguages:** Pashto, Cree, Inupiaq, Fula, Ojibwa, Sardinian, Kanuri and Kongo (`[macrolanguage]` in `config/methodology.toml`) inherit missing or zero indicators from their most-spoken member.
- **Speech vs text locales:** Speech locales (`ar-EG`) count for the local variety (`config/crosswalk_speech.csv`). Country TTS voices count for both the variety and the standard. Text locales count as the standard.
- **Endangerment:** UNESCO levels from LinguaMeta, falling back to Glottolog AES (`ltdi/glottolog.py`). Misassigned minority-variety levels are corrected in `config/endangerment_overrides.csv`; multi-step disagreements between LinguaMeta, Glottolog and UNESCO (Wikidata P1999) were reviewed in December 2026 (`data/checks/endangerment_review.csv`). Extinct languages with recorded speakers are marked **Revitalizing**; extinct languages with no speakers keep their pages but are excluded from rankings, totals and charts.
- **Reach and census limits:** National connectivity averages overstate rural and minority-language access. Many countries with large diaspora populations lack usable census language tables (France, Germany, Spain, Italy, the Netherlands, Sweden, Norway, Denmark, Gulf states, Japan, South Korea, Nigeria). Census questions, dates and groupings (such as unspecified "Chinese") vary by country; non-speaker tables (households, literacy, ethnic groups) are excluded.

## How stable the ranks are

`python -m ltdi.sensitivity` re-scores every language 1,000 times with random variations: technology and data weights at 0.5×–1.5×, log-scale data goals at 0.1×–10× (linear benchmark goal at 0.5×–1.5×), and floor at 0.025–0.075. Results go to `data/sensitivity.csv` (5th, 50th and 95th percentile ranks and LTDI) and `data/sensitivity.json`. Runs are seeded and verified in CI.

Language pages display the 5th–95th percentile range ("Rank range 69–79") and the ranking table shows it on hover. Median movement is 4 places in the top 60 and 16 in ranks 61–200, widening to 274 in ranks 201–1,000 where tier is more informative than exact rank. Fixed scenarios confirm that giving voice assistants full weight or dropping them moves no top-300 language by more than 10 places; equal technology weights move 14.

Nearly 6,500 of the ~6,958 ranked languages have no counted quality measurement at all.

## Validation

`tools/validate.py` compares LTDI against two earlier classifications and flags the 30 largest percentile disagreements for each:

- **Joshi et al. (2020) resource classes (0–5)** via QQ (2,032 ranked languages): Spearman correlation 0.60; median LTDI rises cleanly with every class (0.05, 0.23, 0.58, 0.77, 0.88, 0.98).
- **Simons, Thomas & White (2022) Digital Language Support** (public 10% sample at [sil-ai/dls-results](https://github.com/sil-ai/dls-results), fetched at runtime; 671 ranked languages): Spearman correlation 0.68 with DLS score and 0.63 with level.

Across the 188 languages covered by all three, LTDI correlates more closely with each study (0.62 with Joshi et al., 0.74 with DLS) than the two studies do with each other (0.56). Re-run `tools/validate.py` after scoring changes (requires network access); results appear on the About page.

## Reproducibility

- **True retrieval dates:** `ltdi/http.py` stores download dates and SHA-256 hashes alongside cached pages. A record's `retrieved` date reflects the oldest cached bytes used, so re-running from cache never freshens dates. Use `--refresh` to re-download all pages, or `--max-age DAYS` to refresh older cache entries.
- **Source manifest:** Collector runs update `data/sources_manifest.csv` with every URL or repository commit read, its SHA-256 and its download date.
- **Pinned sources:** Repository sources (CLDR, FineWeb-2, GlotLID, CLD3, Firefox, Whisper, OpenAI simple-evals, FLORES-200/FLORES+/OLDI-Seed, Belebele, DeepL, Common Voice, LinguaMeta, Tesseract, LibreOffice, LanguageTool, Keyman, Universal Dependencies) are pinned to fixed commits or tags. Live sources (vendor docs, Wikipedia, Hugging Face API, World Bank API) are tracked via manifest hashes; vendor HTML pages are not archived in the repo.
- **Drop protection:** Collectors print added and removed languages per indicator and abort without writing if any list shrinks by >5% or drops a top-100 language (override with `--accept`).
- **Mapping audit:** Collectors log every code and name resolution to `data/checks/mappings.csv`. `python tools/mapping_review.py` flags risky patterns (`data/checks/mapping_review.csv`), and a quarterly workflow audits all collectors with `--all --map-only`.
- **Cloud collectors:** Collectors needing open internet access can be triggered via Actions → Run collectors (`gh workflow run collectors.yml -f names="..."`).
- **Score guard:** Before automated workflows commit, `python -m ltdi.guard` checks for LTDI swings >0.10, tier jumps ≥2 steps, speaker counts (>1M) doubling or halving, or >2% of languages changing tier. Scheduled runs halt on a trip; manual runs proceed.
- **Automated tests:** Cover scoring, opportunities, parsers, data invariants, monotonicity, crosswalks, cached vendor parsers and golden rankings (`tests/fixtures/golden.csv`; update deliberately with `UPDATE_GOLDEN=1 python -m pytest tests/test_golden.py`).
- **Inline provenance:** Every language page lists each value's source, retrieval date and notes under Sources.

## Editions and citation

`python -m ltdi.score` writes `data/editions/<edition>.csv` (rank, tier, floored and unfloored dimensions, technology scores, written standards) and `<edition>.json` (methodology version, SHA-256 hashes of `config/` and records, column schema). Both are committed, verified by CI and published under `site/data/ltdi-<edition>.csv`. Starting a new edition means bumping `[meta] edition`; previous editions stay frozen.

`tools/edition_diff.py OLD_REF` separates edition-to-edition score changes into methodology changes vs data updates (`--csv` exports per-language deltas).

To cite: Ritchie, Sandy (2026). Language Technology Development Index (LTDI), edition 2026-11 (methodology 1.0). https://langtechindex.org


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
- Vayani, Ashmal, et al. (2025). All Languages Matter: Evaluating LMMs on Culturally Diverse 100 Languages. Proceedings of the IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR 2025). https://arxiv.org/abs/2411.16508

## Maintainer, corrections and inclusion

Maintained by Sandy Ritchie, an independent researcher formerly at Google and Google DeepMind, with no funding from or affiliation with any tracked organisation.

- **Corrections and new sources:** Email `corrections@langtechindex.org` or open a GitHub issue using the templates in `.github/ISSUE_TEMPLATE/`.
- **Other enquiries:** `support@langtechindex.org`.
- **Inclusion criteria:** Products and open tools used across many languages whose makers publish an official, verifiable language list (or per-language benchmark results). See the About page for tracked and known missing services. Manual spot-checks are logged in `data/checks/vendor_spotcheck.csv`.

## Licence

Code is licensed under the [MIT licence](LICENSE). Published data (`data/`, site data files and scores) is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), as required by QQ's licence. Upstream sources retain their own terms; see [NOTICE](NOTICE).
