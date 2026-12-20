import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

/**
 * Colour contrast of the design tokens in every theme (DESIGN.md R2, WCAG 2.2 AA): text pairs at 4.5:1, icons,
 * control edges and map lines that carry meaning at 3:1. Reads tokens.css itself, so a token edit that breaks a pair
 * fails here before any screen ships.
 */
const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

function block(theme: 'light' | 'dark' | 'night'): Record<string, string> {
  const re = theme === 'light' ? /:root,\[data-theme="light"\]\{([^}]*)\}/ : new RegExp(`\\n\\[data-theme="${theme}"\\]\\{([^}]*)\\}`);
  const body = re.exec(css)?.[1] ?? '';
  return Object.fromEntries([...body.matchAll(/--([a-z0-9-]+):([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}
function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background, minimum ratio] */
const TEXT: Array<[string, string]> = [
  ['ink', 'canvas'], ['ink', 'panel'], ['ink', 'card'], ['ink', 'hover'], ['ink', 'nav-bg'],
  ['ink-2', 'canvas'], ['ink-2', 'panel'], ['ink-2', 'card'], ['ink-2', 'hover'], ['ink-2', 'nav-bg'],
  ['ink', 'tayum-soft'], ['ink-2', 'tayum-soft'], ['ink', 'nav-active'], ['ink', 'jade-soft'], ['ink-2', 'jade-soft'],
  ['ink', 'luyang-soft'], ['on-jade', 'jade'], ['on-tayum', 'tayum'], ['tayum', 'card'], ['tayum', 'panel'],
  ['tayum', 'canvas'], ['jade', 'card'], ['ink', 'surface-2'],
];
const NON_TEXT: Array<[string, string]> = [
  ['tayum', 'nav-active'], ['jade', 'jade-soft'], ['tayum', 'tayum-soft'], ['line-strong', 'card'],
  ['map-walk-edge', 'map-land'], ['map-zebra', 'map-zebra-ground'], ['blocked', 'map-land'], ['map-fit-walk', 'map-land'],
  ['map-tactile', 'map-land'], ['map-steps', 'map-land'], ['map-oneway', 'map-asphalt'], ['map-label', 'map-land'],
  // Map pins (src/map/pins.ts): the stop circle, the rest-stop square and the station ring against the ground they sit on.
  ['tayum', 'map-land'], ['tayum', 'map-road'], ['tayum', 'map-bldg'], ['jade', 'map-land'], ['jade', 'map-road'],
  ['jade', 'map-bldg'], ['ink', 'map-land'], ['ink', 'map-road'], ['ink', 'map-bldg'],
];

describe.each(['light', 'dark', 'night'] as const)('the %s theme', (theme) => {
  const t = block(theme);
  test('defines every round 2 surface, brand and map token', () => {
    for (const name of ['canvas', 'panel', 'card', 'card-line', 'hover', 'nav-bg', 'nav-active', 'jade', 'jade-soft', 'on-jade',
      'map-land', 'map-bldg', 'map-road', 'map-asphalt', 'map-walk', 'map-walk-edge', 'map-zebra', 'map-zebra-ground',
      'map-oneway', 'map-cover', 'map-tactile', 'map-steps', 'map-fit-walk', 'map-sky']) expect(t[name], name).toBeTruthy();
  });
  test.each(TEXT)('text --%s on --%s reaches 4.5:1', (fg, bg) => {
    expect(contrast(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5);
  });
  test.each(NON_TEXT)('--%s against --%s reaches 3:1', (fg, bg) => {
    expect(contrast(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(3);
  });
});
