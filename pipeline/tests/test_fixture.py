"""The committed cross-language fixture (tests/fixtures/graph/) must match what the pipeline builds today."""
from graph import fixture


def test_committed_ts_fixture_is_current():
    gz, text = fixture.generate(fixture.APP / "data" / "build" / "pytest" / "fixture")
    assert (fixture.TARGET / "manila-3424-1880.bin").read_bytes() == gz, "run: python -m graph.fixture"
    assert (fixture.TARGET / "manila-3424-1880.json").read_text(encoding="utf-8") == text
