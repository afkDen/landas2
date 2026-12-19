import { expect, test } from 'vitest';
import { commentSegment, exifSegment, jpeg, webp } from './photo-bytes.test-util.js';
import { checkPhoto, PHOTO_MAX_BYTES } from './photos.js';

test('a clean JPEG or WebP passes with its real size', () => {
  expect(checkPhoto(jpeg({ width: 1200, height: 900 }), 'image/jpeg')).toEqual({ ok: true, type: 'image/jpeg', width: 1200, height: 900 });
  expect(checkPhoto(webp({ width: 640, height: 480 }), 'image/webp')).toEqual({ ok: true, type: 'image/webp', width: 640, height: 480 });
  expect(checkPhoto(webp({ width: 640, height: 480, vp8xFlags: 0x10 }), 'image/webp')).toMatchObject({ ok: true });
});

test('location and other metadata never get through (EXIF, XMP, ICC, comments)', () => {
  expect(checkPhoto(jpeg({ extra: [exifSegment] }), 'image/jpeg')).toEqual({ ok: false, reason: 'metadata' });
  expect(checkPhoto(jpeg({ extra: [commentSegment] }), 'image/jpeg')).toEqual({ ok: false, reason: 'metadata' });
  for (const id of ['EXIF', 'XMP ', 'ICCP']) {
    expect(checkPhoto(webp({ extra: [[id, [1, 2, 3, 4]]] }), 'image/webp')).toEqual({ ok: false, reason: 'metadata' });
  }
  // VP8X flags that announce EXIF (0x08), XMP (0x04), ICC (0x20) or animation (0x02).
  for (const flag of [0x08, 0x04, 0x20, 0x02]) {
    expect(checkPhoto(webp({ vp8xFlags: flag }), 'image/webp')).toEqual({ ok: false, reason: 'metadata' });
  }
});

test('bytes hidden after the image, unknown chunks and broken lengths are refused', () => {
  expect(checkPhoto(jpeg({ trailing: [0x50, 0x4b, 0x03, 0x04] }), 'image/jpeg')).toEqual({ ok: false, reason: 'structure' });
  expect(checkPhoto(jpeg().subarray(0, 60), 'image/jpeg')).toMatchObject({ ok: false });
  expect(checkPhoto(webp({ extra: [['ZZZZ', [1, 2]]] }), 'image/webp')).toEqual({ ok: false, reason: 'structure' });
  const truncated = webp().slice(0, -2);
  expect(checkPhoto(truncated, 'image/webp')).toEqual({ ok: false, reason: 'structure' });
});

test('the declared type must match the bytes, and only JPEG or WebP are taken', () => {
  expect(checkPhoto(jpeg(), 'image/webp')).toEqual({ ok: false, reason: 'type' });
  expect(checkPhoto(webp(), 'image/jpeg')).toEqual({ ok: false, reason: 'type' });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  expect(checkPhoto(png)).toEqual({ ok: false, reason: 'type' });
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  expect(checkPhoto(svg)).toEqual({ ok: false, reason: 'type' });
});

test('size and edge limits hold', () => {
  expect(checkPhoto(new Uint8Array(0))).toEqual({ ok: false, reason: 'size' });
  expect(checkPhoto(new Uint8Array(PHOTO_MAX_BYTES + 1))).toEqual({ ok: false, reason: 'size' });
  expect(checkPhoto(jpeg({ width: 1601, height: 900 }))).toEqual({ ok: false, reason: 'dimensions' });
  expect(checkPhoto(jpeg({ width: 800, height: 40 }))).toEqual({ ok: false, reason: 'dimensions' });
  expect(checkPhoto(webp({ width: 2000, height: 1000 }))).toEqual({ ok: false, reason: 'dimensions' });
});
