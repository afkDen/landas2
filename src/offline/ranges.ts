/**
 * Byte ranges of the national map archives that a downloaded area keeps on the phone.
 *
 * A download reads exactly the parts of an archive that the map reads for the area (the header and root directory,
 * the metadata, the leaf directories and the tiles), joins neighbours into a few larger blocks and stores each block
 * as one file. The service worker then answers the map's own Range requests from those blocks (src/sw.ts).
 */
export interface ByteRange {
  start: number;
  length: number;
}

/** A stored block: archive bytes [start, start + length) saved as `file` (a path under the areas folder). */
export interface StoredBlock extends ByteRange {
  file: string;
}

/**
 * Sorts, de-duplicates and joins ranges. Two ranges join when the gap between them is at most `gap` bytes (reading a
 * small gap costs less than another request), as long as the joined block stays under `maxBlock` bytes.
 */
export function mergeRanges(ranges: ByteRange[], gap = 32 * 1024, maxBlock = 4 * 1024 * 1024): ByteRange[] {
  const sorted = ranges.filter((r) => r.length > 0).sort((a, b) => a.start - b.start || b.length - a.length);
  const out: ByteRange[] = [];
  for (const r of sorted) {
    const last = out.at(-1);
    const end = r.start + r.length;
    if (last) {
      const lastEnd = last.start + last.length;
      if (end <= lastEnd) continue; // inside the previous block
      const joined = end - last.start;
      if (r.start - lastEnd <= gap && (joined <= maxBlock || r.start < lastEnd)) {
        last.length = joined;
        continue;
      }
    }
    out.push({ start: r.start, length: r.length });
  }
  return out;
}

/** The block that holds all of [start, start + length), from blocks sorted by start; null when none does. */
export function findBlock<T extends ByteRange>(blocks: readonly T[], start: number, length: number): T | null {
  let lo = 0;
  let hi = blocks.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (blocks[mid]!.start <= start) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  // Blocks can overlap when two areas share an archive; look back over the few that start at or before `start`.
  for (let i = best; i >= 0 && i > best - 8; i--) {
    const b = blocks[i]!;
    if (b.start <= start && b.start + b.length >= start + length) return b;
  }
  return null;
}

/** Total bytes of a list of ranges. */
export function totalBytes(ranges: readonly ByteRange[]): number {
  return ranges.reduce((sum, r) => sum + r.length, 0);
}

/** Parses a single `bytes=a-b` Range header against an unknown size; null when it is not a plain closed range. */
export function parseRangeHeader(header: string | null): ByteRange | null {
  if (!header) return null;
  const m = /^bytes=(\d+)-(\d+)$/.exec(header.trim());
  if (!m) return null;
  const start = Number(m[1]);
  const end = Number(m[2]);
  return end >= start ? { start, length: end - start + 1 } : null;
}

/**
 * The saved block and the length to answer for a read. The map's first read asks for 16 KiB even when the archive is
 * smaller; the saved first block is then the whole archive and the answer is shorter, as a server's would be.
 */
export function resolveRead<T extends ByteRange>(blocks: readonly T[], start: number, length: number, headBytes = 16384): { block: T; length: number } | null {
  const whole = findBlock(blocks, start, length);
  if (whole) return { block: whole, length };
  if (start === 0 && length === headBytes) {
    const head = blocks[0];
    if (head && head.start === 0 && head.length < headBytes) return { block: head, length: head.length };
  }
  return null;
}
