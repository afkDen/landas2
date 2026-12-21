/**
 * Which top-level destination a path belongs to, and whether the phone's bottom bar shows on it (DIRECTION.md §2).
 * Task flows hide the bar: planning, walking, reporting, Hatid setup and sign in keep a Back or End control instead.
 */
export type Tab = 'map' | 'saved' | 'help' | 'you';

const SAVED = /^\/(saved|offline)(\/|$)/;
const HELP = /^\/(help|community|mapathon|audit|report|me\/reports|moderation)(\/|$)/;
const YOU = /^\/(you|profiles|settings|account|signin|about|privacy|safety)(\/|$)/;

export function tabFor(pathname: string): Tab | null {
  if (SAVED.test(pathname)) return 'saved';
  if (HELP.test(pathname)) return 'help';
  if (YOU.test(pathname)) return 'you';
  if (/^\/(console|h)(\/|$)/.test(pathname)) return null;
  return 'map';
}

/** Flows where the bar gives way to the task's own Back or End control. */
const FLOWS = /^\/(plan|go|report\/new|report\/pin|hatid\/new|signin|offline\/new|community\/new|audit)(\/|$)/;

export function navShown(pathname: string): boolean {
  return !FLOWS.test(pathname) && !/^\/h\//.test(pathname);
}

/** Map-first routes: the map fills the screen and the page brings its own sheet or panel. */
export function isMapRoute(pathname: string): boolean {
  return pathname === '/' || /^\/(place|station)\//.test(pathname);
}
