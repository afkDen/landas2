/**
 * The display settings as stored and as resolved, without any screen code: display.ts keeps them live for the app, and
 * opening.ts reads them for the very first paint.
 */
export type ThemeChoice = 'auto' | 'light' | 'dark' | 'night';
export type ResolvedTheme = 'light' | 'dark' | 'night';
/** The map's light (DIRECTION.md §6.6): follow the real sun (default), or always day or always night. */
export type SkyChoice = 'sun' | 'day' | 'night';
export interface Display {
  theme: ThemeChoice;
  highContrast: boolean;
  movingPictures?: boolean;
  largerText?: boolean;
  doubleText?: boolean;
  /** Unset until the person chooses; src/profiles/spoken.ts says what that means for their needs. */
  voice?: boolean;
  haptics?: boolean;
  sky?: SkyChoice;
}

export const KEY = 'landas.display.v1';
const THEMES: ThemeChoice[] = ['auto', 'light', 'dark', 'night'];
const SKIES: SkyChoice[] = ['sun', 'day', 'night'];
export const DEFAULT: Display = { theme: 'auto', highContrast: false, largerText: false };

/** Older versions saved "off" for both with every other setting; only an "off" with this mark is a person's own. */
export const OWN_ALERTS = 'ownAlerts';

export function stored(): Display {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Partial<Display> & { [OWN_ALERTS]?: boolean }) | null;
    const chosen = (value: unknown) => value === true || (value === false && v?.[OWN_ALERTS] === true);
    return {
      theme: THEMES.includes(v?.theme as ThemeChoice) ? (v!.theme as ThemeChoice) : DEFAULT.theme,
      highContrast: v?.highContrast === true,
      largerText: v?.largerText === true,
      doubleText: v?.doubleText === true,
      ...(chosen(v?.voice) && { voice: v!.voice }),
      ...(chosen(v?.haptics) && { haptics: v!.haptics }),
      ...(SKIES.includes(v?.sky as SkyChoice) && v?.sky !== 'sun' && { sky: v!.sky }),
      ...(typeof v?.movingPictures === 'boolean' && { movingPictures: v.movingPictures }),
    };
  } catch {
    return DEFAULT;
  }
}

export function fromAddress(base: Display): Display {
  const q = new URLSearchParams(globalThis.location?.search ?? '');
  const theme = q.get('theme') as ThemeChoice | null;
  const contrast = q.get('contrast');
  return {
    ...base,
    theme: theme && THEMES.includes(theme) ? theme : base.theme,
    highContrast: contrast === 'high' ? true : contrast === 'normal' ? false : base.highContrast,
  };
}

export function resolveTheme(d: Display, dark: boolean, night: boolean): ResolvedTheme {
  // The map's light override wins: "Night" always shows the night map; "Day" never turns to it on its own.
  if (d.sky === 'night') return 'night';
  if (d.theme === 'auto') return night && d.sky !== 'day' ? 'night' : dark ? 'dark' : 'light';
  if (d.theme === 'night' && d.sky === 'day') return dark ? 'dark' : 'light';
  return d.theme;
}

/** The picture of the map's first view for a light (scripts/build-map-still.mjs draws them). */
export function stillName(d: Display, theme: ResolvedTheme, dusk: boolean): string {
  const light = theme === 'light' && dusk && !d.highContrast && (d.sky ?? 'sun') === 'sun' ? 'dusk' : theme;
  return `/map/start/${light}${d.highContrast ? '-contrast' : ''}`;
}
