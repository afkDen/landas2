import { randomUUID } from 'node:crypto';
import { del, get, put } from '@vercel/blob';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthState } from '../auth/sessions.js';
import { sha256Hex } from '../crypto.js';
import type { Db } from '../db.js';
import { HttpError, json } from '../http/problem.js';
import { route } from '../http/router.js';
import { deletePhotoBlobs } from '../photos/blobs.js';
import { LIMITS } from '../ratelimit.js';

/**
 * Report photos (SPEC AC14, THREAT_MODEL R4/R5, ARCHITECTURE §11.12).
 *
 * The phone re-encodes every photo (no EXIF, XMP or GPS survives a canvas), covers faces it detects and makes the
 * walker check the photo with a cover brush before it can be sent. The server trusts none of that: it reads the
 * bytes itself and refuses anything that still carries a metadata segment, any type other than JPEG or WebP, and
 * any size outside the bounds below, before a single byte is stored. Accepted photos go to the private Blob store
 * only. A moderator sees them through an authenticated proxy, and only an approved photo is copied to the public
 * store, under a new random name. Without the private store's token, uploads fail closed: nothing ever falls back
 * to the public store.
 */

export const PHOTO_MAX_BYTES = 300 * 1024;
export const PHOTO_MAX_EDGE = 1600;
export const PHOTO_MIN_EDGE = 64;
export const PHOTO_TYPES = ['image/jpeg', 'image/webp'] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];

export type PhotoCheck =
  | { ok: true; type: PhotoType; width: number; height: number }
  | { ok: false; reason: 'type' | 'metadata' | 'structure' | 'size' | 'dimensions' };

const u16be = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const u16le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u24le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
const u32le = (b: Uint8Array, i: number) => (b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24)) >>> 0;
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

function bounds(type: PhotoType, width: number, height: number): PhotoCheck {
  const long = Math.max(width, height), short = Math.min(width, height);
  if (short < PHOTO_MIN_EDGE || long > PHOTO_MAX_EDGE) return { ok: false, reason: 'dimensions' };
  return { ok: true, type, width, height };
}

/** Walks every JPEG marker up to EOI. Only JFIF APP0, tables, frames and scans are allowed. */
function checkJpeg(b: Uint8Array): PhotoCheck {
  let i = 2;
  let size: { width: number; height: number } | undefined;
  while (i < b.length) {
    if (b[i] !== 0xff) return { ok: false, reason: 'structure' };
    while (b[i] === 0xff) i++; // fill bytes
    const marker = b[i++];
    if (marker === undefined) return { ok: false, reason: 'structure' };
    if (marker === 0xd9) {
      // Bytes after the end marker are where polyglots hide.
      return i === b.length && size ? bounds('image/jpeg', size.width, size.height) : { ok: false, reason: 'structure' };
    }
    if (marker >= 0xd0 && marker <= 0xd7) continue;
    if (i + 2 > b.length) return { ok: false, reason: 'structure' };
    const len = u16be(b, i);
    if (len < 2 || i + len > b.length) return { ok: false, reason: 'structure' };
    if (marker === 0xe0) {
      const id = ascii(b, i + 2, 5);
      if (id !== 'JFIF\0' && id !== 'JFXX\0') return { ok: false, reason: 'metadata' };
    } else if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) {
      // APP1 Exif/XMP (GPS), APP2 ICC, APP13 Photoshop/IPTC, comments.
      return { ok: false, reason: 'metadata' };
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (len < 8) return { ok: false, reason: 'structure' };
      size = { height: u16be(b, i + 3), width: u16be(b, i + 5) };
    } else if (![0xc4, 0xcc, 0xdb, 0xdd, 0xda].includes(marker)) {
      return { ok: false, reason: 'structure' };
    }
    i += len;
    if (marker === 0xda) {
      // Entropy-coded data: skip to the next real marker (FF00 is a stuffed byte, FFD0-FFD7 are restarts).
      while (i < b.length && !(b[i] === 0xff && b[i + 1] !== 0x00 && !(b[i + 1]! >= 0xd0 && b[i + 1]! <= 0xd7))) i++;
    }
  }
  return { ok: false, reason: 'structure' };
}

