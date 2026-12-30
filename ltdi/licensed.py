"""Speech datasets available only under a data licence or for a fee: listed, never counted.

Four sources: data/licensed_speech.csv (the Mozilla Data Collective's, written by collectors/mdc.py),
data/language_trust.csv (the World Bank's Language Data Trust, by collectors/language_trust.py),
config/licensed_speech.csv (corpora from other distributors, curated by hand) and config/ldc_speech.csv (the
Linguistic Data Consortium's, read by tools/ldc_speech.py)."""

from __future__ import annotations


from . import CONFIG, DATA, read_csv

FIELDS = ("name", "steward", "task", "hours", "licence", "paid", "url", "distributor")


def rows() -> list[dict[str, str]]:
    out = []
    for path, default in ((DATA / "licensed_speech.csv", "the Mozilla Data Collective"), (DATA / "language_trust.csv", ""), (CONFIG / "licensed_speech.csv", ""),
                          (CONFIG / "ldc_speech.csv", "the Linguistic Data Consortium")):
        if not path.exists():
            continue
        for r in read_csv(path, comments=True):
            r = dict(r)
            r["distributor"] = r.get("distributor") or default
            r["id"] = r.get("id") or "mdc_" + r["url"].rstrip("/").split("/")[-1]
            out.append(r)
    return out
