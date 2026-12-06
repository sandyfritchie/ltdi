"""Each script's type (abugida, abjad, syllabary...) from SIL's Writing Systems Technical Resources -> config/script_types.csv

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
OVERRIDE = {"ethi": "abugida"}  # SIL calls Ethiopic a syllabary; its letters are consonants with a vowel that marks change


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
        w = csv.DictWriter(f, ["script", "type", "name"])
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {out.relative_to(ROOT)}: {len(rows)} scripts")


if __name__ == "__main__":
    main(sys.argv[1])
