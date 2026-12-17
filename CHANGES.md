# What changed

One entry per edition: methodology changes (a new `methodology_version`) and the data updates that moved scores most. `python tools/edition_diff.py <previous edition's commit>` separates the two by scoring the previous edition's records under the new method.

## 2026-11 (methodology 1.0)

Initial release. See `README.md` for full details; in summary:

- **Two dimensions.** LTDI = √(data × technology): open data (web text, parallel text, treebanks, Wikipedia, transcribed speech, dictionaries, Hugging Face datasets and benchmarks) and technology support (keyboards, speech-to-text, text-to-speech, translation, LLMs, voice assistants and more).
- **Major services.** Worldwide commercial services with published language lists count as major services; regional providers count together as one extra service for the languages they offer. App-setting lists (ChatGPT, Claude, Grok) count where they name a language and are omitted where they do not.
- **Published quality.** Independent evaluations from the last two years scale a service's credit from half (poor) to full (good); unmeasured services count in full, so a measurement can lower a score but never raise it. Self-reported figures appear for reference without affecting scores.
- **Speech locales.** Country-coded speech locales count for the local variety (`ar-EG` for Egyptian Arabic). Country text-to-speech voices count for both the variety and the standard language.
- **Spoken varieties.** Scored on their own resources alone, with technology opportunities referencing their written standard where appropriate.
- **Tiers.** Very high, High and Medium by score; below Medium, stages by what is recorded: Commercial (a commercial service in a main technology other than keyboards, or two in any), Keyboard only, Open only, Data only, and None recorded.
