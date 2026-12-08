"""GigaSpeechBench 2026 independent speech-to-text quality evaluations (SpeechColab, 2026).

Reads the pinned leaderboard tables in SpeechColab/GigaSpeechBench (commit 5f59505, 690 hours across
54 real-world test subsets, WER for alphabetic languages and CER for Japanese, Korean and Chinese
varieties) for the ASR services tracked in config/services.csv:

  asr_google_gsb_err       CHIRP-3 (Google Cloud Speech-to-Text)
  asr_azure_gsb_err        AZURE (Azure AI Speech)
  asr_deepgram_gsb_err     DEEPGRAM-NOVA-3 (Deepgram Nova)
  asr_alibaba_gsb_err      FUNASR-REALTIME (Alibaba Cloud)
  asr_whisper_gsb_err      WHISPER-LARGE-V3 (OpenAI Whisper)
  asr_omnilingual_gsb_err  META-OMNIASR-3B (Meta Omnilingual ASR)

Recorded only for languages the corresponding service covers in data/records/*.csv.

Run:  python -m ltdi.collectors gigaspeechbench
"""

from __future__ import annotations

import re

from .. import DATA
from ..http import fetch_text
from ..records import Record, read_records

REPO = "https://github.com/SpeechColab/GigaSpeechBench"
COMMIT = "5f59505"
RAW = f"https://raw.githubusercontent.com/SpeechColab/GigaSpeechBench/{COMMIT}/README.md"
PAGE = f"{REPO}/blob/{COMMIT}/README.md"
YEAR = "2026"

# (GigaSpeechBench model row label, service id, quality indicator id, display model name)
MODELS = [
    ("CHIRP-3", "asr_google", "asr_google_gsb_err", "Chirp 3"),
    ("AZURE", "asr_azure", "asr_azure_gsb_err", "Azure AI Speech"),
    ("DEEPGRAM-NOVA-3", "asr_deepgram", "asr_deepgram_gsb_err", "Nova-3"),
    ("FUNASR-REALTIME", "asr_alibaba", "asr_alibaba_gsb_err", "FunASR Realtime"),
    ("WHISPER-LARGE-V3", "asr_open_whisper", "asr_whisper_gsb_err", "Whisper large-v3"),
    ("META-OMNIASR-3B", "asr_open_omnilingual", "asr_omnilingual_gsb_err", "Omnilingual ASR 3B"),
]

# Column headers -> LTDI code in the four per-language tables
COL_TO_CODE = {
    "JPN": "ja", "KOR": "ko",
    "IDN": "id", "MYS": "ms", "PHL": "fil", "THA": "th", "VNM": "vi",
    "ARE": "afb", "DZA": "arq", "EGY": "arz", "IRQ": "acm", "MAR": "ary", "SAU": "ars", "SYR": "apc",
    "GAN": "gan", "JIN": "cjy", "MIN": "nan", "WU": "wuu", "XIANG": "hsn", "YUE": "yue",
}

# Table headings to read: (heading substring, unit, mode)
# mode == "cols": read per-language columns via COL_TO_CODE
# mode == "avg:<code>": read the AVG(%) column as the score for <code>
TABLES = [
    ("Low-Resource — East Asian (CER %)", "% CER", "cols"),
    ("Low-Resource — Southeast Asian (WER %)", "% WER", "cols"),
    ("Low-Resource — Arabic (WER %)", "% WER", "cols"),
    ("CH-EN Dialects — Chinese Dialects (CER %)", "% CER", "cols"),
    ("Vertical Domain — English WER (%)", "% WER", "avg:en"),
    ("Vertical Domain — Chinese CER (%)", "% CER", "avg:cmn"),
]


def _parse_tables(md: str) -> dict[str, dict[str, tuple[float, str, str]]]:
    """Return {model_key: {ltdi_code: (value, unit, section_title)}}."""
    out: dict[str, dict[str, tuple[float, str, str]]] = {}
    sections = re.split(r"(?m)^### ", md)
    for sec in sections[1:]:
        title = sec.splitlines()[0].strip()
        spec = next(((u, m) for h, u, m in TABLES if h in title), None)
        if not spec:
            continue
        unit, mode = spec
        lines = [l.strip() for l in sec.splitlines() if l.strip().startswith("|")]
        if len(lines) < 3:
            continue
        headers = [c.strip() for c in lines[0].strip("|").split("|")]
        for row in lines[2:]:
            cells = [c.strip() for c in row.strip("|").split("|")]
            if len(cells) != len(headers):
                continue
            model = re.sub(r"^[^\w]+", "", cells[0]).strip()
            if mode.startswith("avg:"):
                code = mode.split(":", 1)[1]
                val_s = cells[1]
                if val_s and val_s != "-":
                    out.setdefault(model, {})[code] = (float(val_s), unit, title)
            else:
                for col, val_s in zip(headers[1:], cells[1:]):
                    code = COL_TO_CODE.get(col)
                    if code and val_s and val_s != "-":
                        out.setdefault(model, {})[code] = (float(val_s), unit, title)
    return out


def _service_coverage(service_ids: set[str]) -> dict[str, set[str]]:
    cov: dict[str, set[str]] = {s: set() for s in service_ids}
    for path in sorted((DATA / "records").glob("*.csv")):
        if path.name == "gigaspeechbench.csv":
            continue
        for r in read_records(path):
            if r.indicator in cov and r.value:
                cov[r.indicator].add(r.language)
    return cov


def collect() -> list[Record]:
    md = fetch_text(RAW)
    parsed = _parse_tables(md)
    cov = _service_coverage({svc for _, svc, _, _ in MODELS})
    out: list[Record] = []
    for model_key, svc_id, ind_id, display in MODELS:
        scores = parsed.get(model_key, {})
        offered = cov.get(svc_id, set())
        for code, (val, unit, section) in sorted(scores.items()):
            if offered and code not in offered:
                continue
            metric = "Character error rate" if unit == "% CER" else "Word error rate"
            out.append(Record(
                code, ind_id, round(val, 1), unit,
                f"GigaSpeechBench: {display} ({YEAR})", PAGE,
                note=f"{metric} on GigaSpeechBench ({section.split(' (')[0]}), evaluated by SpeechColab",
            ))
    return out
