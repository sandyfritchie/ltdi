"""AssemblyAI's page: every language in either model's list counts, not only those with an error rate."""
import pytest

from ltdi.collectors import speech_vendors as sv

PAGE = """## AssemblyAI-STT-3.7

AssemblyAI-STT-3.7 supports the following 3 languages.

* **`language_code`**: falls back to Universal-2.

* Global English (`en`)
* Australian English (`en_au`)
* Cantonese (`yue`)
* Zulu (`zu`)

## Regional dialects and variants

> [accordion] French dialects
>
> Metropolitan French, Canadian French

## Universal-2

Universal-2 supports 4 languages. Pass the `language_code`.

* Global English (`en`)
* Swiss German (`de_ch`)
* Tatar (`tt`)
* Yoruba (`yo`)

### Accuracy metrics

> [accordion] High accuracy (≤ 10% WER)
>
> English

> [accordion] Fair accuracy (>50% WER)
>
> Swiss German,
> Yoruba

## Unsupported feature behavior
"""


def test_both_lists_are_read(monkeypatch):
    monkeypatch.setattr(sv, "md", lambda url: PAGE)
    monkeypatch.setattr(sv, "WER", {})
    got, n = sv.assemblyai()
    assert got == {"en", "yue", "zu", "gsw", "tt", "yo"} and n == 6
    assert {c: v[0] for c, v in sv.WER["asr_assemblyai_wer"].items()} == {"en": 5, "gsw": 60, "yo": 60}


def test_a_shortened_list_stops_the_run(monkeypatch):
    monkeypatch.setattr(sv, "md", lambda url: PAGE.replace("* Tatar (`tt`)\n", ""))
    with pytest.raises(RuntimeError, match="lists 3"):
        sv.assemblyai()
