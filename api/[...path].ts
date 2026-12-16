import { dispatch } from '../server/http/router.js';
import { routes } from '../server/routes.js';

/**
 * One Vercel Function for the whole community API (the Hobby plan caps functions per deployment).
 * Routing, policies, CSRF checks, validation and rate limits live in server/http/router.ts.
 * `/api/health` stays its own function so it never touches the database.
 */
const handle = (req: Request) => dispatch(req, routes);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
