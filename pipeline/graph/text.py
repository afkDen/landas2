"""Text from OSM: NFC for display, accent-free keys for search.

OSM values sometimes carry decomposed accents ("n" + U+0303 instead of "ñ"); self-hosted font subsets may lack
combining marks, so every name and text value we publish is NFC. Search keys fold accents and case so that
"Parañaque" and "Paranaque" match.
"""
import re
import unicodedata

_WS = re.compile(r"\s+")


def nfc(text: str | None) -> str | None:
    """NFC-normalise, trim and collapse internal whitespace; drop orphan combining marks (marks with no letter
    before them, a data-entry error no font can draw). None and blank stay None."""
    if text is None:
        return None
    out = _WS.sub(" ", unicodedata.normalize("NFC", text)).strip()
    if any(unicodedata.combining(c) for c in out):
        kept, attached = [], False
        for c in out:
            if unicodedata.combining(c):
                if attached:
                    kept.append(c)
                continue
            kept.append(c)
            attached = not c.isspace()
        out = _WS.sub(" ", "".join(kept)).strip()
    return out or None


def search_key(text: str | None) -> str:
    """Accent- and case-folded key: 'Las Piñas' -> 'las pinas'."""
    if not text:
        return ""
    decomposed = unicodedata.normalize("NFKD", text)
    stripped = "".join(c for c in decomposed if not unicodedata.combining(c))
    return _WS.sub(" ", unicodedata.normalize("NFC", stripped.casefold())).strip()


def has_combining_marks(text: str) -> bool:
    return any(unicodedata.combining(c) for c in text)
