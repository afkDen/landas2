// LANDAS pawikan mascot, round 2 (T050): layered-vector 2.5D drawings.
//
// One source of truth for the vector mascot. Every drawing is built from the same layer stack, bottom to top:
//   contact shadow (radial gradient) -> far limbs -> shell skirt -> shell dome (radial gradient, light from the upper
//   left) -> plates (linear gradient) -> shade -> rim light (cool stroke, clipped) -> highlight (soft radial)
//   -> neck and head (radial gradient) -> head highlight -> closed eye (round stroke).
// Only <linearGradient>, <radialGradient> and clipPath. No filters, no raster, no scripts, no external URLs.
//
// Colours come from CSS custom properties (DESIGN.md section 15, the --pw-* 2.5D tokens) with light-theme
// fallbacks, so an inline copy re-themes with the page; `themed(svg, theme)` bakes another theme's fallbacks in.
// Ids are prefixed (`pfx`) so several inline copies can share a page; components pass a unique prefix.
//
// Usage: import { drawings, themed, THEMES } from './pawikan-svg.mjs'

export const THEMES = {
  //        shell hi / base / lo,            plate hi / lo,       skin hi / base / lo,          eye,      rim,      hilite,   hiA,  shadow, shA
  light:    { shellHi: '#4F857E', shell: '#2F5E5C', shellLo: '#1D4240', plateHi: '#7BAAA2', plateLo: '#3F726C',
              skinHi: '#7FAEA6', skin: '#467A74', skinLo: '#2B5652', eye: '#163130', rim: '#BFE3F2', hilite: '#FFFFFF',
              hiA: 0.55, shadow: '#172026', shA: 0.26 },
  dark:     { shellHi: '#86BCB2', shell: '#5A948B', shellLo: '#2F5D57', plateHi: '#97C6BC', plateLo: '#5F978E',
              skinHi: '#A6D3CA', skin: '#76ABA1', skinLo: '#477A72', eye: '#0E1A19', rim: '#7CC7EA', hilite: '#FFFFFF',
              hiA: 0.42, shadow: '#000000', shA: 0.55 },
  lowglare: { shellHi: '#6F9890', shell: '#4C746E', shellLo: '#2C4744', plateHi: '#8DB2AA', plateLo: '#587F78',
              skinHi: '#8AAEA6', skin: '#5F877F', skinLo: '#3A5853', eye: '#0B1311', rim: '#5A9FC0', hilite: '#F2D9A8',
              hiA: 0.32, shadow: '#000000', shA: 0.6 },
};

const L = THEMES.light;
// token name -> light fallback
const TOK = {
  'pw-shell-hi': L.shellHi, 'pw-shell': L.shell, 'pw-shell-lo': L.shellLo, 'pw-plate-hi': L.plateHi,
  'pw-plate-lo': L.plateLo, 'pw-skin-hi': L.skinHi, 'pw-skin': L.skin, 'pw-skin-lo': L.skinLo, 'pw-eye': L.eye,
  'pw-rim': L.rim, 'pw-hilite': L.hilite, 'pw-hilite-a': L.hiA, 'pw-shadow': L.shadow, 'pw-shadow-a': L.shA,
};
const v = (name) => `var(--${name},${TOK[name]})`;

function style() {
  // classes on <stop> and shapes; `s-` stops, `f-` fills
  return `<style>` +
    `.s-sh{stop-color:${v('pw-shell-hi')}}.s-s{stop-color:${v('pw-shell')}}.s-sl{stop-color:${v('pw-shell-lo')}}` +
    `.s-ph{stop-color:${v('pw-plate-hi')}}.s-pl{stop-color:${v('pw-plate-lo')}}` +
    `.s-kh{stop-color:${v('pw-skin-hi')}}.s-k{stop-color:${v('pw-skin')}}.s-kl{stop-color:${v('pw-skin-lo')}}` +
    `.s-h{stop-color:${v('pw-hilite')};stop-opacity:${v('pw-hilite-a')}}.s-h0{stop-color:${v('pw-hilite')};stop-opacity:0}` +
    `.s-d{stop-color:${v('pw-shadow')};stop-opacity:${v('pw-shadow-a')}}.s-d0{stop-color:${v('pw-shadow')};stop-opacity:0}` +
    `.f-sl{fill:${v('pw-shell-lo')}}.f-s{fill:${v('pw-shell')}}.f-k{fill:${v('pw-skin')}}` +
    `.pw-eye{fill:none;stroke:${v('pw-eye')};stroke-width:1.7;stroke-linecap:round}` +
    `.pw-rim{fill:none;stroke:${v('pw-rim')};stroke-width:2;stroke-linecap:round;stroke-opacity:.42}` +
    `</style>`;
}

