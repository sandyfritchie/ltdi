"""Open-weight LLMs made for a region's languages, from the language lists on their model cards.

Each list is the model card's own, transcribed on the retrieval date (the cards' codes where they give
codes); check them against the cards each edition. Scored as open models, like Tiny Aya (llm_lists.py):
they count for a language that no tracked provider lists, at the base level.

  AfriqueLLM   McGill NLP: AfriqueQwen3.5-9B-50Langs, continued pre-training on 50 African languages
               (its card's table). English, French, Portuguese and Arabic were mixed in to keep what the
               base model knew, and aren't counted.
  Sunflower    Sunbird AI: Sunflower-Qwen3.8-27B, Uganda's languages and other African ones. The card
               (gated: it shows on huggingface.co once signed in) groups its 68 African languages by
               translation quality, and asks for a speaker to check output in the lowest group; all count, but
               "Berber" (ber), which names a family rather than one language.
  InkubaLM     Lelapa AI: InkubaLM-0.4B, a small model for five African languages.
  SEA-LION     AI Singapore: SEA-LION v5 (Qwen-SEA-LION-v5-27B), nine languages of Southeast Asia.
               v4 also listed Khmer and Lao; v5 doesn't.
  Sailor2      Sea AI Lab: Sailor2, 15 languages of Southeast Asia.
  Sarvam       Sarvam AI: Sarvam-105B, India's 22 scheduled languages and English. Its card tags Bodo
               as "bo" (Tibetan's code); it's counted as Bodo.

Run:  python -m ltdi.collectors open_llms
"""

from __future__ import annotations

from ..crosswalk import to_ltdi
from ..records import Record
from ._common import ltdi_codes

RETRIEVED = "2026-12-09"

MODELS = (
    ("llm_open_afriquellm", "AfriqueLLM model card (McGill NLP)",
     "https://huggingface.co/McGill-NLP/AfriqueQwen3.5-9B-50Langs",
     "afr swh ary som amh arz hau kin zul ibo plt xho sna yor nya sot tir aeb gaz tsn run lug tso lin ewe wol sag "
     "aka twi kbp bam nso fon ssw tzm kab kea nqo mos kmb knc dyu taq dik luo fuv bem kik kam kon lua"),
    ("llm_open_sunflower", "Sunflower model card (Sunbird AI)",
     "https://huggingface.co/Sunbird/Sunflower-Qwen3.8-27B",
     "eng afr zul nya fra swa xho som pcm lin sot mlg ibo amh hau yor kin tsn lug sna nbl run nyo ewe luo xog ach "
     "orm nyn kik cgg aka ttj bem ruc bam laj rub gwr teo kdi lgg wol myx kab nuj adh bfa tlj lsm koo alz kdj dag "
     "keo ber mhi ful rwm luc luy led din dga kpz pko ikx kln kau kpo"),
    ("llm_open_inkuba", "InkubaLM model card (Lelapa AI)",
     "https://huggingface.co/lelapa/InkubaLM-0.4B",
     "en sw zu xh ha yo"),
    ("llm_open_sealion", "SEA-LION v5 model card (AI Singapore)",
     "https://huggingface.co/aisingapore/Qwen-SEA-LION-v5-27B",
     "my zh en id fil ms ta th vi"),
    ("llm_open_sailor", "Sailor2 model card (Sea AI Lab)",
     "https://huggingface.co/sail/Sailor2-20B-Chat",
     "en zh my ceb ilo id jv km lo ms su tl th vi war"),
    ("llm_open_sarvam", "Sarvam-105B model card (Sarvam AI)",
     "https://huggingface.co/sarvamai/sarvam-105b",
     "en hi bn ta te mr gu kn ml pa or as ur sa ne sd kok mai doi mni sat ks brx"),
)


SKIP = {"ber"}  # a family, not one language


def codes(listed: str) -> set[str]:
    out = set()
    for c in listed.split():
        if c in SKIP:
            continue
        code = to_ltdi(c)
        if not code:
            raise ValueError(f"open_llms: {c} doesn't resolve to a language")
        out.add(code)
    return out


def collect() -> list[Record]:
    out = []
    for ind, source, url, listed in MODELS:
        have = codes(listed)
        out += [Record(c, ind, int(c in have), "bool", source, url, RETRIEVED, "manual") for c in ltdi_codes()]
    return out
