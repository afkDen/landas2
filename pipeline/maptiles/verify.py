"""`planetiler verify` on pedestrian.yml + pedestrian.spec.yml and buildings.yml + buildings.spec.yml. Planetiler
exits 0 even when cases fail, so the summary line ("N passed" or "N failed, M passed, T total") decides."""
import re
import subprocess
from pathlib import Path

from . import profile, tools


def verify_one(schema: Path) -> tuple[bool, str]:
    java, jar = tools.find_java(), tools.find_planetiler()
    r = subprocess.run([java, "-jar", jar, "verify", schema.name], cwd=schema.parent,
                       capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=600)
    text = re.sub(r"\x1b\[[0-9;]*m", "", r.stdout + r.stderr)  # Planetiler colours its output on Linux runners
    failures = [line for line in text.splitlines() if line.lstrip().startswith(("FAIL", "?"))]
    summary = re.findall(r"^(?:(\d+) failed, )?(\d+) passed(?:, \d+ total)?\s*$", text, re.M)
    ok = r.returncode == 0 and bool(summary) and not summary[-1][0] and not failures
    return ok, f"{schema.name}: " + ("\n".join(failures) + "\n" if failures else "") + (
        f"{summary[-1][0] or 0} failed, {summary[-1][1]} passed" if summary else text[-2000:])


def verify() -> tuple[bool, str]:
    results = [verify_one(p) for p in (profile.PROFILE, profile.BUILDINGS)]
    return all(ok for ok, _ in results), "\n".join(text for _, text in results)