// Gradient defs. Light comes from the screen's upper left in every drawing (one light direction for the set).
// `lx, ly` move the radial centres for figures drawn in a rotated frame.
function defs(p, { lx = 0.32, ly = 0.22, hx = 0.3, hy = 0.25 } = {}) {
  return `<defs>` +
    `<radialGradient id="${p}d"><stop offset="0" class="s-d"/><stop offset="1" class="s-d0"/></radialGradient>` +
    `<radialGradient id="${p}s" cx="${lx}" cy="${ly}" r=".95"><stop offset="0" class="s-sh"/><stop offset=".55" class="s-s"/><stop offset="1" class="s-sl"/></radialGradient>` +
    `<linearGradient id="${p}p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="s-ph"/><stop offset="1" class="s-pl"/></linearGradient>` +
    `<radialGradient id="${p}k" cx="${hx}" cy="${hy}" r=".9"><stop offset="0" class="s-kh"/><stop offset=".6" class="s-k"/><stop offset="1" class="s-kl"/></radialGradient>` +
    `<radialGradient id="${p}h"><stop offset="0" class="s-h"/><stop offset="1" class="s-h0"/></radialGradient>` +
    `</defs>`;
}

const open = (label, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="${label}"${extra}>`;

// ---------------------------------------------------------------- V1 Pahinga: resting, three-quarter, slightly above
// Same pose as the Blender draft R1. Head to the viewer's right and a little toward them, settled low, eyes closed.
export function pahinga(p = 'pwa') {
  const dome = 'M10.5 58.5C10.5 42 26 30.5 44 30.5C62 30.5 75.5 41.5 76 55.5C76.3 63 62 67.5 44 67.5C26 67.5 10.5 65.5 10.5 58.5Z';
  return open('LANDAS sea turtle resting, eyes closed') + style() + defs(p) +
    `<clipPath id="${p}c"><path d="${dome}"/></clipPath>` +
    // contact shadow, wide and short
    `<ellipse cx="46" cy="73" rx="40" ry="7.5" fill="url(#${p}d)"/>` +
    `<g class="pw-body">` +
    // near rear flipper, small, peeking out at the back
    `<ellipse class="pw-flip-back" cx="12.5" cy="67.5" rx="7.5" ry="3.2" transform="rotate(-14 12.5 67.5)" fill="url(#${p}k)"/>` +
    // near fore-flipper: a long paddle lying on the ground, swept back from under the shell
    `<path class="pw-flip-front" d="M60 60C55 69 41 76 28.5 78.3C23.5 79.2 22 75.8 26 74C37 69.5 46 64.5 51 58Z" fill="url(#${p}k)"/>` +
    // shell skirt (marginal scutes): a darker soft lip
    `<ellipse cx="43" cy="60.5" rx="34" ry="9.8" class="f-s"/>` +
    `<g class="pw-shell">` +
    `<path d="${dome}" fill="url(#${p}s)"/>` +
    `<g clip-path="url(#${p}c)">` +
    // plates: three along the ridge, two on the near flank; low contrast, soft gradient, no outlines
    `<g fill="url(#${p}p)" opacity=".62">` +
    `<ellipse cx="25" cy="42" rx="8.6" ry="5.4" transform="rotate(-16 25 42)"/>` +
    `<ellipse cx="42.5" cy="36.5" rx="9.6" ry="5.4" transform="rotate(-3 42.5 36.5)"/>` +
    `<ellipse cx="60" cy="40" rx="8.4" ry="5" transform="rotate(14 60 40)"/>` +
    `<ellipse cx="32" cy="52.5" rx="9.4" ry="5.8" transform="rotate(-8 32 52.5)"/>` +
    `<ellipse cx="53" cy="52" rx="9.2" ry="5.6" transform="rotate(8 53 52)"/>` +
    `</g>` +
    // rim light along the lower right edge, inside the dome
    `<path class="pw-rim" d="M64 33.5C71 38 75.5 46 75.6 55.5C75.7 60 70 63.5 61 65.6"/>` +
    // the one soft highlight
    `<ellipse cx="30" cy="38" rx="17" ry="9" transform="rotate(-14 30 38)" fill="url(#${p}h)"/>` +
    `</g></g>` +
    // neck and head, a little lowered (resting)
    `<g class="pw-head">` +
    `<ellipse cx="71.5" cy="60" rx="8.5" ry="6.4" fill="url(#${p}k)"/>` +
    `<ellipse cx="81.5" cy="60.5" rx="11.2" ry="9.6" fill="url(#${p}k)"/>` +
    `<ellipse cx="78" cy="56" rx="6" ry="3.4" transform="rotate(-10 78 56)" fill="url(#${p}h)"/>` +
    `<path class="pw-rim" d="M89 54.5C92.3 57 93 61.5 90.5 65.3" style="stroke-width:1.5"/>` +
    `<path class="pw-eye" d="M83.6 58.6q2.9 2.3 5.8 0"/>` +
    `</g></g></svg>`;
}

// ---------------------------------------------------------------- V2 Bato: the pebble, rounder and taller, tucked
export function bato(p = 'pwb') {
  const dome = 'M18 64C18 42 31 27 47 27C63 27 75 41 75 60C75 67 62 70.5 46.5 70.5C31 70.5 18 69.5 18 64Z';
  return open('LANDAS sea turtle resting as a round pebble, eyes closed') + style() + defs(p, { lx: 0.3, ly: 0.2 }) +
    `<clipPath id="${p}c"><path d="${dome}"/></clipPath>` +
    `<ellipse cx="48" cy="75" rx="34" ry="7" fill="url(#${p}d)"/>` +
    `<g class="pw-body">` +
    `<ellipse class="pw-flip-back" cx="21" cy="71" rx="7" ry="3" transform="rotate(-8 21 71)" fill="url(#${p}k)"/>` +
    `<path class="pw-flip-front" d="M57 66C53 72.5 45 76.5 36 77.8C32 78.3 31.2 75.4 34.3 74.2C41 71.6 46.5 68.5 50 64Z" fill="url(#${p}k)"/>` +
    `<ellipse cx="46.5" cy="66" rx="29.5" ry="6.5" class="f-s"/>` +
    `<g class="pw-shell"><path d="${dome}" fill="url(#${p}s)"/>` +
    `<g clip-path="url(#${p}c)">` +
    // the pebble keeps only two very soft plates, almost a texture of light
    `<g fill="url(#${p}p)" opacity=".55">` +
    `<ellipse cx="40" cy="40" rx="11" ry="7" transform="rotate(-12 40 40)"/>` +
    `<ellipse cx="55" cy="52" rx="11" ry="7.5" transform="rotate(10 55 52)"/>` +
    `</g>` +
    `<path class="pw-rim" d="M64 35C71 42 74.6 51 74.5 60.5C74.4 65 70 67.5 62 69"/>` +
    `<ellipse cx="35" cy="36" rx="15" ry="9.5" transform="rotate(-24 35 36)" fill="url(#${p}h)"/>` +
    `</g></g>` +
    `<g class="pw-head">` +
    `<ellipse cx="74" cy="65" rx="10.5" ry="8.6" fill="url(#${p}k)"/>` +
    `<ellipse cx="71" cy="61" rx="5.4" ry="3" transform="rotate(-12 71 61)" fill="url(#${p}h)"/>` +
    `<path class="pw-rim" d="M81.5 60C84.3 62.5 84.8 66.5 82.6 69.6" style="stroke-width:1.4"/>` +
    `<path class="pw-eye" d="M75.6 63.4q2.6 2.1 5.2 0"/>` +
    `</g></g></svg>`;
}

// ---------------------------------------------------------------- V3 Lakad: the app-icon heading, from above
// Seen from above and behind, heading up and to the right (round 1 draft A's angle, C's anatomy). Drawn heading up
// in a local frame, then turned 40 degrees; the light centres are counter-rotated so light stays upper left on screen.
export function lakad(p = 'pwc', { eyes = false, label = 'LANDAS sea turtle seen from above, heading up and to the right' } = {}) {
  const shell = 'M48 26.5C61 26.5 70.5 38 70.5 53C70.5 69 61 81.5 48 81.5C35 81.5 25.5 69 25.5 53C25.5 38 35 26.5 48 26.5Z';
  return open(label) + style() + defs(p, { lx: 0.2, ly: 0.48, hx: 0.22, hy: 0.45 }) +
    `<clipPath id="${p}c"><path d="${shell}"/></clipPath>` +
    `<ellipse cx="50" cy="55" rx="36" ry="33" fill="url(#${p}d)" transform="rotate(40 50 55)"/>` +
    `<g class="pw-body" transform="rotate(40 48 54)">` +
    // four flippers: long paddle fore-flippers swept back, small rear ones
    `<g fill="url(#${p}k)">` +
    `<path class="pw-flip-front" d="M31 38C22 38.5 13.5 44.5 8.6 52.6C7 55.6 10 58 13 56C19 51.8 25.5 49.8 32 49.5Z"/>` +
    `<path class="pw-flip-front" d="M65 38C74 38.5 82.5 44.5 87.4 52.6C89 55.6 86 58 83 56C77 51.8 70.5 49.8 64 49.5Z"/>` +
    `<ellipse class="pw-flip-back" cx="33" cy="79.5" rx="8" ry="4.6" transform="rotate(-40 33 79.5)"/>` +
    `<ellipse class="pw-flip-back" cx="63" cy="79.5" rx="8" ry="4.6" transform="rotate(40 63 79.5)"/>` +
    `</g>` +
    `<ellipse cx="48" cy="54.5" rx="24" ry="28.4" class="f-s"/>` +
    `<g class="pw-head"><ellipse cx="48" cy="26" rx="5.6" ry="5" fill="url(#${p}k)"/>` +
    `<ellipse cx="48" cy="17.5" rx="8.6" ry="9" fill="url(#${p}k)"/>` +
    `<ellipse cx="45" cy="15.5" rx="4.2" ry="3" fill="url(#${p}h)"/>` +
    (eyes ? `<path class="pw-eye" d="M40.6 16.6q1.5 1.9 3.6 1.4M55.4 16.6q-1.5 1.9 -3.6 1.4" style="stroke-width:1.5"/>` : '') +
    `</g>` +
    `<g class="pw-shell"><path d="${shell}" fill="url(#${p}s)"/>` +
    `<g clip-path="url(#${p}c)">` +
    `<g fill="url(#${p}p)" opacity=".6">` +
    `<ellipse cx="48" cy="38" rx="8.5" ry="7"/><ellipse cx="48" cy="54" rx="9" ry="7.5"/><ellipse cx="48" cy="70" rx="8" ry="6.5"/>` +
    `<ellipse cx="34.5" cy="46" rx="6" ry="7.5" transform="rotate(10 34.5 46)"/><ellipse cx="61.5" cy="46" rx="6" ry="7.5" transform="rotate(-10 61.5 46)"/>` +
    `<ellipse cx="34.5" cy="63" rx="6" ry="7.5" transform="rotate(-10 34.5 63)"/><ellipse cx="61.5" cy="63" rx="6" ry="7.5" transform="rotate(10 61.5 63)"/>` +
    `</g>` +
    `<path class="pw-rim" d="M66 37C70 44 71.2 53 70 61C68.5 70 64 77 57.5 80.5"/>` +
    `<ellipse cx="34" cy="48" rx="9" ry="17" fill="url(#${p}h)"/>` +
    `</g></g></g></svg>`;
}

// ---------------------------------------------------------------- 16 px drawing (favicon, notification)
// A documented exception: gradients and plates turn to mud at 16 px, so the small drawing is a two-tone silhouette
// on a 16 grid (shell lighter than body, one light step), same heading as the app icon, no eyes, no plates,
// thicker flippers. It may sit on its own ground plate (favicon) or bare.
export function small16({ plate = true, themable = false } = {}) {
  const body = themable ? 'var(--pawikan,#2F5E5C)' : '#2F5E5C';
  const top = themable ? 'var(--pw-top16,#5E918A)' : '#5E918A';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" role="img" aria-label="LANDAS">` +
    (plate ? `<rect width="16" height="16" rx="3.5" fill="#ECEFE6"/>` : '') +
    `<g transform="rotate(40 8 8.4)">` +
    `<g style="fill:${body}"><ellipse cx="8" cy="2.9" rx="1.9" ry="2"/>` +
    `<path d="M4.6 6.3C3.3 6.4 2.1 7.4 1.4 8.6C1.1 9.2 1.6 9.6 2.2 9.3L4.8 8.3Z"/>` +
    `<path d="M11.4 6.3C12.7 6.4 13.9 7.4 14.6 8.6C14.9 9.2 14.4 9.6 13.8 9.3L11.2 8.3Z"/>` +
    `<ellipse cx="5.4" cy="13.2" rx="1.4" ry=".9" transform="rotate(-40 5.4 13.2)"/><ellipse cx="10.6" cy="13.2" rx="1.4" ry=".9" transform="rotate(40 10.6 13.2)"/>` +
    `<ellipse cx="8" cy="8.9" rx="4.4" ry="5.2"/></g>` +
    `<ellipse cx="7.5" cy="8.4" rx="3.2" ry="4" style="fill:${top}"/>` +
    `</g></svg>`;
}

// Bake another theme's colours into the fallbacks (for <img> use and rasters).
export function themed(svg, theme) {
  const t = THEMES[theme];
  const map = {
    'pw-shell-hi': t.shellHi, 'pw-shell': t.shell, 'pw-shell-lo': t.shellLo, 'pw-plate-hi': t.plateHi,
    'pw-plate-lo': t.plateLo, 'pw-skin-hi': t.skinHi, 'pw-skin': t.skin, 'pw-skin-lo': t.skinLo, 'pw-eye': t.eye,
    'pw-rim': t.rim, 'pw-hilite': t.hilite, 'pw-hilite-a': t.hiA, 'pw-shadow': t.shadow, 'pw-shadow-a': t.shA,
  };
  return svg.replace(/var\(--(pw-[a-z-]+),([^)]+)\)/g, (_, n) => `var(--${n},${map[n]})`);
}

export const drawings = { pahinga, bato, lakad };
