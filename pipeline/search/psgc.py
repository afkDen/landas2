"""The PSA Philippine Standard Geographic Code (PSGC) publication datafile: every region, province, city,
municipality, Manila district (SubMun) and barangay, with official names, old names and parents.

Input: the PSA "PSGC Publication Datafile" (.xlsx, sheet "PSGC") or a .csv with the same columns (test fixtures).
Columns used: 10-digit PSGC, Name, Correspondence Code (9-digit, older), Geographic Level, Old names, City Class,
2024 Population. The PSGC has no coordinates: locate.py places each area using OSM boundaries and place nodes.
Licence: PSA "Use constraints: Acknowledgement of the Philippine Statistics Authority (PSA) as the source".
"""
import csv
import re
from dataclasses import dataclass, field
from pathlib import Path

from graph.text import nfc

from .xlsx import read_sheet

LEVELS = {"Reg": "region", "Prov": "province", "City": "city", "Mun": "town", "SubMun": "district",
          "Bgy": "barangay"}
_PAREN = re.compile(r"\s*\(([^)]*)\)\s*")
_CITY_OF = re.compile(r"^city of (.+)$", re.I)
NCR = "1300000000"


@dataclass
class Area:
    code: str
    name: str
    level: str  # region | province | city | town | district | barangay
    corr: str = ""
    old: list[str] = field(default_factory=list)
    city_class: str = ""
    population: int = 0
    parent: str | None = None  # city/town (or district) code for barangays; province or region for cities
    region: str = ""
    province: str | None = None

    @property
    def display(self) -> str:
        """Everyday name: "City of Manila" -> "Manila", "Region I (Ilocos Region)" -> "Ilocos Region"."""
        n = self.name
        m = _CITY_OF.match(n)
        if m:
            n = m.group(1)
        if self.code == NCR:
            return "Metro Manila"
        if self.level == "region":
            inner = _PAREN.search(n)
            if inner and not inner.group(1).isupper():
                return inner.group(1)
        return n

    def variants(self) -> list[str]:
        """Other names people use: official name, "X City", parenthesised parts, old names."""
        out = [self.name] + (["NCR", "National Capital Region"] if self.code == NCR else [])
        m = _CITY_OF.match(self.name)
        if m:
            out += [m.group(1) + " City"]
        if "(" in self.name:
            out += [_PAREN.sub(" ", self.name).strip(), *[p.strip() for p in _PAREN.findall(self.name)]]
        for o in self.old:
            out += [o, *[p.strip() for p in _PAREN.findall(o)]]
        return [v for v in (nfc(x) for x in out) if v and v != self.display]


def _rows(path: Path) -> list[list[str]]:
    if path.suffix.lower() == ".csv":
        with open(path, encoding="utf-8", newline="") as f:
            return list(csv.reader(f))
    return read_sheet(path, "PSGC")


def load(path) -> list[Area]:
    rows = _rows(Path(path))
    head = [h.strip().lower() for h in rows[0]]

    def col(prefix):
        return next(i for i, h in enumerate(head) if h.startswith(prefix))

    ci, ni, ri, li, oi, cc = col("10-digit"), col("name"), col("correspondence"), col("geographic level"), \
        col("old names"), col("city class")
    pi = next((i for i, h in enumerate(head) if "population" in h), None)
    areas: list[Area] = []
    by_code: dict[str, Area] = {}
    for r in rows[1:]:
        r = r + [""] * (len(head) - len(r))
        code, level = r[ci].strip(), LEVELS.get(r[li].strip())
        name = nfc(r[ni])
        if not code or not level or not name:
            continue  # "City of Isabela (Not a Province)", "Special Geographic Area" containers
        pop = r[pi].strip() if pi is not None else ""
        a = Area(code=code.zfill(10), name=name, level=level, corr=r[ri].strip(),
                 old=[o for o in (nfc(x) for x in re.split(r"[;,]", r[oi] or "")) if o],
                 city_class=r[cc].strip(), population=int(float(pop)) if re.fullmatch(r"[\d.]+", pop) else 0)
        areas.append(a)
        by_code[a.code] = a
    prov_by_corr = {a.corr[:4]: a.code for a in areas if a.level == "province" and a.corr}
    for a in areas:
        c = a.code
        a.region = c[:2] + "00000000"
        prov = c[:5] + "00000"
        a.province = prov if prov in by_code and by_code[prov].level == "province" else None
        if a.province is None and a.level in ("city", "town") and a.corr:
            # independent cities (Cebu City, Davao City) sit in their province by the older correspondence code
            a.province = prov_by_corr.get(a.corr.zfill(9)[:4])
        if a.level == "barangay":
            sub, city = c[:7] + "000", c[:5] + "00000"
            if sub in by_code and by_code[sub].level in ("city", "town", "district"):
                a.parent = sub
            elif city in by_code and by_code[city].level in ("city", "town"):
                a.parent = city
        elif a.level == "district":
            a.parent = c[:5] + "00000" if c[:5] + "00000" in by_code else None
        elif a.level in ("city", "town"):
            a.parent = a.province or a.region
        elif a.level == "province":
            a.parent = a.region
    return areas


def city_of(a: Area, by_code: dict[str, Area]) -> Area | None:
    """The city or town an area belongs to (a Manila district's city is Manila)."""
    p = by_code.get(a.parent) if a.parent else None
    if p and p.level == "district":
        return by_code.get(p.parent) if p.parent else None
    return p
