import { adminRoutes } from './admin/routes';
import { authRoutes } from './auth/routes';
import { json } from './http/problem';
import type { Route } from './http/router';
import { route } from './http/router';
import { meRoutes } from './me/routes';
import { placesRoutes } from './places/routes';
import { reportRoutes } from './reports/routes';
import { runRetention } from './retention';
import { weatherRoutes } from './weather/routes';

const cronRoutes: Route[] = [
  // Vercel Cron calls with GET and `Authorization: Bearer $CRON_SECRET`; the GitHub Actions fallback does the same.
  route({
    method: 'GET',
    path: '/api/cron/retention',
    policy: { kind: 'cron' },
    limits: [],
    handler: async (ctx) => json({ ok: true, counts: await runRetention(ctx.db) }),
  }),
];

/** Every API route served by the catch-all function. Feature tasks append their tables here. */
export const routes: Route[] = [...authRoutes, ...meRoutes, ...adminRoutes, ...weatherRoutes, ...reportRoutes, ...placesRoutes, ...cronRoutes];
