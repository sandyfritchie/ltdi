"""The API's language files match the schema it publishes (its v1 promise), for a sample of languages."""

import json
import tempfile
from pathlib import Path

import pytest

from ltdi import DATA

jsonschema = pytest.importorskip("jsonschema")
SAMPLE = {"en", "yo", "ar", "zu", "sat", "pnb", "arz", "haw", "kea"}


@pytest.fixture(scope="module")
def api_dir():
    if not (DATA / "scores.json").exists():
        pytest.skip("run python -m ltdi.score first")
    from ltdi.api import write_api
    from ltdi.build_site import add_census
    from ltdi.engineering import all_flags
    from ltdi.families import paths
    from ltdi.glottolog import names
    scores = json.loads((DATA / "scores.json").read_text(encoding="utf-8"))
    scores["languages"] = [l for l in scores["languages"] if l["code"] in SAMPLE]
    add_census(scores)
    with tempfile.TemporaryDirectory() as d:
        write_api(Path(d), scores, all_flags(scores["languages"]), paths(scores["languages"]), names())
        yield Path(d) / "api" / "v1"


def test_language_files_match_the_schema(api_dir):
    schema = json.loads((api_dir / "schema.json").read_text(encoding="utf-8"))
    files = sorted((api_dir / "languages").glob("*.json"))
    assert {f.stem for f in files} == SAMPLE
    for f in files:
        jsonschema.validate(json.loads(f.read_text(encoding="utf-8")), schema)


def test_opportunities_carry_what_a_builder_needs(api_dir):
    doc = json.loads((api_dir / "languages" / "yo.json").read_text(encoding="utf-8"))
    o = doc["opportunities"][0]
    assert o["size"] in {"S", "M", "L", "XL"} and o["steps"] and o["page"].endswith(o["id"])
    assert all(k["link"] for o in doc["opportunities"] for k in o["starter_kit"])


def test_locales_are_places_people_live(api_dir):
    doc = json.loads((api_dir / "languages" / "ar.json").read_text(encoding="utf-8"))
    assert not any(l.endswith(("-XA", "-XB", "-ZZ")) for l in doc["locales"])
    assert not {c["code"] for c in doc["countries"]} & {"xa", "aq", "gs", "hm", "um", "tf", "bv"}


def test_bulk_file_and_lookup(api_dir):
    import gzip
    lines = gzip.decompress((api_dir / "languages.ndjson.gz").read_bytes()).decode("utf-8").splitlines()
    assert {json.loads(x)["code"] for x in lines} == SAMPLE
    look = json.loads((api_dir / "lookup.json").read_text(encoding="utf-8"))
    assert look["iso_639_3"]["yor"] == "yo" and look["name"]["yoruba"] == "yo"
