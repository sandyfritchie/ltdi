"""Every CSV in config/ and data/ has as many columns in each row as its header: an unquoted comma ("1,100+
languages") moves every column after it, so a licence reads as a link."""
import csv

from ltdi import CONFIG, DATA


def test_rows_match_headers():
    bad = []
    for path in [*CONFIG.glob("*.csv"), *DATA.glob("*.csv"), *(DATA / "manual").glob("*.csv"), *(DATA / "records").glob("*.csv")]:
        with path.open(encoding="utf-8") as f:
            for i, r in enumerate(csv.DictReader(x for x in f if not x.startswith("#"))):
                if None in r or None in r.values():
                    bad.append(f"{path.name} row {i + 1}")
                    break
    assert not bad, bad


def test_resources_have_links_and_use():
    from ltdi.opportunities import resources
    for i, r in resources().items():
        assert r["link"].startswith("http"), (i, r["link"])
        assert r["commercial"] in ("yes", "no", "varies", "unclear", ""), (i, r["commercial"])
