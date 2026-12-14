/**
 * Text keys for search, the TypeScript twin of `pipeline/graph/text.py` (`search_key`): NFKD, drop combining marks,
 * case-fold, NFC, collapse spaces. "Parañaque", "PARAÑAQUE" and "Paranaque" all become "paranaque", and a name typed
 * with a decomposed ñ (n + U+0303) matches the precomposed one the pipeline stores. Both sides are checked against
 * the same cases in `tests/fixtures/search/normalize-cases.json` (vitest here, pytest in the pipeline).
 */
const MARKS = /\p{M}/gu;
const SPACE = /\s+/gu;

export function searchKey(text: string | null | undefined): string {
  if (!text) return '';
  return text.normalize('NFKD').replace(MARKS, '').toLowerCase().normalize('NFC').replace(SPACE, ' ').trim();
}

/** NFC, trimmed, single spaces: how names are shown. */
export function nfc(text: string): string {
  return text.normalize('NFC').replace(SPACE, ' ').trim();
}

/** Splits text into search terms (letters and digits; apostrophes and dots dropped, hyphens split). */
export function tokenize(text: string): string[] {
  return searchKey(text)
    .replace(/['’.]/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}
