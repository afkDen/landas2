"""Scratch folders for the tiles tests under data/build/ (gitignored): the system temp folder is not writable in
every sandbox this runs in, and the app's own build folder always is."""
import shutil
import tempfile
from pathlib import Path

import pytest

SCRATCH = Path(__file__).resolve().parents[2] / "data" / "build" / "pytest-maptiles"


@pytest.fixture
def work():
    SCRATCH.mkdir(parents=True, exist_ok=True)
    d = Path(tempfile.mkdtemp(dir=SCRATCH))
    yield d
    shutil.rmtree(d, ignore_errors=True)
