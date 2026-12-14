"""Read one sheet of an .xlsx file with the standard library only (zip + XML), as rows of strings.

Enough for the PSA PSGC publication datafile: shared strings, inline strings and numbers. Formulas are read as their
cached values. No styles, no dates (the PSGC sheet has none).
"""
import re
import zipfile
import xml.etree.ElementTree as ET

_M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
_R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
_COL = re.compile(r"([A-Z]+)")


def _col_index(ref: str) -> int:
    letters = _COL.match(ref).group(1)
    n = 0
    for ch in letters:
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def _text(el) -> str:
    return "".join(t.text or "" for t in el.iter(_M + "t"))


def sheet_names(path) -> list[str]:
    with zipfile.ZipFile(path) as z:
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        return [s.get("name") for s in wb.iter(_M + "sheet")]


def read_sheet(path, name: str) -> list[list[str]]:
    with zipfile.ZipFile(path) as z:
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rid = next((s.get(_R + "id") for s in wb.iter(_M + "sheet") if s.get("name") == name), None)
        if rid is None:
            raise KeyError(f"no sheet named {name!r}")
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        target = next(r.get("Target") for r in rels if r.get("Id") == rid)
        target = target.lstrip("/")
        target = target if target.startswith("xl/") else "xl/" + target
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            shared = [_text(si) for si in ET.fromstring(z.read("xl/sharedStrings.xml")).iter(_M + "si")]
        root = ET.fromstring(z.read(target))
    rows = []
    for row in root.iter(_M + "row"):
        out: list[str] = []
        for c in row.iter(_M + "c"):
            i = _col_index(c.get("r")) if c.get("r") else len(out)
            t = c.get("t")
            v = c.find(_M + "v")
            if t == "s" and v is not None:
                val = shared[int(v.text)]
            elif t == "inlineStr":
                val = _text(c)
            else:
                val = v.text if v is not None and v.text is not None else ""
            while len(out) < i:
                out.append("")
            out.append(val)
        rows.append(out)
    return rows
