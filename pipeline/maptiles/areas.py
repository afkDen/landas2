"""Tier 1-2 areas: the 17 Metro Manila LGUs (Tier 1) and the other highly urbanised cities (Tier 2).

`areas.json` (committed, small) is generated from T018's coverage.json (`python -m maptiles areas <coverage.json>`),
which reads them from OSM boundaries in the same extract (admin_level=6, PSGC `ref`, border_type). Committing the
list keeps the tile build independent of the graph build and makes a change of area list visible in review.
"""
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
AREAS = HERE / "areas.json"
METRO_MANILA = {"id": "metro-manila", "name": "Metro Manila", "kind": "region", "tier": 1, "psgc": "1300000000"}


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def from_coverage(coverage_path: Path) -> dict:
    cov = json.loads(Path(coverage_path).read_text(encoding="utf-8"))
    cols = cov["cities"]["columns"]
    cities = []
    for row in cov["cities"]["rows"]:
        r = dict(zip(cols, row))
        if r["tier"] not in (1, 2):
            continue
        cities.append({"id": slug(r["key"]), "name": r["name"], "kind": "city", "tier": r["tier"],
                       "psgc": r["psgc"], "osm": r["id"], "bbox": r["bbox"]})
    cities.sort(key=lambda c: (c["tier"], c["id"]))
    ids = [c["id"] for c in cities]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate area ids")
    mm = [c["bbox"] for c in cities if c["tier"] == 1]
    region = dict(METRO_MANILA, bbox=[min(b[0] for b in mm), min(b[1] for b in mm), max(b[2] for b in mm),
                                      max(b[3] for b in mm)])
    return {"source": "coverage.json (T018) from the OSM extract of " + cov["extract_date"],
            "extract_date": cov["extract_date"], "areas": [region, *cities]}


def load() -> list[dict]:
    return json.loads(AREAS.read_text(encoding="utf-8"))["areas"]


def write(coverage_path: Path) -> Path:
    data = from_coverage(coverage_path)
    rows = ",\n".join("  " + json.dumps(a, ensure_ascii=False) for a in data["areas"])
    head = json.dumps({k: v for k, v in data.items() if k != "areas"}, ensure_ascii=False)[:-1]
    AREAS.write_text(f'{head}, "areas": [\n{rows}\n]}}\n', encoding="utf-8", newline="\n")
    return AREAS


def region_geojson(areas: list[dict], pad_deg: float = 0.0) -> dict:
    """MultiPolygon of the areas' bounding boxes (for `pmtiles extract --region`)."""
    polys = []
    for a in areas:
        w, s, e, n = a["bbox"]
        w, s, e, n = w - pad_deg, s - pad_deg, e + pad_deg, n + pad_deg
        polys.append([[[w, s], [e, s], [e, n], [w, n], [w, s]]])
    return {"type": "Feature", "properties": {},
            "geometry": {"type": "MultiPolygon", "coordinates": polys}}
