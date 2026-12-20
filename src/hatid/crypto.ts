/**
 * Hatid end-to-end encryption (SPEC AC20, THREAT_MODEL H3/H4). Runs the same in the browser and in Node 22+
 * (both expose Web Crypto as `globalThis.crypto`).
 *
 * - The walker's phone makes a random AES-GCM-256 key. It travels only inside the link fragment (`#k=`), which
 *   browsers never send to a server, so the server stores ciphertext it cannot read.
 * - Every box is bound to its session and purpose through the additional data: `landas-hatid:v1:<id>:<label>`,
 *   where the label is `route`, `name` (the display name alone, kept after the end) or `pos:<seq>`. A box cannot be moved to another session, and an old position
 *   cannot be replayed under a newer sequence number.
 */

export const SID_RE = /^[A-Za-z0-9_-]{22}$/;
export const KEY_RE = /^[A-Za-z0-9_-]{43}$/;

/** A sealed value: 96-bit IV and AES-GCM ciphertext (with its tag), both base64url. */
export type Box = { iv: string; ct: string };

/** What the walker's phone shares about where it is. Never stored or logged in plain form. */
export type Position = {
  seq: number;
  /** The phone's clock when the position was taken (ms). Shown to contacts as "Updated just now". */
  t: number;
  lon: number;
  lat: number;
  /** Accuracy in meters, rounded. */
  acc: number;
  /** The phone has stood still for a while. */
  still: boolean;
};

/** The walk, sealed once when sharing starts: who, where to, the line and the expected arrival. */
export type SharedRoute = {
  name: string;
  to: string;
  line: Array<[number, number]>;
  /** Expected arrival (ms since epoch). */
  arriveBy: number;
  distanceM: number;
};

const subtle = () => globalThis.crypto.subtle;
const text = new TextEncoder();

export function b64u(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64u(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new Error('bad base64url');
  const bin = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomText(bytes: number): string {
  return b64u(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));
}

/** A new 256-bit key as 43 base64url characters, for the link fragment. */
export function newKeyText(): string {
  return randomText(32);
}

export async function importKey(keyText: string): Promise<CryptoKey> {
  if (!KEY_RE.test(keyText)) throw new Error('bad key');
  return subtle().importKey('raw', fromB64u(keyText), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

const aad = (sid: string, label: string) => text.encode(`landas-hatid:v1:${sid}:${label}`);
export const posLabel = (seq: number) => `pos:${seq}`;

export async function seal(key: CryptoKey, sid: string, label: string, value: unknown): Promise<Box> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt(
    { name: 'AES-GCM', iv, additionalData: aad(sid, label) },
    key,
    text.encode(JSON.stringify(value)),
  );
  return { iv: b64u(iv), ct: b64u(new Uint8Array(ct)) };
}

/** Opens a box; throws when the key, session, label or bytes do not match (tampering or the wrong link). */
export async function open<T>(key: CryptoKey, sid: string, label: string, box: Box): Promise<T> {
  const plain = await subtle().decrypt(
    { name: 'AES-GCM', iv: fromB64u(box.iv), additionalData: aad(sid, label) },
    key,
    fromB64u(box.ct),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

/** The share link. The key sits after `#`, so it never reaches any server, log or link preview. */
export function shareLink(origin: string, sid: string, keyText: string): string {
  return `${origin.replace(/\/$/, '')}/h/${sid}#k=${keyText}`;
}

/** The key from a location hash such as `#k=…`, or null when it is missing or malformed. */
export function keyFromHash(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get('k');
  return value && KEY_RE.test(value) ? value : null;
}

/** Route boxes are stored in one column as `iv.ct`. */
export const packBox = (box: Box) => `${box.iv}.${box.ct}`;
export function unpackBox(packed: string): Box {
  const [iv = '', ct = ''] = packed.split('.');
  return { iv, ct };
}

/**
 * Thins a walk's line to at most `max` points, rounded to about a meter, so the sealed route stays small on slow
 * data. The first and last points are kept.
 */
export function thinLine(line: ReadonlyArray<readonly [number, number]>, max = 400): Array<[number, number]> {
  const round = (p: readonly [number, number]): [number, number] => [
    Math.round(p[0] * 1e5) / 1e5,
    Math.round(p[1] * 1e5) / 1e5,
  ];
  if (line.length <= max) return line.map(round);
  const out: Array<[number, number]> = [];
  const step = (line.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(round(line[Math.round(i * step)]!));
  return out;
}
