/** Hand-built image byte streams for the photo checks. Structure only: no decoder ever runs on them. */

const seg = (marker: number, body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** A baseline JPEG with optional extra segments before the frame, and optional bytes after the end marker. */
export function jpeg(opts: { width?: number; height?: number; extra?: number[][]; trailing?: number[] } = {}): Uint8Array {
  const { width = 800, height = 600, extra = [], trailing = [] } = opts;
  return new Uint8Array([
    0xff, 0xd8,
    ...seg(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...extra.flat(),
    ...seg(0xdb, [0, ...new Array(64).fill(1)]),
    ...seg(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]),
    ...seg(0xc4, [0, ...new Array(16).fill(0)]),
    ...seg(0xda, [1, 1, 0, 0, 63, 0]),
    0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78,
    0xff, 0xd9,
    ...trailing,
  ]);
}

export const exifSegment = seg(0xe1, [...ascii('Exif'), 0, 0, ...ascii('MM'), 0, 42, 0, 0, 0, 8, ...ascii('GPS')]);
export const commentSegment = seg(0xfe, ascii('taken at home'));

const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
const chunk = (id: string, data: number[]) => [...ascii(id), ...le32(data.length), ...data, ...(data.length & 1 ? [0] : [])];

/** A lossy WebP, optionally with a VP8X header (flags) and extra chunks. */
export function webp(opts: { width?: number; height?: number; vp8xFlags?: number; extra?: [string, number[]][] } = {}): Uint8Array {
  const { width = 640, height = 480, vp8xFlags, extra = [] } = opts;
  const vp8 = [0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a, width & 0xff, width >> 8, height & 0xff, height >> 8, 0, 0];
  const w1 = width - 1, h1 = height - 1;
  const body = [
    ...ascii('WEBP'),
    ...(vp8xFlags === undefined ? [] : chunk('VP8X', [vp8xFlags, 0, 0, 0, w1 & 0xff, (w1 >> 8) & 0xff, w1 >> 16, h1 & 0xff, (h1 >> 8) & 0xff, h1 >> 16])),
    ...chunk('VP8 ', vp8),
    ...extra.flatMap(([id, data]) => chunk(id, data)),
  ];
  return new Uint8Array([...ascii('RIFF'), ...le32(body.length), ...body]);
}
