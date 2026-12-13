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
