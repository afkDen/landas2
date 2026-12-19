/**
 * Last pass over an encoded photo before it is saved: removes every container part that is not the picture itself.
 *
 * A canvas never copies the camera's EXIF or GPS, but browsers add their own extras: Chrome writes an sRGB colour
 * profile (an ICCP chunk) into canvas WebP, and some browsers add a colour profile (APP2) to JPEG. Those carry no
 * personal data, but the server accepts only bare pictures, so they are dropped here, losslessly: the compressed image
 * data is copied byte for byte. Anything this function does not understand is returned as `null` and the photo is
 * not sent. Pure, so it is tested without a browser.
 */

const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
const u32le = (b: Uint8Array, i: number) => (b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24)) >>> 0;
const le32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH']);

export function stripWebp(b: Uint8Array): Uint8Array | null {
  if (b.length < 20 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null;
  if (u32le(b, 4) + 8 !== b.length) return null;
  const parts: Uint8Array[] = [];
  let i = 12;
  while (i < b.length) {
    if (i + 8 > b.length) return null;
    const id = ascii(b, i, 4);
    const len = u32le(b, i + 4);
    const end = i + 8 + len + (len & 1);
    if (i + 8 + len > b.length) return null;
    if (id === 'ANIM' || id === 'ANMF') return null; // animations are never a report photo
    if (WEBP_KEEP.has(id)) {
      const chunk = b.slice(i, Math.min(end, b.length));
      // VP8X flags: keep only alpha (0x10); clear ICC (0x20), EXIF (0x08), XMP (0x04) and animation (0x02).
      if (id === 'VP8X') chunk[8] = chunk[8]! & 0x10;
      parts.push(chunk);
    }
    i = end;
  }
  const body = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(12 + body);
  out.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  out.set(le32(4 + body), 4);
  out.set([...'WEBP'].map((c) => c.charCodeAt(0)), 8);
  let at = 12;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function stripJpeg(b: Uint8Array): Uint8Array | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === undefined) return null;
    if (marker === 0xda) {
      // Start of scan: the rest is image data up to the end marker, which must be the last thing in the file.
      const eoi = lastEoi(b);
      if (eoi < i) return null;
      parts.push(b.subarray(i, eoi + 2));
      break;
    }
    if (i + 4 > b.length) return null;
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (len < 2 || i + 2 + len > b.length) return null;
    const app = marker >= 0xe0 && marker <= 0xef;
    const jfif = marker === 0xe0 && ascii(b, i + 4, 5) === 'JFIF\0';
    if ((!app || jfif) && marker !== 0xfe) parts.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  const size = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function lastEoi(b: Uint8Array): number {
  for (let i = b.length - 2; i >= 0; i--) if (b[i] === 0xff && b[i + 1] === 0xd9) return i;
  return -1;
}

/** Bare picture bytes for an encoded photo, or null if the container is not one this app makes. */
export function stripPhoto(bytes: Uint8Array, type: string): Uint8Array | null {
  if (type === 'image/webp') return stripWebp(bytes);
  if (type === 'image/jpeg') return stripJpeg(bytes);
  return null;
}
