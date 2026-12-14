"""Find the external tools: Java 25 (Planetiler 0.11 needs it), planetiler.jar and the pmtiles CLI.

Search order for each: an environment variable (JAVA, PLANETILER_JAR, PMTILES), then pipeline/tools/ (gitignored,
downloaded by hand or by the data-build workflow), then PATH. Nothing is installed globally.
"""
import os
import re
import shutil
import subprocess
from pathlib import Path

PIPELINE = Path(__file__).resolve().parents[1]
TOOLS = PIPELINE / "tools"
IS_WIN = os.name == "nt"
JAVA_MIN = 25


class ToolMissing(RuntimeError):
    pass


def java_major(java: str) -> int | None:
    try:
        r = subprocess.run([java, "-version"], capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return None
    m = re.search(r'version "(\d+)', r.stderr + r.stdout)
    return int(m.group(1)) if m else None


def find_java() -> str:
    exe = "java.exe" if IS_WIN else "java"
    candidates = []
    if os.environ.get("JAVA"):
        candidates.append(os.environ["JAVA"])
    candidates += sorted((str(p) for p in TOOLS.glob(f"jdk/*/bin/{exe}")), reverse=True)
    if os.environ.get("JAVA_HOME"):
        candidates.append(str(Path(os.environ["JAVA_HOME"]) / "bin" / exe))
    if shutil.which("java"):
        candidates.append(shutil.which("java"))
    for c in candidates:
        major = java_major(c)
        if major is not None and major >= JAVA_MIN:
            return c
    raise ToolMissing(f"Java {JAVA_MIN}+ not found (set JAVA, JAVA_HOME, or unpack a JDK into pipeline/tools/jdk/)")


def find_planetiler() -> str:
    for c in (os.environ.get("PLANETILER_JAR"), str(TOOLS / "planetiler.jar")):
        if c and Path(c).is_file():
            return c
    raise ToolMissing("planetiler.jar not found (set PLANETILER_JAR or put it in pipeline/tools/)")


def find_pmtiles() -> str:
    exe = "pmtiles.exe" if IS_WIN else "pmtiles"
    for c in (os.environ.get("PMTILES"), str(TOOLS / exe), shutil.which("pmtiles")):
        if c and Path(c).is_file():
            return c
    raise ToolMissing("pmtiles CLI not found (set PMTILES or put it in pipeline/tools/)")


def available() -> dict[str, str | None]:
    out = {}
    for name, fn in (("java", find_java), ("planetiler", find_planetiler), ("pmtiles", find_pmtiles)):
        try:
            out[name] = fn()
        except ToolMissing:
            out[name] = None
    return out
