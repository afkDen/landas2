import pkg from '../package.json' with { type: 'json' };

/** Liveness probe. Touches no database, so it stays up when Neon is down. */
export function GET(): Response {
  return Response.json({ ok: true, version: pkg.version }, { headers: { 'Cache-Control': 'no-store' } });
}
