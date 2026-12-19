// icons: the LANDAS icon set, one source of truth (DESIGN.md section 7).
//
// Every icon is drawn once on a 24 x 24 grid (2 px padding, 20 px live area), outline-first, round caps and joins,
// one colour (`currentColor`). The shape language is chunky and rounded so the glyphs sit beside the soft, matte
// pawikan: generous radii (outer corners 3, inner 2), simple silhouettes, at most four strokes of detail.
//
// Three renders come from the same drawing (build-icons.mjs):
//   24   the UI master, stroke 1.75 (DESIGN section 7), used at 20 to 32 px;
//   16   the small master, stroke 2.4 and the parts marked `x16` dropped, used at 16 to 19 px;
//   map  the 16 geometry rasterised as SDF into the MapLibre sprite (tinted in the style).
//
// Fields:
//   id        stable kebab-case id; symbol ids are `i-<id>` (24) and `i16-<id>` (16)
//   group     actions | profiles | layers | hazards | rest | transit | facilities | modes | status | turns
//   name      English accessible name, written to messages/en.json as `app_icon_<id_with_underscores>_aria`
//   master25d true when the icon has a 2.5D brand master (calm places, profiles, reports, modes; 32 px and up),
//             rendered in the round 3 matte pawikan style by build-icon-masters.mjs (rules in icon-masters-def.mjs).
//   map       how the map sprite uses it: 'bare' (street detail, bare glyph), 'plate' (place, glyph on a plate),
//             'hazard' (glyph inside the report triangle). Absent: UI only.
//   parts     SVG elements in the 24 grid. Helpers below; `x16(el)` marks a part dropped at 16 px,
//             `fill(el)` paints a part solid.

const r = (n) => Math.round(n * 100) / 100;

