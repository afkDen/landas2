import unicodedata

from graph.text import has_combining_marks, nfc, search_key


def test_nfc_composes_decomposed_enye():
    decomposed = "Las Piñas"
    out = nfc(decomposed)
    assert out == "Las Piñas"
    assert "ñ" in out and not has_combining_marks(out)


def test_search_key_folds_accents_and_case():
    assert search_key("Parañaque") == search_key("Paranaque") == "paranaque"
    assert search_key("PARAÑAQUE") == "paranaque"


def test_nfc_trims_and_collapses_space_and_blank_is_none():
    assert nfc("  Taft   Avenue ") == "Taft Avenue"
    assert nfc("   ") is None and nfc(None) is None


def test_nfc_is_idempotent():
    s = nfc("Santo Niño de Cebú")
    assert unicodedata.is_normalized("NFC", s) and nfc(s) == s
