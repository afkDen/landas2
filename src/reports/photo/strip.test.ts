import { expect, test } from 'vitest';
import { checkPhoto } from '../../../server/reports/photos';
import { commentSegment, exifSegment, jpeg, webp } from '../../../server/reports/photo-bytes.test-util';
import { stripJpeg, stripPhoto, stripWebp } from './strip';

const has = (b: Uint8Array, text: string) => Buffer.from(b).includes(text);

test("Chrome's canvas WebP (VP8X with a colour profile) comes out bare and the server takes it", () => {
  const chrome = webp({ width: 720, height: 900, vp8xFlags: 0x20, extra: [['ICCP', [...Buffer.from('sRGB IEC61966-2.1')]]] });
  expect(checkPhoto(chrome, 'image/webp')).toEqual({ ok: false, reason: 'metadata' });
  const bare = stripWebp(chrome)!;
  expect(has(bare, 'ICCP')).toBe(false);
  expect(checkPhoto(bare, 'image/webp')).toEqual({ ok: true, type: 'image/webp', width: 720, height: 900 });
});

test('the picture data is copied byte for byte, and alpha survives', () => {
  const plain = webp({ width: 640, height: 480 });
  expect(stripWebp(plain)).toEqual(plain);
  const withAlpha = webp({ vp8xFlags: 0x10 | 0x08, extra: [['EXIF', [1, 2, 3]]] });
  const bare = stripWebp(withAlpha)!;
  expect(has(bare, 'EXIF')).toBe(false);
  expect(checkPhoto(bare, 'image/webp')).toMatchObject({ ok: true });
});

test('JPEG keeps JFIF, tables and the scan; drops EXIF, colour profiles, comments and anything after the end', () => {
  const icc = [0xff, 0xe2, 0, 16, ...Buffer.from('ICC_PROFILE\0'), 1, 1];
  const dirty = jpeg({ extra: [exifSegment, icc, commentSegment], trailing: [0x50, 0x4b, 3, 4] });
  const bare = stripJpeg(dirty)!;
  for (const marker of ['Exif', 'ICC_PROFILE', 'taken at home', 'PK']) expect(has(bare, marker)).toBe(false);
  expect(has(bare, 'JFIF')).toBe(true);
  expect(checkPhoto(bare, 'image/jpeg')).toEqual({ ok: true, type: 'image/jpeg', width: 800, height: 600 });
  expect(stripJpeg(jpeg())).toEqual(jpeg());
});

test('anything that is not a still JPEG or WebP is refused rather than guessed at', () => {
  expect(stripPhoto(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'image/png')).toBeNull();
  expect(stripWebp(webp({ extra: [['ANIM', [0, 0, 0, 0, 0, 0]]] }))).toBeNull();
  expect(stripWebp(webp().slice(0, -3))).toBeNull();
  expect(stripJpeg(new Uint8Array([0xff, 0xd8, 0x00]))).toBeNull();
});
