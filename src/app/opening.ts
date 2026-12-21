/**
 * The very first paint, before any of the app has arrived. Built into index.html as one small inline script
 * (opening-plugin.ts), so it uses the app's own rules and cannot drift from them.
 *
 * It puts the walker's light, contrast and text size on the page, so a night reader never sees a bright flash. On the
 * map home it also shows the map's first view as a picture under the launch mark, exactly where the live map will draw
 * it, unless this device remembers another place, an address names one, or data is being saved.
 */
import { START, lastView } from '../map/start';
import { DEFAULT_PLACE } from '../modes/modes';
import { isNight, sunPosition } from '../modes/sun';
import { isMapRoute } from './nav';
import { fromAddress, resolveTheme, stillName, stored } from './theme';

function nightNow(now: Date): boolean {
  const asked = new URLSearchParams(location.search).get('night');
  if (asked === 'on' || asked === 'off') return asked === 'on';
  try {
    const choice = (JSON.parse(localStorage.getItem('landas.modes.v1') ?? 'null') as { night?: { on: boolean; until: number } | null } | null)?.night;
    if (choice && choice.until > now.getTime()) return choice.on;
  } catch {
    /* storage blocked: the sun decides */
  }
  return isNight(now, DEFAULT_PLACE.lat, DEFAULT_PLACE.lon);
}

function savesData(): boolean {
  let choice: string | null = null;
  try {
    choice = localStorage.getItem('landas.lowdata.v1');
  } catch {
    /* storage blocked */
  }
  return choice === null ? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true : choice === '1';
}

function ask(href: string, how: Partial<HTMLLinkElement>) {
  document.head.append(Object.assign(document.createElement('link'), how, { href }));
}

const now = new Date();
const display = fromAddress(stored());
const theme = resolveTheme(display, matchMedia('(prefers-color-scheme: dark)').matches, nightNow(now));
const root = document.documentElement;
root.dataset.theme = theme;
if (display.highContrast) root.dataset.contrast = 'high';
if (display.doubleText) root.dataset.text = 'double';
else if (display.largerText) root.dataset.text = 'large';

if (location.pathname === '/' && !location.hash && !lastView() && !savesData()) {
  const dusk = sunPosition(START.lon, START.lat, now).phase === 'dusk';
  const size = matchMedia('(min-width: 481px)').matches ? '-wide' : '';
  const file = `${stillName(display, theme, dusk)}${size}.avif`;
  root.style.setProperty('--ls-still', `url("${file}")`);
  ask(file, { rel: 'preload', as: 'image', fetchPriority: 'high' });
  root.classList.add('ls-home');
}

// The map screens' code and icons, asked for beside the start code instead of after it.
if (isMapRoute(location.pathname)) {
  for (const file of document.querySelector<HTMLMetaElement>('meta[name="landas-home"]')?.content.split(' ').filter(Boolean) ?? []) {
    if (file.endsWith('.svg')) void fetch(file).catch(() => undefined);
    else ask(file, file.endsWith('.css') ? { rel: 'preload', as: 'style', crossOrigin: '' } : { rel: 'modulepreload', crossOrigin: '' });
  }
}
