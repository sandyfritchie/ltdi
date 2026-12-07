"""Each script's type (abugida, abjad, syllabary...) from SIL's Writing Systems Technical Resources -> config/script_types.csv,
and each script's behaviours (reordering, split vowels, ligatures, contextual forms...) -> config/script_behaviours.csv

    git clone --depth 1 https://github.com/silnrsi/wstr /tmp/wstr && python tools/script_types.py /tmp/wstr

Reads the front matter of every script page (src/content/docs/scrlang/scripts/*.mdx), with the types in OVERRIDE
changed. Latin and Cyrillic are left
out: language pages don't name a type for those, the alphabets of thousands of languages. Content CC BY-SA 4.0,
SIL Global; writingsystems.info.
"""
from __future__ import annotations

import csv
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKIP = {"latn", "cyrl"}
# Where SIL's type differs from how the script works: Ethiopic, Canadian Syllabics and Pollard Miao letters
# are consonants with a vowel mark that changes (SIL: syllabaries); Meroitic writes a consonant with an
# inherent a (SIL: alphabet); Ugaritic writes consonants only (SIL: alphabet). Thaana stays an alphabet.
OVERRIDE = {"ethi": "abugida", "cans": "abugida", "plrd": "abugida", "mero": "abugida", "merc": "abugida", "ugar": "abjad"}


def main(repo: str) -> None:
    pages = sorted(Path(repo, "src/content/docs/scrlang/scripts").glob("*.mdx"))
    commit = subprocess.run(["git", "-C", repo, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    rows = []
    for p in pages:
        head = re.match(r"---\n(.*?)\n---", p.read_text(encoding="utf-8"), re.S)
        props = dict(re.findall(r"(scrprop\w+):\s*(.*)", head.group(1))) if head else {}
        code, kind = props.get("scrpropcode", "").strip().lower(), props.get("scrproptype", "").strip().lower()
        if code and code not in SKIP and not code.startswith("x-") and kind not in ("", "unspecified", "unknown"):
            rows.append({"script": code, "type": OVERRIDE.get(code, kind), "name": props.get("scrpropname", "").strip()})
    out = ROOT / "config" / "script_types.csv"
    with out.open("w", newline="", encoding="utf-8") as f:
        f.write(f"# From SIL's Writing Systems Technical Resources (writingsystems.info, CC BY-SA 4.0), "
                f"silnrsi/wstr at {commit[:12]}; written by tools/script_types.py\n")
        w = csv.DictWriter(f, ["script", "type", "name"], lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {out.relative_to(ROOT)}: {len(rows)} scripts")
    # and every script's behaviours, for the download (config/script_behaviours.csv)
    beh = []
    for p in pages:
        head = re.match(r"---\n(.*?)\n---", p.read_text(encoding="utf-8"), re.S)
        props = dict(re.findall(r"(scrprop\w+):\s*(.*)", head.group(1))) if head else {}
        code = props.get("scrpropcode", "").strip().lower()
        if not code or code.startswith("x-"):
            continue
        clean = lambda v: "" if v.strip().lower() in ("", "unknown", "unspecified", "none") else v.strip()
        beh.append({"script": code, "behaviour": ";".join(x.strip() for x in clean(props.get("scrpropbehavior", "")).split(",") if x.strip()),
                    "word_spaces": clean(props.get("scrpropwspace", "")) or ("none" if props.get("scrpropwspace", "").strip() == "none" else ""),
                    "direction": clean(props.get("scrpropdirection", "")), "status": clean(props.get("scrpropstatus", "")).lower()})
    out = ROOT / "config" / "script_behaviours.csv"
    with out.open("w", newline="", encoding="utf-8") as f:
        f.write(f"# From SIL's Writing Systems Technical Resources (writingsystems.info, CC BY-SA 4.0), "
                f"silnrsi/wstr at {commit[:12]}; written by tools/script_types.py\n")
        w = csv.DictWriter(f, ["script", "behaviour", "word_spaces", "direction", "status"], lineterminator="\n")
        w.writeheader()
        w.writerows(beh)
    print(f"wrote {out.relative_to(ROOT)}: {len(beh)} scripts")


if __name__ == "__main__":
    main(sys.argv[1])
