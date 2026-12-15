/**
 * Download sizes in plain words (docs/VOICE.md §6.4): "4.2 MB", "48 MB", "1.2 GB", never bytes or percentages.
 * Megabytes here are 1,000,000 bytes, as phones show storage.
 */
const MB = 1_000_000;

/** "0.4 MB" → shown as "Less than 1 MB" by the caller; returns the number and unit as one string. */
export function sizeText(bytes: number): string {
  const mb = bytes / MB;
  if (mb >= 1000) return `${trim(mb / 1000)} GB`;
  if (mb >= 10) return `${Math.round(mb)} MB`;
  if (mb < 1) return '1 MB';
  return `${trim(mb)} MB`;
}

/** True when the size is small enough to say "Less than 1 MB". */
export function underOneMb(bytes: number): boolean {
  return bytes < MB;
}

/** Progress as "2.1" of "4.2 MB": both numbers in the total's unit, so they read as a pair. */
export function progressText(done: number, total: number): { done: string; total: string } {
  const totalText = sizeText(total);
  const unit = totalText.endsWith('GB') ? MB * 1000 : MB;
  const big = total / unit >= 10;
  const d = done / unit;
  return { done: big ? String(Math.floor(d)) : trim(Math.floor(d * 10) / 10), total: totalText };
}

function trim(n: number): string {
  const s = (Math.round(n * 10) / 10).toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
}
