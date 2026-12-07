"""Hold a data refresh that moves scores or speaker counts more than real change would.

A scheduled collector that breaks quietly (a provider redesigns its language list page, a download is cut
short) shows up as languages jumping in score or tier, or speaker counts halving or doubling. After a
refresh is scored, this compares the edition table with the one last committed
(data/editions/<edition>.csv at HEAD, or the newest one there) and lists what moved past these limits:

  a language's index score by more than SCORE_JUMP
  its tier by TIER_STEPS steps or more
  its speakers to more than double or less than half, for languages of over SPEAKER_FLOOR speakers
  more than TIER_SHARE of languages changing tier at all

Run:  python -m ltdi.guard          (exits 1 if anything moved past a limit, unless LTDI_ACCEPT=1)
The rebuild step of every data workflow runs it before committing. A scheduled run that trips it stops
there, so the refresh isn't published and GitHub emails the failure; the report is in the run's summary.
Running the workflow by hand (Run workflow) accepts the change: manual runs report but don't stop.
"""

from __future__ import annotations

import csv
import io
import json
import os
import re
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

from . import DATA, ROOT

SCORE_JUMP = 0.10
TIER_STEPS = 2
SPEAKER_RATIO = 2.0
SPEAKER_FLOOR = 1_000_000
TIER_SHARE = 0.02
SHOW = 25  # rows of each kind in the report


def _edition() -> str:
    return json.loads((DATA / "scores.json").read_text(encoding="utf-8"))["edition"]


@lru_cache(maxsize=1)
def _tiers() -> list[str]:
    cfg = json.loads((DATA / "scores.json").read_text(encoding="utf-8"))["config"]["tiers"]
    return [t[1] for t in cfg["cutoffs"]] + [t[1] for t in cfg["stages"]]


def _rows(text: str) -> dict[str, dict]:
    return {r["code"]: r for r in csv.DictReader(io.StringIO(text))}


def committed(path: Path) -> str | None:
    rel = path.relative_to(ROOT).as_posix()
    p = subprocess.run(["git", "show", f"HEAD:{rel}"], cwd=ROOT, capture_output=True, text=True)
    return p.stdout if p.returncode == 0 else None


def compare(old: dict[str, dict], new: dict[str, dict], tiers: list[str]) -> tuple[list[str], list[str]]:
    """(problems, report lines)"""
    order = {t: i for i, t in enumerate(tiers)}
    jumps, steps, speakers, moved = [], [], [], 0
    for code in sorted(set(old) & set(new), key=lambda c: -float(new[c]["speakers"] or 0)):
        o, n = old[code], new[code]
        name = n["name"]
        if o["tier"] != n["tier"]:
            moved += 1
            if abs(order.get(o["tier"], 0) - order.get(n["tier"], 0)) >= TIER_STEPS:
                steps.append(f"{name}: {o['tier']} -> {n['tier']}")
        d = float(n["ltdi"] or 0) - float(o["ltdi"] or 0)
        if abs(d) > SCORE_JUMP:
            jumps.append(f"{name}: {float(o['ltdi'] or 0):.2f} -> {float(n['ltdi'] or 0):.2f}")
        so, sn = float(o["speakers"] or 0), float(n["speakers"] or 0)
        if max(so, sn) > SPEAKER_FLOOR and (min(so, sn) == 0 or max(so, sn) / min(so, sn) > SPEAKER_RATIO):
            speakers.append(f"{name}: {so:,.0f} -> {sn:,.0f}")
    gone, added = sorted(set(old) - set(new)), sorted(set(new) - set(old))
    problems, lines = [], [f"{len(new):,} languages; {moved:,} changed tier"
                           + (f"; {len(added)} added" if added else "") + (f"; {len(gone)} no longer listed" if gone else "")]
    for label, items, limit in (("Index score moved more than %.2f" % SCORE_JUMP, jumps, None),
                                (f"Tier moved {TIER_STEPS} or more steps", steps, None),
                                (f"Speakers more than {SPEAKER_RATIO:g}x up or down (over {SPEAKER_FLOOR:,})", speakers, None)):
        if items:
            problems.append(f"{len(items)} {label[0].lower() + label[1:]}")
            lines += [f"{label}: {len(items)}"] + [f"  {i}" for i in items[:SHOW]] + ([f"  ... {len(items) - SHOW} more"] if len(items) > SHOW else [])
    if old and moved / len(old) > TIER_SHARE:
        problems.append(f"{moved:,} languages ({moved / len(old):.1%}) changed tier, more than {TIER_SHARE:.0%}")
    if gone:
        problems.append(f"{len(gone)} languages no longer listed")
        lines.append("No longer listed: " + ", ".join(gone[:SHOW]))
    return problems, lines


def last_committed() -> str | None:
    """The newest edition table at HEAD (a new month's edition is compared with the last month's)."""
    p = subprocess.run(["git", "ls-tree", "--name-only", "HEAD", "data/editions/"], cwd=ROOT, capture_output=True, text=True)
    names = sorted(n for n in p.stdout.split() if re.fullmatch(r"data/editions/\d{4}-\d{2}\.csv", n))
    return committed(ROOT / names[-1]) if names else None


def main() -> int:
    path = DATA / "editions" / f"{_edition()}.csv"
    before = committed(path) or last_committed()
    if before is None:
        print("guard: no committed edition table to compare with")
        return 0
    problems, lines = compare(_rows(before), _rows(path.read_text(encoding="utf-8")), _tiers())
    report = "\n".join(lines)
    print(report)
    accepted = os.environ.get("LTDI_ACCEPT") == "1"
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        verdict = ("Held for review: " if not accepted else "Accepted (a run started by hand): ") + "; ".join(problems) if problems else "Nothing moved past the guard's limits"
        with open(summary, "a", encoding="utf-8") as f:
            f.write(f"### Change guard\n\n{verdict}\n\n```\n{report}\n```\n")
    if problems and not accepted:
        print("guard: held for review: " + "; ".join(problems) + ".\nIf the change is real, run the workflow by hand"
              " (Run workflow), or locally with LTDI_ACCEPT=1.", file=sys.stderr)
        return 1
    if problems:
        print("guard: accepted: " + "; ".join(problems))
    return 0


if __name__ == "__main__":
    sys.exit(main())