/** RIFF/WebP: only VP8, VP8L, ALPH and a VP8X without metadata or animation flags. */
function checkWebp(b: Uint8Array): PhotoCheck {
  if (b.length < 20 || ascii(b, 8, 4) !== 'WEBP') return { ok: false, reason: 'type' };
  if (u32le(b, 4) + 8 !== b.length) return { ok: false, reason: 'structure' };
  let i = 12;
  let size: { width: number; height: number } | undefined;
  while (i < b.length) {
    if (i + 8 > b.length) return { ok: false, reason: 'structure' };
    const id = ascii(b, i, 4);
    const len = u32le(b, i + 4);
    const data = i + 8;
    if (data + len > b.length) return { ok: false, reason: 'structure' };
    if (id === 'EXIF' || id === 'XMP ' || id === 'ICCP') return { ok: false, reason: 'metadata' };
    if (id === 'VP8 ') {
      if (len < 10 || b[data + 3] !== 0x9d || b[data + 4] !== 0x01 || b[data + 5] !== 0x2a) return { ok: false, reason: 'structure' };
      size ??= { width: u16le(b, data + 6) & 0x3fff, height: u16le(b, data + 8) & 0x3fff };
    } else if (id === 'VP8L') {
      if (len < 5 || b[data] !== 0x2f) return { ok: false, reason: 'structure' };
      const bits = u32le(b, data + 1);
      size ??= { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    } else if (id === 'VP8X') {
      if (len < 10) return { ok: false, reason: 'structure' };
      // Flags: ICC 0x20, alpha 0x10, EXIF 0x08, XMP 0x04, animation 0x02.
      if (b[data]! & 0x2e) return { ok: false, reason: 'metadata' };
      size = { width: u24le(b, data + 4) + 1, height: u24le(b, data + 7) + 1 };
    } else if (id !== 'ALPH') {
      return { ok: false, reason: 'structure' };
    }
    i = data + len + (len & 1);
  }
  return size ? bounds('image/webp', size.width, size.height) : { ok: false, reason: 'structure' };
}

/** Pure check of an uploaded photo. `declared` is the request's content type; it must match the bytes. */
export function checkPhoto(bytes: Uint8Array, declared?: string): PhotoCheck {
  if (bytes.length === 0 || bytes.length > PHOTO_MAX_BYTES) return { ok: false, reason: 'size' };
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const riff = ascii(bytes, 0, 4) === 'RIFF';
  if (jpeg && (declared === undefined || declared === 'image/jpeg')) return checkJpeg(bytes);
  if (riff && (declared === undefined || declared === 'image/webp')) return checkWebp(bytes);
  return { ok: false, reason: 'type' };
}

// ---------------------------------------------------------------- storage

/** The two Blob stores. Injected in tests; the real functions talk to Vercel Blob. */
export interface PhotoStore {
  putPrivate(path: string, bytes: Uint8Array, type: string): Promise<string>;
  readPrivate(path: string): Promise<Uint8Array | null>;
  putPublic(path: string, bytes: Uint8Array, type: string): Promise<string>;
  deletePrivate(path: string): Promise<void>;
  /** Removes an approved photo from the public store (a takedown, or the photo not kept in a merge). */
  deletePublic(url: string): Promise<void>;
}

const privateToken = () => process.env.BLOB_PRIVATE_READ_WRITE_TOKEN?.trim() || undefined;
const publicToken = () => process.env.BLOB_READ_WRITE_TOKEN?.trim() || undefined;

/** Whether this deployment can take photos at all: the private store must be configured. */
export function photosAvailable(): boolean {
  return !!privateToken();
}

export const vercelPhotoStore: PhotoStore = {
  async putPrivate(path, bytes, type) {
    const token = privateToken();
    if (!token) throw new HttpError(503, 'photos_unavailable');
    const res = await put(path, Buffer.from(bytes), { access: 'private', token, contentType: type, addRandomSuffix: false });
    return res.pathname;
  },
  async readPrivate(path) {
    const token = privateToken();
    if (!token) throw new HttpError(503, 'photos_unavailable');
    const res = await get(path, { access: 'private', token, useCache: false });
    if (!res || res.statusCode !== 200) return null;
    return new Uint8Array(await new Response(res.stream).arrayBuffer());
  },
  async putPublic(path, bytes, type) {
    const token = publicToken();
    if (!token) throw new HttpError(503, 'photos_unavailable');
    const res = await put(path, Buffer.from(bytes), { access: 'public', token, contentType: type, addRandomSuffix: false });
    return res.url;
  },
  async deletePrivate(path) {
    const token = privateToken();
    if (!token) throw new HttpError(503, 'photos_unavailable');
    await del(path, { token });
  },
  async deletePublic(url) {
    // Fails closed without the public store's token; the caller leaves the reference for the daily job.
    await deletePhotoBlobs([url]);
  },
};

let store: PhotoStore = vercelPhotoStore;
/** Tests only. */
export function usePhotoStore(next: PhotoStore): void {
  store = next;
}
export function photoStore(): PhotoStore {
  return store;
}

const extension = (type: PhotoType) => (type === 'image/webp' ? 'webp' : 'jpg');

/** Stores a checked photo in the private store and records it as waiting for a moderator. */
export async function uploadPhoto(
  db: Db,
  user: AuthState['user'],
  clientId: string,
  bytes: Uint8Array,
  declared: string | undefined,
): Promise<Response> {
  const checked = checkPhoto(bytes, declared);
  if (!checked.ok) throw new HttpError(422, 'bad_request');
  if (!photosAvailable() && store === vercelPhotoStore) throw new HttpError(503, 'photos_unavailable');
  const key = sha256Hex(user.id + ':' + clientId.toLowerCase());
  const found = await db.execute<{ id: string; taken: boolean; held: string | null }>(sql`
    select coalesce(r.merged_into, r.id) as id,
      exists (select 1 from photos p where p.report_id = coalesce(r.merged_into, r.id) and p.status <> 'rejected') as taken,
      (select p.private_key from photos p where p.report_id = coalesce(r.merged_into, r.id) and p.status <> 'rejected') as held
    from reports r where r.submission_key = ${key} and r.reporter_id = ${user.id}`);
  const report = found.rows[0];
  if (!report) throw new HttpError(404, 'not_found');
  // A merged report holds one photo. The path's prefix tells a repeat of this pin's own upload (a lost reply, safe to
  // treat as sent) from a photo someone else sent of the same problem (this one is not kept).
  const mine = `pending/${key.slice(0, 16)}-`;
  if (report.taken) throw new HttpError(409, report.held?.startsWith(mine) ? 'bad_request' : 'photo_exists');
  const path = `${mine}${randomUUID()}.${extension(checked.type)}`;
  const saved = await store.putPrivate(path, bytes, checked.type);
  const row = await db.execute<{ id: string }>(sql`
    insert into photos (report_id, uploader_id, private_key, status, width, height, bytes, content_type)
    values (${report.id}, ${user.id}, ${saved}, 'pending', ${checked.width}, ${checked.height}, ${bytes.length}, ${checked.type})
    on conflict do nothing returning id`);
  if (!row.rows[0]) {
    await store.deletePrivate(saved);
    throw new HttpError(409, 'photo_exists');
  }
  return json({ stored: true, review: true }, { status: 201 });
}

export const photoRoutes = [
  route({
    method: 'PUT',
    path: '/api/reports/:clientId/photo',
    policy: { kind: 'user' },
    raw: { types: PHOTO_TYPES, maxBytes: PHOTO_MAX_BYTES },
    limits: [LIMITS.default, LIMITS.photoUpload],
    handler: async ({ db, auth, params, raw, rawType }) => {
      if (!z.uuid().safeParse(params.clientId).success || !raw) throw new HttpError(422, 'bad_request');
      try {
        return await uploadPhoto(db, auth!.user, params.clientId!, raw, rawType);
      } catch (error) {
        throw error instanceof HttpError ? error : new HttpError(503, 'server');
      }
    },
  }),
];
