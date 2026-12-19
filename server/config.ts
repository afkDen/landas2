/**
 * Server configuration read from the environment at call time (never at import time).
 * Names only are documented in .env.example; values live in .env.local and Vercel env.
 */

export const RP_NAME = 'LANDAS';

/**
 * Origins allowed to make state-changing requests and to be the WebAuthn origin.
 * APP_ORIGINS (comma-separated) plus the deployment's own URLs that Vercel provides at runtime.
 */
export function allowedOrigins(): string[] {
  const list = (process.env.APP_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const name of ['VERCEL_URL', 'VERCEL_BRANCH_URL', 'VERCEL_PROJECT_PRODUCTION_URL']) {
    const host = process.env[name];
    if (host) list.push(`https://${host}`);
  }
  return [...new Set(list.map((o) => o.replace(/\/$/, '')))];
}

/** The WebAuthn relying-party id for a request origin, or null when the origin is not allowed. */
export function rpIdFor(origin: string | null): string | null {
  if (!origin || !allowedOrigins().includes(origin)) return null;
  return new URL(origin).hostname;
}

export function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error('AUTH_SECRET is not set (32+ characters)');
  return secret;
}

export function cronSecret(): string | undefined {
  return process.env.CRON_SECRET || undefined;
}

/** Key for the Hatid write-token HMAC and viewer-id hashes. Rotating it ends every active share. */
export function hatidSecret(): string {
  const secret = process.env.HATID_SIGNING_SECRET;
  if (!secret || secret.length < 32) throw new Error('HATID_SIGNING_SECRET is not set (32+ characters)');
  return secret;
}

/**
 * Web Push (VAPID) keys for Hatid messages, or null when they are not set: then the app says plainly that
 * messages are not available, and everything else in Hatid keeps working.
 */
export function vapid(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  // The subject tells push services who to contact about our messages: the public repository, never a person.
  const subject = process.env.VAPID_SUBJECT?.trim() || 'https://github.com/afkDen/landas2';
  return { publicKey, privateKey, subject };
}