// element helpers --------------------------------------------------------------------------------------------
export const P = (d, extra = '') => `<path d="${d}"${extra}/>`;
export const C = (cx, cy, rr, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${rr}"${extra}/>`;
export const R = (x, y, w, h, rx, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"${extra}/>`;
export const fill = (el) => el.replace(/\/>$/, ' data-f="1"/>');
// solid but still stroked, so its corners round like every outline (polygons)
export const solid = (el) => el.replace(/\/>$/, ' data-f="1" data-fixed="1"/>');
export const x16 = (el) => el.replace(/\/>$/, ' data-x16="1"/>');
export const dot = (cx, cy, rr = 1.25) => fill(C(cx, cy, rr));
// circular arc from angle a0 to a1 (degrees, 0 = right, 90 = down), clockwise
export function arc(cx, cy, rr, a0, a1) {
  const p = (a) => [r(cx + rr * Math.cos((a * Math.PI) / 180)), r(cy + rr * Math.sin((a * Math.PI) / 180))];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  const large = (a1 - a0 + 360) % 360 > 180 ? 1 : 0;
  return `M${x0} ${y0}A${rr} ${rr} 0 ${large} 1 ${x1} ${y1}`;
}

// shared figures -----------------------------------------------------------------------------------------------
// A walking person, simple and rounded: head, body, two legs, one arm. dx shifts it sideways.
const walker = (dx = 0) => [
  dot(11 + dx, 4.6, 2.1),
  P(`M11 ${8.6}L${10 + dx} 14.2`.replace('M11', `M${11 + dx}`)),
  P(`M${10 + dx} 14.2L${7.6 + dx} 20.4M${10 + dx} 14.2L${13 + dx} 20.4`),
];
const bulb = 'M9.2 17.6V16.2C7 15 5.6 12.9 5.6 10.4a6.4 6.4 0 0 1 12.8 0c0 2.5-1.4 4.6-3.6 5.8v1.4Z';
const shortWaves = (y) => `M6.6 ${y}c1.2-1.3 2.4-1.3 3.6 0s2.4 1.3 3.6 0s2.4-1.3 3.6 0`;
const triangle = 'M12 3.6L21.4 19.8H2.6Z';
const waves = (y) => `M3.5 ${y}c1.4-1.5 2.8-1.5 4.2 0s2.8 1.5 4.3 0s2.8-1.5 4.3 0s2.8 1.5 4.2 0`;

export const ICONS = [
  // ---------------------------------------------------------------------------------------------- actions (UI)
  { id: 'search', group: 'actions', name: 'Search', parts: [C(10.5, 10.5, 6.5), P('M15.5 15.5L20 20')] },
  { id: 'locate', group: 'actions', name: 'Show where I am',
    parts: [C(12, 12, 6.8), dot(12, 12, 2.4), P('M12 2.6V5.2M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6')] },
  { id: 'layers', group: 'actions', name: 'Map layers',
    parts: [P('M12 4.2L20.4 8.6L12 13L3.6 8.6Z'), P('M3.6 12.6L12 17L20.4 12.6'), x16(P('M3.6 16.4L12 20.8L20.4 16.4'))] },
  { id: 'share', group: 'actions', name: 'Share',
    parts: [C(6.4, 12, 2.6), C(17.4, 6, 2.6), C(17.4, 18, 2.6), P('M8.7 10.7L15.1 7.3M8.7 13.3L15.1 16.7')] },
  { id: 'call', group: 'actions', name: 'Call',
    parts: [P('M6.2 3.8H9l1.8 4.6L8.6 10a10.5 10.5 0 0 0 5.4 5.4l1.6-2.2l4.6 1.8v2.8a2.4 2.4 0 0 1-2.6 2.4A15 15 0 0 1 3.8 6.4a2.4 2.4 0 0 1 2.4-2.6Z')] },
  { id: 'settings', group: 'actions', name: 'Settings',
    parts: [P('M4 7h3.2M11.8 7H20M4 12h9.2M17.8 12H20M4 17h5.2M13.8 17H20'), C(9.5, 7, 2.3), C(15.5, 12, 2.3), C(11.5, 17, 2.3)] },
  { id: 'close', group: 'actions', name: 'Close', parts: [P('M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5')] },
  { id: 'back', group: 'actions', name: 'Back', parts: [P('M14.8 5L8 12L14.8 19')] },
  { id: 'download', group: 'actions', name: 'Save for use offline',
    parts: [P('M12 4V14.6'), P('M7.6 10.4L12 14.8L16.4 10.4'), P('M5 19.6H19')] },
  { id: 'report', group: 'actions', name: 'Report a barrier',
    parts: [P('M6 20.6V4'), P('M6 4.6h9.6a1 1 0 0 1 .8 1.6L14.2 9l2.2 2.8a1 1 0 0 1-.8 1.6H6')] },
  { id: 'save', group: 'actions', name: 'Save place',
    parts: [P('M8 3.8h8a2 2 0 0 1 2 2V20l-6-4.2L6 20V5.8a2 2 0 0 1 2-2Z')] },
  { id: 'voice', group: 'actions', name: 'Voice guidance',
    parts: [P('M4 9.6h2.8L11.6 5.6v12.8L6.8 14.4H4Z'), P('M15.4 9.2a4 4 0 0 1 0 5.6'), x16(P('M18 6.6a7.6 7.6 0 0 1 0 10.8'))] },
  { id: 'pocket', group: 'actions', name: 'Pocket mode',
    parts: [P('M7.4 13.2V5.4A2.4 2.4 0 0 1 9.8 3h4.4a2.4 2.4 0 0 1 2.4 2.4v7.8'), x16(P('M10.8 6h2.4')), P('M4 11.4c2.6 1.6 5.2 2.4 8 2.4s5.4-.8 8-2.4v5a4.4 4.4 0 0 1-4.4 4.4H8.4A4.4 4.4 0 0 1 4 16.4Z')] },
  { id: 'camera', group: 'actions', name: 'Add a photo',
    parts: [P('M5.6 7.4h2.2l1.6-2.6h5.2l1.6 2.6h2.2a2.6 2.6 0 0 1 2.6 2.6v7.6a2.6 2.6 0 0 1-2.6 2.6H5.6A2.6 2.6 0 0 1 3 17.6V10a2.6 2.6 0 0 1 2.6-2.6Z'), C(12, 13.6, 3.4)] },
  { id: 'info', group: 'actions', name: 'More info', parts: [C(12, 12, 8.6), P('M12 11.2V16.4'), dot(12, 8, 1.3)] },
  { id: 'home', group: 'actions', name: 'Map home',
    parts: [P('M3.8 11L12 4.2L20.2 11'), P('M6 9.4V18a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9.4'), x16(P('M10.2 20v-4.4h3.6V20'))] },
  { id: 'place', group: 'actions', name: 'Place',
    parts: [P('M12 21s-6.8-6-6.8-11.2a6.8 6.8 0 0 1 13.6 0C18.8 15 12 21 12 21Z'), C(12, 9.8, 2.4)] },
  { id: 'navigate', group: 'actions', name: 'Start walking', parts: [P('M12 3.6L19 19.8L12 16.2L5 19.8Z')] },

  // ---------------------------------------------------------------------------------------------- profiles
  { id: 'profile-wheelchair', group: 'profiles', name: 'Wheelchair and stroller', master25d: true,
    parts: [dot(11.6, 4.4, 2.1), P('M11.6 8.4V13.4H16.4L18.8 19.4'), x16(P('M11.6 10.6H15.4')), P(arc(10.2, 15.6, 5, 0, 280))] },
  { id: 'profile-cane', group: 'profiles', name: 'Cane and senior', master25d: true,
    parts: [dot(9.6, 4.4, 2.1), P('M9.6 8.4L9 14.2L7 20.4M9 14.2L11.4 20.4'), P('M9.4 10.2L13.6 12.4'), P('M16.4 20.4V13a1.6 1.6 0 0 0-3.2 0')] },
  { id: 'profile-low-vision', group: 'profiles', name: 'Blind and low vision', master25d: true,
    parts: [dot(8.6, 4.4, 2.1), P('M8.6 8.4L9.6 14.2L7.4 20.4M9.6 14.2L12.6 20.4'), P('M9 10.6L13 12.4'), P('M13 12.4L19.6 20.4')] },
  { id: 'profile-ligtas-night', group: 'profiles', name: 'Ligtas night walking', master25d: true,
    parts: [...walker(-2.5), P('M20.4 7.4a3.8 3.8 0 1 1-4.2-4.2a3 3 0 0 0 4.2 4.2Z')] },
  { id: 'profile-standard', group: 'profiles', name: 'Standard walking', master25d: true,
    parts: [...walker(1), P('M11.8 10.4L15.4 12.6M11.6 10.6L8.4 12.8')] },

  // ---------------------------------------------------------------------------------------------- map layers
  { id: 'layer-street-details', group: 'layers', name: 'Street details',
    parts: [P('M4.6 20C6 13 18 11 19.4 4'), dot(5.2, 6.2, 1.6), dot(18.8, 17.8, 1.6)] },
  { id: 'layer-lit-streets', group: 'layers', name: 'Lit streets',
    parts: [P(bulb), P('M9.8 20.8h4.4'), x16(P('M12 8.4v3.4'))] },
  { id: 'layer-flood-areas', group: 'layers', name: 'Flood areas',
    parts: [R(3.6, 3.6, 16.8, 16.8, 3.4), P(shortWaves(10.4)), P(shortWaves(15.2))] },

  // ---------------------------------------------------------------------------------------------- hazards
  { id: 'hazard-blocked-sidewalk', group: 'hazards', name: 'Blocked sidewalk', master25d: true, map: 'hazard',
    parts: [R(4.4, 7.4, 15.2, 5.2, 2.2), P('M7.6 12.6L6.2 19.6M16.4 12.6L17.8 19.6'), x16(P('M10.6 8.4L8.6 11.6M15.4 8.4L13.4 11.6')), x16(P('M3.6 19.6H20.4'))] },
  { id: 'hazard-broken-surface', group: 'hazards', name: 'Broken surface', master25d: true, map: 'hazard',
    parts: [P('M3.6 18.4H10.2M13.8 15.6H20.4'), P('M12.6 4.4L10.4 8.6L13.4 11L11.4 15.2')] },
  { id: 'hazard-flooding', group: 'hazards', name: 'Flooding', master25d: true, map: 'hazard',
    parts: [P(waves(14.4)), P(waves(19.2)), P('M12 3.8v6.4'), x16(P('M12 6.4h2.6'))] },
  { id: 'hazard-no-curb-ramp', group: 'hazards', name: 'No curb ramp', master25d: true, map: 'hazard',
    parts: [P('M3.6 19H10V12.4H20.4'), P('M14.4 4.4l4 4M18.4 4.4l-4 4')] },
  // a traffic cone: closed body with a flat top on a base slab (the open peak with one bar read as the letter A)
  { id: 'hazard-construction', group: 'hazards', name: 'Construction', master25d: true, map: 'hazard',
    parts: [P('M10.8 4.4h2.4l3.4 12.8H7.4Z'), R(4.6, 17.2, 14.8, 3, 1.5), x16(P('M10 11.4h4'))] },
  { id: 'hazard-light-out', group: 'hazards', name: 'Street light out', master25d: true, map: 'hazard',
    parts: [P(bulb), P('M9.8 20.8h4.4'), P('M4.2 4.2L19.8 19.8')] },

  // ---------------------------------------------------------------------------------------------- rest stops
  { id: 'bench', group: 'rest', name: 'Bench', master25d: true, map: 'plate',
    parts: [R(5, 3.8, 14, 4.6, 2), P('M3.8 12.6H20.2'), P('M6.6 12.6V19M17.4 12.6V19')] },
  { id: 'shade', group: 'rest', name: 'Shade', master25d: true, map: 'plate',
    parts: [P('M8 15.2a3.7 3.7 0 0 1-1.3-7.1a5.4 5.4 0 0 1 10.6 0a3.7 3.7 0 0 1-1.3 7.1Z'), P('M12 15.2V20.4'), x16(P('M12 18l-2.2-2.2')), P('M5.6 20.4H18.4')] },
  { id: 'water', group: 'rest', name: 'Drinking water', master25d: true, map: 'plate',
    parts: [P('M12 3.6S6.2 9.8 6.2 14a5.8 5.8 0 0 0 11.6 0C17.8 9.8 12 3.6 12 3.6Z'), x16(P('M9.4 14.4a2.6 2.6 0 0 0 2.6 2.6'))] },
  { id: 'toilet', group: 'rest', name: 'Toilet', master25d: true, map: 'plate',
    parts: [R(5, 3.8, 5.4, 7.2, 1.6), P('M5 11H19c0 3.4-2.4 5.6-5.6 5.8L14.4 20.4H8.6L9.4 16.4C6.6 15.6 5 13.6 5 11Z')] },
  { id: 'shelter', group: 'rest', name: 'Rain shelter', master25d: true, map: 'plate',
    parts: [P('M3.4 10.2L12 4.6L20.6 10.2Z'), P('M6.2 10.2V20M17.8 10.2V20'), x16(P('M9.6 14v2.4M14.4 14v2.4'))] },

  // ---------------------------------------------------------------------------------------------- transit
  // The jeepney is an original, generic side silhouette (long body, flat roof rail, short hood), not any brand.
  { id: 'jeepney', group: 'transit', name: 'Jeepney stop', map: 'plate',
    parts: [P('M3.6 5.6H15'), P('M3.4 16V9.4a1.8 1.8 0 0 1 1.8-1.8h10.2l2.4 3.4h1.4a1.6 1.6 0 0 1 1.6 1.6V16Z'), x16(P('M6.2 11h6.6')), dot(7.4, 17, 2), dot(16.8, 17, 2)] },
  { id: 'bus', group: 'transit', name: 'Bus stop', map: 'plate',
    parts: [R(5, 3.4, 14, 14.8, 3), P('M5 10.4H19'), P('M8.2 18.2V20.6M15.8 18.2V20.6'), x16(dot(8.6, 14.4, 1.1)), x16(dot(15.4, 14.4, 1.1))] },
  { id: 'rail', group: 'transit', name: 'Train', map: 'plate',
    parts: [P('M10 3.4h4a4.4 4.4 0 0 1 4.4 4.4v6a3 3 0 0 1-3 3H8.6a3 3 0 0 1-3-3v-6A4.4 4.4 0 0 1 10 3.4Z'), P('M5.6 9.8H18.4'), P('M8.8 17L6.8 20.6M15.2 17L17.2 20.6'), x16(dot(12, 13.4, 1.2))] },
  { id: 'station', group: 'transit', name: 'Train station', map: 'plate',
    parts: [P('M3.2 9.6L12 4.2L20.8 9.6'), R(8.4, 10.8, 7.2, 6.6, 2.2), P('M3.6 20.2H20.4'), x16(P('M8.4 13.8h7.2'))] },

  // ---------------------------------------------------------------------------------------------- facilities
  { id: 'elevator', group: 'facilities', name: 'Elevator', map: 'plate',
    parts: [R(4.2, 3.4, 15.6, 17.2, 3.2), solid(P('M9.8 9.8L12 7.4L14.2 9.8Z')), solid(P('M9.8 14.2L12 16.6L14.2 14.2Z'))] },
  { id: 'escalator', group: 'facilities', name: 'Escalator', map: 'plate',
    parts: [P('M3.4 19.4H7.6L16.4 8.2H20.6'), P('M3.4 14.8H5.8L14.6 3.6H17'), x16(P('M18.6 13.6v6M16 16.2l2.6-2.6l2.6 2.6'))] },
  { id: 'ramp', group: 'facilities', name: 'Ramp', map: 'plate', parts: [P('M3.6 19.4H20.4V9.6Z')] },
  { id: 'curb-high', group: 'facilities', name: 'High curb', map: 'bare', parts: [P('M3.6 18.6H11V9.4H20.4'), x16(P('M3.6 14.6h3.6'))] },
  { id: 'curb-ramp', group: 'facilities', name: 'Curb ramp', map: 'bare', parts: [P('M3.6 18.6H7.4L14.2 10.4H20.4'), x16(P('M3.6 14.2h2'))] },
  { id: 'steps', group: 'facilities', name: 'Steps', map: 'bare', parts: [P('M3.6 20.2H8.2V15.2H13V10.2H17.8V5.2H20.4')] },
  { id: 'crossing', group: 'facilities', name: 'Marked crossing', map: 'bare', parts: [P('M5.6 5.2V18.8M10 5.2V18.8M14.4 5.2V18.8M18.8 5.2V18.8')] },
  { id: 'crossing-signal', group: 'facilities', name: 'Crossing with lights', map: 'bare',
    parts: [R(7, 2.8, 10, 18.4, 3.6), dot(12, 8, 2.1), C(12, 15.8, 2.1)] },
  { id: 'crossing-unmarked', group: 'facilities', name: 'Crossing without markings', map: 'bare',
    parts: [P('M3.6 5.4H20.4M3.6 18.6H20.4'), dot(12, 9, 1.4), dot(12, 12, 1.4), dot(12, 15, 1.4)] },
  { id: 'tactile-paving', group: 'facilities', name: 'Tactile paving', map: 'bare',
    parts: [R(3.8, 3.8, 16.4, 16.4, 3.4), dot(9, 9, 1.7), dot(15, 9, 1.7), dot(9, 15, 1.7), dot(15, 15, 1.7)] },

  // ---------------------------------------------------------------------------------------------- modes
  { id: 'mode-night', group: 'modes', name: 'Night mode', master25d: true,
    parts: [P('M19.4 14.6A8 8 0 1 1 9.4 4.6a6.4 6.4 0 0 0 10 10Z')] },
  { id: 'mode-rain', group: 'modes', name: 'Rain mode', master25d: true,
    parts: [P('M7.4 14.4a3.8 3.8 0 0 1-.4-7.6a5.4 5.4 0 0 1 10.4 1.4a3.1 3.1 0 0 1-.2 6.2Z'), P('M8.4 17.6L7.4 20M12.4 17.6L11.4 20M16.4 17.6L15.4 20')] },
  { id: 'mode-flood', group: 'modes', name: 'Flood mode', master25d: true,
    parts: [P('M12 11V3.6M9 6.4L12 3.4L15 6.4'), P(waves(15)), x16(P(waves(19.8)))] },

  // ---------------------------------------------------------------------------------------------- status (Habi states)
  // Shape carries the state as well as colour (DESIGN section 3): circle = fits, square = blocked, dashed circle = unknown.
  { id: 'state-ok', group: 'status', name: 'Fits you', parts: [C(12, 12, 8.6), P('M8.2 12.4L10.9 15L15.8 9.4')] },
  { id: 'state-problem', group: 'status', name: 'Blocked for you', parts: [R(3.8, 3.8, 16.4, 16.4, 4), P('M8.2 12H15.8')] },
  { id: 'state-unknown', group: 'status', name: 'Not checked yet',
    parts: [C(12, 12, 8.6, ' stroke-dasharray="3.2 2.2"'), P('M9.8 9.6a2.3 2.3 0 1 1 3.4 2c-.8.4-1.2 1-1.2 1.8v.4'), dot(12, 16.8, 1.25)] },
  { id: 'checked-partly', group: 'status', name: 'Partly checked', parts: [C(12, 12, 8.6), fill(P('M12 3.4a8.6 8.6 0 0 1 0 17.2Z'))] },
  { id: 'report-open', group: 'status', name: 'Problem reported', parts: [P(triangle), P('M12 9.4v4.4'), dot(12, 16.6, 1.25)] },
  // filled triangle with the mark knocked out (even-odd); the fixed 2 px stroke rounds the corners and is allowed for
  // in the hole sizes, so it stays 2 px at 16 too
  { id: 'report-confirmed', group: 'status', name: 'Problem confirmed',
    parts: [fill(P(`${triangle}M12 7.9a2 2 0 0 1 2 2v3.8a2 2 0 0 1-4 0V9.9a2 2 0 0 1 2-2ZM9.95 16.7a2.05 2.05 0 1 0 4.1 0a2.05 2.05 0 1 0-4.1 0Z`, ' fill-rule="evenodd" stroke="currentColor" stroke-width="2" data-fixed="1"'))] },

  // ---------------------------------------------------------------------------------------------- turns (guidance)
  { id: 'turn-left', group: 'turns', name: 'Turn left', parts: [P('M16 20.4V12.4a3.4 3.4 0 0 0-3.4-3.4H5'), P('M9 5L5 9L9 13')] },
  { id: 'turn-right', group: 'turns', name: 'Turn right', parts: [P('M8 20.4V12.4A3.4 3.4 0 0 1 11.4 9H19'), P('M15 5L19 9L15 13')] },
  { id: 'turn-slight-left', group: 'turns', name: 'Keep left', parts: [P('M15 20.4V15.4L7.4 7.8'), P('M7 13V7.4h5.6')] },
  { id: 'turn-slight-right', group: 'turns', name: 'Keep right', parts: [P('M9 20.4V15.4L16.6 7.8'), P('M17 13V7.4h-5.6')] },
  { id: 'straight', group: 'turns', name: 'Go straight', parts: [P('M12 20.4V4.4'), P('M7.4 9L12 4.4L16.6 9')] },
  { id: 'u-turn', group: 'turns', name: 'Turn around', parts: [P('M8 20.4V10a4 4 0 0 1 8 0v7.6'), P('M12.4 14.2L16 17.8L19.6 14.2')] },
  { id: 'arrive', group: 'turns', name: 'You have arrived', parts: [C(12, 12, 8.2), dot(12, 12, 3.4)] },
];

// Map-only shapes (the place plate, the plate badges, the report triangles, the line chevron) are drawn in
// build-icons.mjs beside the sprite code, because they exist only as SDF images.
