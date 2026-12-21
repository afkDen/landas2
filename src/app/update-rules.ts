/**
 * Screens that open the same after a reload. Everything else may hold something a reload would lose: a walk, a planned
 * route, a form, a street check, a download.
 */
const SAME_AFTER_RELOAD = [
  /^\/$/,
  /^\/(place|station)\/[^/]+$/,
  /^\/(saved|help|you|search|settings|community|privacy|safety)$/,
  /^\/me\/reports$/,
  /^\/about\/(coverage|data)$/,
];

export function canReload(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  return SAME_AFTER_RELOAD.some((screen) => screen.test(path));
}
