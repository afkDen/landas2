import { adminRoutes } from './admin/routes.js';
import { authRoutes } from './auth/routes.js';
import { communityRoutes } from './community/routes.js';
import { consoleRoutes } from './console/routes.js';
import { hatidRoutes } from './hatid/routes.js';
import { json } from './http/problem.js';
import type { Route } from './http/router.js';
import { route } from './http/router.js';
import { meRoutes } from './me/routes.js';
import { moderationRoutes } from './moderation/routes.js';
import { placesRoutes } from './places/routes.js';
import { reportRoutes } from './reports/routes.js';
import { runRetention } from './retention.js';
import { weatherRoutes } from './weather/routes.js';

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
export const routes: Route[] = [...authRoutes, ...meRoutes, ...adminRoutes, ...weatherRoutes, ...reportRoutes, ...moderationRoutes, ...placesRoutes, ...hatidRoutes, ...consoleRoutes, ...communityRoutes, ...cronRoutes];
