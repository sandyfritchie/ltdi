"""Counts how many tokens open tokenizers need for the same text in each language as in English.

Text: FLORES+ dev (997 sentences, the same in every language) where a language has it; otherwise the
Universal Declaration of Human Rights from the UDHR in XML project (github.com/eric-muller/udhr, formerly
hosted by Unicode), compared article by article with the
English text, so a translation missing articles is compared on the ones it has. Text is normalised to NFC
and counted without special tokens.

Runs on GitHub Actions (.github/workflows/token-counts.yml), where Hugging Face and unicode.org can be
reached. Prints one line per text and tokenizer, read back from the job log:
TOK <tab> source <tab> label <tab> tokenizer <tab> tokens <tab> English tokens <tab> units
"""

from __future__ import annotations

import json
import os
import sys
import unicodedata
import xml.etree.ElementTree as ET

FLORES = "openlanguagedata/flores_plus"
FLORES_COMMIT = "286d1e920e5ad8cf3a5bbbb5baac111d13d082de"  # as ltdi/collectors/flores_plus.py
UDHR_DIR = "udhr/data/udhr"  # a clone of https://github.com/eric-muller/udhr, made by the workflow
# open tokenizers only: no terms to accept (tiktoken's o200k is GPT-4o's, GPT-5's and gpt-oss's)
HF_TOKENIZERS = {
    "qwen3": "Qwen/Qwen3-8B",
    "deepseek-v3": "deepseek-ai/DeepSeek-V3",
    "mistral-tekken": "mistralai/Mistral-Nemo-Instruct-2407",
    "phi-4": "microsoft/phi-4",
    "olmo-2": "allenai/OLMo-2-1124-7B",
}
MIN_ARTICLES = 10  # a UDHR translation with fewer articles than this is left out


def nfc(s: str) -> str:
    return unicodedata.normalize("NFC", s).strip()


def tokenizers() -> dict:
    out = {}
    import tiktoken
    enc = tiktoken.get_encoding("o200k_base")
    out["o200k"] = lambda s: len(enc.encode(s, disallowed_special=()))
    from tokenizers import Tokenizer
    for name, repo in HF_TOKENIZERS.items():
        try:
            tok = Tokenizer.from_pretrained(repo, token=os.environ.get("HF_TOKEN") or None)
        except Exception as e:  # gated or missing: left out, and said so
            print(f"SKIP\t{name}\t{repo}\t{type(e).__name__}: {str(e)[:120]}", flush=True)
            continue
        out[name] = (lambda t: lambda s: len(t.encode(s, add_special_tokens=False).ids))(tok)
    print("TOKENIZERS\t" + " ".join(out), flush=True)
    return out


def flores() -> dict[str, list[str]]:
    from huggingface_hub import HfApi, hf_hub_download
    token = os.environ.get("HF_TOKEN") or None
    files = [f for f in HfApi().list_repo_files(FLORES, repo_type="dataset", revision=FLORES_COMMIT, token=token)
             if f.startswith("dev/") and f.endswith(".jsonl")]
    out = {}
    for f in files:
        p = hf_hub_download(FLORES, f, repo_type="dataset", revision=FLORES_COMMIT, token=token)
        rows = [json.loads(line) for line in open(p, encoding="utf-8") if line.strip()]
        rows.sort(key=lambda r: r.get("id", 0))
        out[f.rsplit("/", 1)[-1].removesuffix(".jsonl")] = [nfc(r["text"]) for r in rows]
    return out


def udhr() -> dict[str, dict[int, str]]:
    """{label: {article: text}}, label = '<iso639-3>|<bcp47>|<script>|<key>|<stage>'"""
    import glob
    stage = {}
    for e in ET.parse(os.path.join(UDHR_DIR, "index.xml")).getroot().iter():
        if e.tag.split("}")[-1] == "udhr" and e.get("f"):
            stage[e.get("f")] = e.get("stage", "")
    out = {}
    for path in sorted(glob.glob(os.path.join(UDHR_DIR, "udhr_*.xml"))):
        try:
            root = ET.parse(path).getroot()
        except ET.ParseError:
            continue
        a = {k.split("}")[-1]: v for k, v in root.attrib.items()}
        arts = {}
        for art in root.iter():
            if art.tag.split("}")[-1] != "article":
                continue
            try:
                n = int(art.get("number"))
            except (TypeError, ValueError):
                continue
            text = nfc(" ".join(t.strip() for t in art.itertext() if t.strip()))
            if text:
                arts[n] = text
        key = a.get("key", os.path.basename(path)[5:-4])
        out["|".join([a.get("iso639-3", ""), a.get("lang", ""), a.get("iso15924", ""), key, stage.get(key, "")])] = arts
    return out


def main() -> None:
    toks = tokenizers()
    fl = flores()
    eng = fl.pop("eng_Latn")
    print(f"FLORES\t{len(fl)} texts", flush=True)
    for label, sents in sorted(fl.items()):
        if len(sents) != len(eng):
            print(f"MISMATCH\tflores\t{label}\t{len(sents)}", flush=True)
            continue
        t, e = "\n".join(sents), "\n".join(eng)
        for name, count in toks.items():
            print(f"TOK\tflores\t{label}\t{name}\t{count(t)}\t{count(e)}\t{len(sents)}", flush=True)
    ud = udhr()
    eng_key = next(k for k in ud if k.split("|")[3] == "eng")
    english = ud.pop(eng_key)
    print(f"UDHR\t{len(ud)} texts", flush=True)
    for label, arts in sorted(ud.items()):
        shared = sorted(set(arts) & set(english))
        if len(shared) < MIN_ARTICLES:
            continue
        t = "\n".join(arts[n] for n in shared)
        e = "\n".join(english[n] for n in shared)
        for name, count in toks.items():
            print(f"TOK\tudhr\t{label}\t{name}\t{count(t)}\t{count(e)}\t{len(shared)}", flush=True)


if __name__ == "__main__":
    sys.exit(main())
