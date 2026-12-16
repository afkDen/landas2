import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { authSecret } from './config.js';

/** 256-bit random token, base64url (43 characters). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hmac(key: string, value: string): string {
  return createHmac('sha256', key).update(value, 'utf8').digest('base64url');
}

/** Constant-time string comparison (both sides hashed first so lengths never leak). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Pseudonymous key for an IP address: HMAC with a salt that rotates every UTC day, so no raw IP is stored
 * and yesterday's keys cannot be linked to today's (THREAT_MODEL §5.1 item 5).
 */
export function ipKey(ip: string, now = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  return hmac(hmac(authSecret(), `ip-salt:${day}`), ip).slice(0, 22);
}

// Crockford base32 without I, L, O, U: easy to read aloud and to type.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * A 130-bit recovery code shown as 26 characters in groups of four (two at the end), e.g. "7KQ2 M9XD … 4F".
 * Groups stay short so nobody has to copy one long string.
 */
export function newRecoveryCode(): string {
  const bytes = randomBytes(17);
  let bits = 0n;
  for (const b of bytes) bits = (bits << 8n) | BigInt(b);
  let out = '';
  for (let i = 0; i < 26; i++) {
    out += ALPHABET[Number(bits & 31n)];
    bits >>= 5n;
  }
  return out.match(/.{1,4}/g)!.join(' ');
}

/** Normalises what a person typed: case, spaces, dashes, and the letters people confuse with digits. */
export function normaliseRecoveryCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
}

export function hashRecoveryCode(input: string): string {
  return sha256Hex(`recovery:${normaliseRecoveryCode(input)}`);
}

/** Pseudonymous handle given to every new account, e.g. "walker_k7q2m9". */
export function newHandle(): string {
  const bytes = randomBytes(6);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % 32]!.toLowerCase();
  return `walker_${out}`;
}
