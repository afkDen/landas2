// LANDAS line icons: every interface icon and map symbol of the app, drawn for the kubai-line
// engine in this folder (kit.mjs and its helpers). The drawings are original to LANDAS.
//
// Grid 24, outlines placed by their outer edge (g.box, g.ring), free lines by their centre line
// (g.seg, g.pl, g.arc), so an icon keeps its size at every stroke. g.s is the stroke, g.h half
// of it. Each icon states its parts before it is drawn:
//   plan     which part says what the icon is (primary), which helps (secondary), which is a
//            mark on it (detail)
//   weights  the share of ink each role is meant to take; check.mjs measures it
//   allow    a check result that is intended, with the reason
// The app uses the icons as static SVG (no hover motion), so no icon carries fx.
import { geo, shell, line, solid, slash, badge, counterOf } from './kit.mjs';
import { n, P, S, D, fillet } from './parts.mjs';
import { tidy } from './tidy.mjs';

const RAD = Math.PI / 180;
const at = (cx, cy, r, a) => [cx + r * Math.cos(a * RAD), cy + r * Math.sin(a * RAD)];
const pt = ([x, y]) => `${n(x)} ${n(y)}`;

/** An open polyline (centre line) whose inner corners are rounded with radius r (one value or one per corner). */
function rpl(pts, r) {
  let d = `M${pt(pts[0])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const R = Array.isArray(r) ? r[i - 1] : r;
    if (!R) { d += `L${pt(pts[i])}`; continue; }
    const f = fillet(pts[i - 1], pts[i], pts[i + 1], R);
    d += `L${pt(f.p0)}${f.arc}`;
  }
  return d + `L${pt(pts[pts.length - 1])}`;
}

/** An arrow head (centre line) with its tip at x, y pointing at deg (0 right, 90 down); wings of length L at 45°. */
function head(g, x, y, deg, L = 5.5) {
  const a = at(x, y, L, deg + 180 - 45), b = at(x, y, L, deg + 180 + 45);
  return g.pl([a, [x, y], b]);
}

/** A map pin by its outer edge: round top of radius R about (cx, cy), tip at y = tip. */
function pinPath(g, cx, cy, R, tip) {
  const r = R - g.h, T = tip - g.h * 1.4, dT = T - cy, b = Math.acos(r / dT);
  const L = [cx - r * Math.sin(b), cy + r * Math.cos(b)], Rt = [cx + r * Math.sin(b), cy + r * Math.cos(b)];
  return `M${pt(L)}A${n(r)} ${n(r)} 0 1 1 ${pt(Rt)}L${n(cx)} ${n(T)}Z`;
}

/** A drop of water by its outer edge: round bottom of radius R about (cx, cy), point at y = top. */
function dropPath(g, cx, cy, R, top) {
  const r = R - g.h, T = top + g.h * 1.4, dT = cy - T, b = Math.acos(r / dT);
  const L = [cx - r * Math.sin(b), cy - r * Math.cos(b)], Rt = [cx + r * Math.sin(b), cy - r * Math.cos(b)];
  return `M${n(cx)} ${n(T)}L${pt(Rt)}A${n(r)} ${n(r)} 0 1 1 ${pt(L)}Z`;
}

/** A gentle wave (centre line) from x0 to x1 at height y, with crests of height a, period p. */
function wave(x0, x1, y, a = 1.25, p = 6) {
  let d = `M${n(x0)} ${n(y)}`;
  const k = p / 4;
  for (let x = x0, i = 0; x < x1 - 0.01; x += p / 2, i++) {
    const s = i % 2 ? a : -a, x2 = Math.min(x + p / 2, x1);
    d += `C${n(x + k * 0.6)} ${n(y + s)} ${n(x2 - k * 0.6)} ${n(y + s)} ${n(x2)} ${n(y)}`;
  }
  return d;
}

/** A crescent moon by its outer edge: disc (cx, cy, R) less a disc offset by (dx, dy) with radius Rc. */
function moonPath(g, cx, cy, R, dx, dy, Rc) {
  const r = R - g.h, rc = Rc + g.h, ox = cx + dx, oy = cy + dy, d = Math.hypot(dx, dy);
  const a = (r * r - rc * rc + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, r * r - a * a));
  const ux = dx / d, uy = dy / d, mx = cx + ux * a, my = cy + uy * a;
  const p1 = [mx - uy * hh, my + ux * hh], p2 = [mx + uy * hh, my - ux * hh];
  return `M${pt(p1)}A${n(r)} ${n(r)} 0 1 1 ${pt(p2)}A${n(rc)} ${n(rc)} 0 0 0 ${pt(p1)}Z`;
}

/** A dashed ring: k arcs about (cx, cy) of centre-line radius r, the gaps g degrees wide. */
function dashRing(cx, cy, r, k, gapDeg, start = -90) {
  const step = 360 / k;
  let d = '';
  for (let i = 0; i < k; i++) {
    const a0 = start + i * step + gapDeg / 2, a1 = start + (i + 1) * step - gapDeg / 2;
    d += `M${pt(at(cx, cy, r, a0))}A${n(r)} ${n(r)} 0 0 1 ${pt(at(cx, cy, r, a1))}`;
  }
  return d;
}

/** A gear by its outer edge: k teeth with flat tops on a ring, about (12, 12). */
function gearPath(g, k = 8, Ro = 10.75, Rr = 8.25) {
  const rt = Ro - g.h, rr = Rr - g.h, step = 360 / k, top = step * 0.2, root = step * 0.3, pts = [], rad = [];
  for (let i = 0; i < k; i++) {
    const c = -90 + i * step;
    pts.push(at(12, 12, rr, c - root), at(12, 12, rt, c - top), at(12, 12, rt, c + top), at(12, 12, rr, c + root));
    rad.push(1, 0.75, 0.75, 1);
  }
  return g.polygon(pts, rad);
}

/** A person walking (head and limbs) about the point (x, y) for the neck; k scales. */
function walker(g, x, y, k = 1) {
  const p = (dx, dy) => [x + dx * k, y + dy * k];
  return {
    head: g.dot(...p(1.2, -3.5), 1.7 * k),
    body: rpl([p(0, 0), p(-1.2, 6.5)], 0) + rpl([p(-1.2, 6.5), p(-4, 13)], 0) + rpl([p(-1.2, 6.5), p(1.4, 9.5), p(2.2, 13)], 1.2 * k),
    arms: rpl([p(-3.4, 4.6), p(-0.2, 1.4), p(3.4, 4.4)], 1 * k)
  };
}

// ------------------------------------------------------------------------------------------------
const CORE = {
  // ---------------------------------------------------------------------------- actions
  search: {
    label: 'Search', key: 'square',
    plan: 'primary: the lens ring; secondary: the handle at 45°',
    weights: { [P]: 0.82, [S]: 0.18 }, light: [],
    draw(g) {
      const R = 8.75, c = 2 + R, k = (R - g.h) * Math.SQRT1_2;
      return [shell(g.ring(c, c, R), { n: 'lens', role: P }), line(g.seg(c + k, c + k, 22 - g.h, 22 - g.h), { n: 'handle', role: S })];
    }
  },
  locate: {
    label: 'Show where I am', key: 'circle',
    plan: 'primary: the ring; secondary: four ticks reaching out; detail: the dot in the middle',
    weights: { [P]: 0.55, [S]: 0.25, [D]: 0.2 },
    draw(g) {
      const R = 8.25, e = 1.25 + g.h, j = 12 - (R - g.h);
      return [
        shell(g.ring(12, 12, R), { n: 'ring', role: P }),
        line(g.seg(12, e, 12, j) + g.seg(12, 24 - j, 12, 24 - e) + g.seg(e, 12, j, 12) + g.seg(24 - j, 12, 24 - e, 12), { n: 'ticks', role: S }),
        solid(g.dot(12, 12, 1.5), { n: 'dot', role: D, on: 'ring' })
      ];
    }
  },
  layers: {
    label: 'Map layers', key: 'square',
    plan: 'primary: the top sheet, a flat diamond; secondary: the edge of the sheet below',
    weights: { [P]: 0.62, [S]: 0.38 },
    draw(g) {
      const { h } = g, top = 1.45 + h, x0 = 2 + h, x1 = 22 - h, d = 5.25, bot = 22.55 - h - d, mid = (top + bot) / 2;
      return [
        shell(g.polygon([[12, top], [x1, mid], [12, bot], [x0, mid]], [1.75, 1.5, 1.75, 1.5]), { n: 'top', role: P }),
        line(rpl([[x0, mid + d], [12, bot + d], [x1, mid + d]], 1.75), { n: 'under', role: S })
      ];
    }
  },
  share: {
    label: 'Share', key: 'portrait',
    plan: 'primary: the arrow leaving the box (symbol); secondary: the box, open where the arrow leaves',
    weights: { [P]: 0.34, [S]: 0.66 }, light: ['arrow', 'tip'], anchor: 'base',
    draw(g) {
      const { h } = g;
      return [
        shell(g.box(3, 8, 18, 15, 4.25), { n: 'box', role: S }),
        line(g.seg(12, 1 + h, 12, 14.5), { n: 'arrow', role: P, part: 'arrow', gap: true }),
        line(head(g, 12, 1 + h, 270, 5), { n: 'tip', role: P, part: 'arrow', gap: true })
      ];
    }
  },
  call: {
    label: 'Call', key: 'live',
    plan: 'primary: the handset, one closed shape: ear and mouth pads joined by a curved grip',
    weights: { [P]: 1 },
    draw(g) {
      const { h } = g, c = [21.5, 2.5], Ro = 18.6 - h, Ri = 12.6 + h;
      const o1 = at(...c, Ro, 168), o2 = at(...c, Ro, 102), i1 = at(...c, Ri, 158), i2 = at(...c, Ri, 112);
      const path = `M${pt(o1)}L${n(o1[0] + 0.1)} ${n(5.2)}` +
        `A3 3 0 0 1 ${n(o1[0] + 3)} ${n(2.2 + h)}L${n(7.4)} ${n(2.2 + h)}A1.6 1.6 0 0 1 ${n(8.9)} ${n(3.3)}` +
        `L${pt(i1)}A${n(Ri)} ${n(Ri)} 0 0 0 ${pt(i2)}` +
        `L${n(20.7)} ${n(15.1)}A1.6 1.6 0 0 1 ${n(21.8 - h)} ${n(16.6)}L${n(21.8 - h)} ${n(18.8)}A3 3 0 0 1 ${n(18.8)} ${n(21.8 - h)}` +
        `L${pt(o2)}A${n(Ro)} ${n(Ro)} 0 0 1 ${pt(o1)}Z`;
      return [shell(path, { n: 'handset', role: P })];
    },
    allow: { keyline: 'the handset lies on the diagonal; its pads, not its box, reach the edge', pixel: 'the pads are square to the diagonal, not to the grid', size: 'a handset on the diagonal leaves the opposite corners open' }
  },
  settings: {
    label: 'Settings', key: 'circle',
    plan: 'primary: the gear, eight flat-topped teeth; detail: the hole',
    weights: { [P]: 0.84, [D]: 0.16 },
    draw(g) { return [shell(gearPath(g), { n: 'gear', role: P }), shell(g.ring(12, 12, 3.75 - (g.s - 2) * 0.4), { n: 'hole', role: D, on: 'gear' })]; }
  },
  close: {
    label: 'Close', key: 'square',
    plan: 'primary: the cross',
    weights: { [P]: 1 },
    draw(g) { const k = 7.9 - g.h; return [line(g.seg(12 - k, 12 - k, 12 + k, 12 + k) + g.seg(12 + k, 12 - k, 12 - k, 12 + k), { n: 'x', role: P })]; },
    allow: { keyline: 'two diagonals look larger than a box of the same width; the cross spans about 16', size: 'a cross is two lines; its hull stays a diamond' }
  },
  back: {
    label: 'Back', key: 'square', fit: 'x',
    plan: 'primary: the arrow pointing left (shaft and head)',
    weights: { [P]: 1 },
    draw(g) { const { h } = g; return [line(g.seg(2 + h, 12, 22 - h, 12) + head(g, 2 + h, 12, 180), { n: 'arrow', role: P })]; },
    allow: { size: 'an arrow is one line and a head; its hull is a thin triangle', optical: 'the head carries the weight; centring it would leave the shaft short of the edge' }
  },
  'chevron-right': {
    label: 'Open', key: 'square',
    plan: 'primary: a chevron pointing right',
    weights: { [P]: 1 },
    draw(g) { return [line(head(g, 16 + g.h * 0.4, 12, 0, 9.2), { n: 'chev', role: P })]; },
    allow: { keyline: 'a chevron is narrow by nature; it keeps the height of the arrows', size: 'one bent line', optical: 'centred on its own bend, as a row trailing mark' }
  },
  download: {
    label: 'Save for use offline', key: 'square',
    plan: 'primary: the arrow down (symbol); secondary: the open tray it lands in',
    weights: { [P]: 0.38, [S]: 0.62 }, light: ['arrow'], anchor: 'base',
    draw(g) {
      const { h } = g, c = 4 - h, x0 = 2 + h, x1 = 22 - h, yb = 22 - h, y0 = 14;
      return [
        line(`M${n(x0)} ${n(y0)}V${n(yb - c)}A${n(c)} ${n(c)} 0 0 0 ${n(x0 + c)} ${n(yb)}H${n(x1 - c)}A${n(c)} ${n(c)} 0 0 0 ${n(x1)} ${n(yb - c)}V${n(y0)}`, { n: 'tray', role: S }),
        line(g.seg(12, 2 + h, 12, 15) + head(g, 12, 15, 90, 5), { n: 'arrow', role: P })
      ];
    },
    area: (g) => [{ n: 'tray', d: g.rr(2 + g.h, 14, 20 - g.s, 8 - g.h, [0, 0, 4 - g.h, 4 - g.h]) }]
  },
  report: {
    label: 'Report a barrier', key: 'live', fit: 'x',
    plan: 'primary: the warning triangle; detail: the exclamation mark',
    weights: { [P]: 0.84, [D]: 0.16 },
    draw(g, ctx) { return triangleMark(g, ctx); },
    allow: { optical: 'a triangle stands on its base: its weight sits low, its tip reaches the top' }
  },
  save: {
    label: 'Save place', key: 'portrait', fit: 'y',
    plan: 'primary: the bookmark ribbon with a notch at the foot',
    weights: { [P]: 1 },
    draw(g) {
      const { h } = g, x0 = 4 + h, x1 = 20 - h, t = 1 + h, b = 23 - h;
      return [shell(g.polygon([[x0, t], [x1, t], [x1, b], [12, 17.5], [x0, b]], [3.75 - h, 3.75 - h, 1.25, 0, 1.25]), { n: 'ribbon', role: P })];
    },
    allow: { keyline: 'a ribbon is narrower than the portrait box; its notched tips round off at the foot' }
  },
  voice: {
    label: 'Voice guidance', key: 'square',
    plan: 'primary: the speaker; secondary: two sound waves',
    weights: { [P]: 0.58, [S]: 0.42 },
    draw(g) {
      const { h } = g, x0 = 2 + h;
      return [
        shell(g.polygon([[x0, 8], [6.5, 8], [12 - h, 3 + h], [12 - h, 21 - h], [6.5, 16], [x0, 16]], [1.5, 0.5, 1, 1, 0.5, 1.5]), { n: 'speaker', role: P }),
        line(g.arc(11.5, 12, 5, -40, 40) + g.arc(11.5, 12, 10.5 - h, -45, 45), { n: 'waves', role: S })
      ];
    },
    allow: { optical: 'the waves open to the right; the speaker anchors the left', keyline: 'a speaker is narrower than the square', size: 'sound waves are open arcs' }
  },
  pocket: {
    label: 'Pocket mode', key: 'portrait',
    plan: 'primary: the pocket, rounded at the foot; secondary: the phone tucked in it, its top showing',
    weights: { [P]: 0.75, [S]: 0.25 },
    draw(g) {
      return [
        shell(g.box(8, 1, 8, 13, 2.5), { n: 'phone', role: S }),
        shell(g.box(3, 9, 18, 14, [1.5, 1.5, 7, 7]), { n: 'pocket', role: P, occ: true })
      ];
    }
  },
  camera: {
    label: 'Add a photo', key: 'landscape',
    plan: 'primary: the body with its top bump; detail: the lens',
    weights: { [P]: 0.76, [D]: 0.24 },
    draw(g) {
      const { h } = g, y0 = 6 + h, yb = 21 - h, x0 = 1 + h, x1 = 23 - h;
      return [
        shell(g.polygon([[x0, y0], [7, y0], [8.75, 3 + h], [15.25, 3 + h], [17, y0], [x1, y0], [x1, yb], [x0, yb]], [3, 0, 1.25, 1.25, 0, 3, 3.75 - h, 3.75 - h]), { n: 'body', role: P }),
        shell(g.ring(12, 13.5, 3.5 - (g.s - 2) * 0.5), { n: 'lens', role: D, on: 'body' })
      ];
    }
  },
  info: {
    label: 'More info', key: 'circle',
    plan: 'primary: the letter i (dot and stem); secondary: the ring',
    weights: { [P]: 0.18, [S]: 0.82 },
    draw(g, ctx) {
      const d = g.s - 2, k = 1 - d * 0.27, r = g.dr * k, top = 11.5 + d * 1.5;
      const cy = ctx?.variant === 'fill' ? Math.min(7.25 + d * 1.2, top - g.h - g.s - r) : 7.25 + d * 1.2;
      return [
        shell(g.ring(12, 12, 10.75), { n: 'ring', role: S }),
        solid(g.dot(12, cy, k), { n: 'dot', role: P, on: 'ring' }),
        line(g.seg(12, top, 12, 17 - d), { n: 'stem', role: P, on: 'ring' })
      ];
    }
  },
  'more-info': {
    label: 'More details', key: 'circle',
    plan: 'primary: three dots (more to read); secondary: the ring',
    weights: { [P]: 0.2, [S]: 0.8 },
    draw(g) {
      const k = 0.95 - (g.s - 2) * 0.5;
      return [
        shell(g.ring(12, 12, 10.75), { n: 'ring', role: S }),
        solid(g.dot(7.5, 12, k) + g.dot(12, 12, k) + g.dot(16.5, 12, k), { n: 'dots', role: P, on: 'ring' })
      ];
    }
  },
  home: {
    label: 'Map home', key: 'square',
    plan: 'primary: the house, one closed shape with a pitched roof; detail: the door',
    weights: { [P]: 0.82, [D]: 0.18 },
    draw(g) {
      const { h } = g, yb = 22 - h, eave = 9.5, x0 = 2 + h, x1 = 22 - h, dw = 3 - h;
      const door = `M${n(12 - dw)} ${n(yb)}V${n(16 + dw)}A${n(dw)} ${n(dw)} 0 0 1 ${n(12 + dw)} ${n(16 + dw)}V${n(yb)}`;
      return [
        shell(g.polygon([[12, 1.3 + h], [x1, eave], [x1, yb], [x0, yb], [x0, eave]], [1.75, 1.5, 4 - h, 4 - h, 1.5]), { n: 'house', role: P }),
        line(door, { n: 'door', role: D, on: 'house', only: 'outline' }),
        solid(g.rr(9.5, 16, 5, 8, [2.5, 2.5, 0, 0]), { n: 'door', role: D, on: 'house', only: 'fill' })
      ];
    }
  },
  place: {
    label: 'Place', key: 'portrait', fit: 'y',
    plan: 'primary: the map pin; detail: the round hole',
    weights: { [P]: 0.8, [D]: 0.2 },
    draw(g) { return [shell(pinPath(g, 12, 10, 8.75, 23.2), { n: 'pin', role: P }), shell(g.ring(12, 10, 3.75 - (g.s - 2) * 0.3), { n: 'hole', role: D, on: 'pin' })]; }
  },
  navigate: {
    label: 'Start walking', key: 'live',
    plan: 'primary: the heading arrow, one closed shape pointing up and right',
    weights: { [P]: 1 },
    draw(g) {
      const { h } = g;
      return [shell(g.polygon([[22.2 - h, 1.8 + h], [14, 22.2 - h], [11, 13], [1.8 + h, 10]], [1.25, 1.25, 0, 1.25]), { n: 'arrow', role: P })];
    },
    allow: { keyline: 'a heading arrow on the diagonal: its two points reach the edge, its sides do not', size: 'an arrow on the diagonal leaves two corners open', optical: 'the arrow points up and right; its weight follows its point' }
  },
  swap: {
    label: 'Swap from and to', key: 'square',
    plan: 'primary: two arrows, up on the left and down on the right',
    weights: { [P]: 1 }, light: [],
    draw(g) {
      const { h } = g, L = 4.5;
      return [
        line(g.seg(7, 2 + h, 7, 20) + head(g, 7, 2 + h, 270, L), { n: 'up', role: P }),
        line(g.seg(17, 4, 17, 22 - h) + head(g, 17, 22 - h, 90, L), { n: 'down', role: P })
      ];
    },
    allow: { keyline: 'two arrows side by side keep a clear band between them; the heads stay inside the square' }
  },
  map: {
    label: 'Map', key: 'landscape',
    plan: 'primary: the folded map, three panels; detail: the two folds',
    weights: { [P]: 0.67, [D]: 0.33 }, ends: 'in',
    draw(g) {
      const { h } = g, x0 = 1 + h, x1 = 23 - h, a = 3 + h, b = 5.5, A = 21 - h, B = 18.5;
      return [
        shell(g.polygon([[x0, b], [8, a], [16, b], [x1, a], [x1, B], [16, A], [8, B], [x0, A]], [2, 1, 1, 2, 2, 1, 1, 2]), { n: 'map', role: P }),
        line(g.seg(8, a + 0.6, 8, B - 0.6) + g.seg(16, b + 0.6, 16, A - 0.6), { n: 'folds', role: D, on: 'map', only: 'outline' }),
        line(g.seg(8, a + 2.2, 8, B - 2.2) + g.seg(16, b + 2.2, 16, A - 2.2), { n: 'folds', role: D, on: 'map', only: 'fill' })
      ];
    }
  },
  // ---------------------------------------------------------------------------- you, saved, help out
  you: {
    label: 'You', key: 'square',
    plan: 'primary: the head; secondary: the shoulders',
    weights: { [P]: 0.45, [S]: 0.55 }, light: [],
    draw(g) {
      const { h } = g;
      return [
        shell(g.ring(12, 7.25, 5.25), { n: 'head', role: P }),
        line(`M${n(2 + h)} ${n(22 - h)}V${n(21)}A${n(7.5)} ${n(5.5)} 0 0 1 ${n(9.5)} ${n(15)}H${n(14.5)}A${n(7.5)} ${n(5.5)} 0 0 1 ${n(22 - h)} ${n(21)}V${n(22 - h)}`, { n: 'shoulders', role: S })
      ];
    },
    allow: { pixel: 'the shoulders are an elliptic curve; only their ends are straight' }
  },
  'help-out': {
    label: 'Help out', key: 'portrait', anchor: 'base',
    plan: 'primary: the flag cloth; secondary: the pole; detail: a small heart on the cloth',
    weights: { [P]: 0.78, [S]: 0.1, [D]: 0.12 },
    draw(g) {
      const { h } = g, px = 3 + h, t = 1 + h;
      const hx = 12.75, hy = 8.25, r = 1.45;
      const heart = `M${n(hx)} ${n(hy + 2.9)}C${n(hx - 3.6)} ${n(hy + 0.6)} ${n(hx - 3.2)} ${n(hy - 2.6)} ${n(hx - r)} ${n(hy - 1.8)}C${n(hx - 0.6)} ${n(hy - 1.5)} ${n(hx)} ${n(hy - 0.9)} ${n(hx)} ${n(hy - 0.9)}C${n(hx)} ${n(hy - 0.9)} ${n(hx + 0.6)} ${n(hy - 1.5)} ${n(hx + r)} ${n(hy - 1.8)}C${n(hx + 3.2)} ${n(hy - 2.6)} ${n(hx + 3.6)} ${n(hy + 0.6)} ${n(hx)} ${n(hy + 2.9)}Z`;
      return [
        line(g.seg(px, t, px, 23 - h), { n: 'pole', role: S }),
        shell(g.polygon([[px, t], [21 - h, t], [21 - h, 15], [px, 15]], [0, 2.5, 2.5, 0]), { n: 'cloth', role: P }),
        solid(heart, { n: 'heart', role: D, on: 'cloth' })
      ];
    }
  },
  // ---------------------------------------------------------------------------- profiles
  'profile-standard': {
    label: 'Standard walking', key: 'portrait', fit: 'y', anchor: 'base',
    plan: 'primary: a person walking (head, body and legs); secondary: the arms',
    weights: { [P]: 0.72, [S]: 0.28 }, light: [],
    draw(g) {
      const { h } = g;
      return [
        solid(g.circ(13, 3.4, 2.1), { n: 'head', role: P }),
        line(rpl([[12.4, 8.2], [11.2, 14.2]], 0) + rpl([[11.2, 14.2], [8.4, 23 - h]], 0) + rpl([[11.2, 14.2], [13.8, 17.6], [14.8, 23 - h]], 1.2), { n: 'body', role: P }),
        line(rpl([[8.6, 12.6], [12.1, 9.6], [15.6, 12.4]], 1), { n: 'arms', role: S })
      ];
    },
    allow: { size: 'a walking figure is lines; its hull is narrow', keyline: 'a figure, not a box: it keeps the height of the portrait', pixel: 'a figure in motion has no straight edges on the grid' }
  },
  'profile-wheelchair': {
    label: 'Wheelchair and stroller', key: 'square',
    plan: 'primary: the wheel and the seated person; secondary: the head',
    weights: { [P]: 0.84, [S]: 0.16 }, light: [],
    draw(g) {
      const { h } = g, cx = 9.75, cy = 14.75, R = 6.75 - h;
      return [
        solid(g.circ(9.6, 2.9, 1.9), { n: 'head', role: S }),
        line(rpl([[9.4, 7.6], [10, 12], [15.5, 12], [17.6, 18.5], [20.8, 18]], [1.25, 1.25, 1]), { n: 'body', role: P }),
        line(g.arc(cx, cy, R, 25, 272), { n: 'wheel', role: P })
      ];
    },
    allow: { keyline: 'the wheel opens where the body leaves it; the figure keeps the square height', optical: 'the wheel weighs the lower left, as a seated person does', size: 'a seated figure in lines leaves the top right open', poke: 'the wheel runs into the back of the seat: one frame, as on a real chair' }
  },
  'profile-cane': {
    label: 'Cane and senior', key: 'portrait', fit: 'y', anchor: 'base',
    plan: 'primary: a person walking slowly, slightly bent; secondary: the cane with its crook',
    weights: { [P]: 0.66, [S]: 0.34 }, light: [],
    draw(g) {
      const { h } = g;
      return [
        solid(g.circ(9.4, 3.4, 2.1), { n: 'head', role: P }),
        line(rpl([[9.6, 8.2], [8.6, 14.2], [6.4, 23 - h]], 0) + rpl([[8.6, 14.2], [11.2, 17.6], [11.6, 23 - h]], 1.2), { n: 'body', role: P }),
        line(rpl([[9.4, 9.8], [13, 12.4], [16, 11.4]], 1), { n: 'arm', role: P }),
        line(`M16 ${n(23 - h)}V${n(11.4)}A1.8 1.8 0 0 1 ${n(19.6)} ${n(11.4)}`, { n: 'cane', role: S })
      ];
    },
    allow: { size: 'a figure with a cane is lines; its hull is narrow', keyline: 'the figure keeps the portrait height', pixel: 'a figure in motion has no straight edges on the grid' }
  },
  eye: {
    label: 'Look', key: 'landscape', fit: 'x',
    plan: 'primary: the almond of the eye; detail: the iris ring',
    weights: { [P]: 0.72, [D]: 0.28 },
    draw(g) {
      const { h } = g, x0 = 1 + h, x1 = 23 - h, ry = 7.75 - h;
      const R = ((11 - h) ** 2 + ry ** 2) / (2 * ry);
      const almond = `M${n(x0)} 12A${n(R)} ${n(R)} 0 0 1 ${n(x1)} 12A${n(R)} ${n(R)} 0 0 1 ${n(x0)} 12Z`;
      return [shell(almond, { n: 'eye', role: P }), shell(g.ring(12, 12, 3.4 - (g.s - 2) * 0.5), { n: 'iris', role: D, on: 'eye' })];
    },
    allow: { size: 'an eye is long and low by nature' }
  },
  'profile-low-vision': {
    label: 'Blind and low vision', key: 'portrait', fit: 'y', anchor: 'base',
    plan: 'primary: a person walking; secondary: the long cane held out in front, sweeping the ground ahead (the known sign for blind walkers, unlike the short support cane)',
    weights: { [P]: 0.72, [S]: 0.28 }, light: [],
    draw(g) {
      const { h } = g;
      return [
        solid(g.circ(8.4, 3.4, 2.1), { n: 'head', role: P }),
        line(rpl([[8.6, 8.2], [7.6, 14.2]], 0) + rpl([[7.6, 14.2], [4.6, 23 - h]], 0) + rpl([[7.6, 14.2], [10.2, 17.6], [11, 23 - h]], 1.2), { n: 'body', role: P }),
        line(rpl([[8.4, 9.8], [11, 12.2]], 0), { n: 'arm', role: P }),
        // the cane starts a clear gap past the hand, so hand and cane stay two readable parts
        line(g.seg(13.4 + Math.max(0, g.s - 2) * 0.8, 14.7 + Math.max(0, g.s - 2) * 0.85, 20.8, 23 - h), { n: 'cane', role: S })
      ];
    },
    allow: { size: 'a figure with a long cane is lines', keyline: 'the figure keeps the portrait height; the cane reaches ahead along the ground', pixel: 'a figure in motion and a cane at an angle have no straight edges on the grid', optical: 'the cane leans forward, as it is held' }
  },
  'profile-ligtas-night': {
    label: 'Ligtas night walking', key: 'portrait', fit: 'y',
    plan: 'primary: the shield (safe); detail: the crescent moon on it (night)',
    weights: { [P]: 0.83, [D]: 0.17 },
    draw(g) {
      const { h } = g, x0 = 3 + h, x1 = 21 - h, t = 1 + h, bot = 23 - h * 1.3;
      const d = `M${n(x0 + 2.5)} ${n(t)}H${n(x1 - 2.5)}A2.5 2.5 0 0 1 ${n(x1)} ${n(t + 2.5)}V${n(10.5)}C${n(x1)} ${n(16.5)} ${n(16.5)} ${n(20.5)} ${n(12)} ${n(bot)}C${n(7.5)} ${n(20.5)} ${n(x0)} ${n(16.5)} ${n(x0)} ${n(10.5)}V${n(t + 2.5)}A2.5 2.5 0 0 1 ${n(x0 + 2.5)} ${n(t)}Z`;
      return [shell(d, { n: 'shield', role: P }), solid(moonPath(geo(0), 11.6, 10.5, 3.7 - (g.s - 2) * 0.5, 2.2, -1.6, 3.0), { n: 'moon', role: D, on: 'shield' })];
    }
  },
  // ---------------------------------------------------------------------------- map layers
  'layer-street-details': {
    label: 'Street details', key: 'square', anchor: 'base',
    plan: 'primary: the street seen from the side, the road stepping up at the kerb to the sidewalk; secondary: the street light standing on the sidewalk (the same light as the lamp icon)',
    weights: { [P]: 0.5, [S]: 0.5 },
    draw(g) {
      const { h } = g, road = 21 - h, walk = 15;
      return [
        line(rpl([[1 + h, road], [8, road], [8, walk], [23 - h, walk]], [1, 1]), { n: 'street', role: P }),
        line(`M13 ${walk}V6A3 3 0 0 1 16 3H19`, { n: 'pole', role: S }),
        // the lamp hangs under the end of the arm, a clear gap below it
        solid(g.rr(16, 6, 6, 4, [0.75, 0.75, 2, 2]), { n: 'head', role: S })
      ];
    },
    allow: { keyline: 'a street seen from the side: the road sits low, the light stands tall', size: 'a profile view is open lines', optical: 'the sidewalk and the light weigh the right side, as a kerb does' }
  },
  'layer-flood-areas': {
    label: 'Flood areas', key: 'landscape',
    plan: 'primary: the area, a rounded panel; detail: two waves in it',
    weights: { [P]: 0.68, [D]: 0.32 },
    draw(g) {
      return [shell(g.box(1, 3, 22, 18, 4.25), { n: 'area', role: P }), line(wave(6.5, 17.5, 9.5, 1, 5.5) + wave(6.5, 17.5, 14.5, 1, 5.5), { n: 'waves', role: D, on: 'area' })];
    },
    allow: { pixel: 'the waves are curves', sliver: 'at the heaviest stroke only, the troughs of the two waves come within a stroke in the fill' }
  },
  // ---------------------------------------------------------------------------- street furniture and light
  lamp: {
    label: 'Street light', key: 'portrait', anchor: 'base',
    plan: 'primary: the pole with its arm; secondary: the lamp head',
    weights: { [P]: 0.62, [S]: 0.38 },
    draw(g) {
      const { h } = g;
      return [
        line(`M7 ${n(23 - h)}V7A4 4 0 0 1 11 3H14`, { n: 'pole', role: P }),
        shell(g.polygon([[12.5, 1 + h], [20.5 - h, 1 + h], [20.5 - h, 4.5], [21 - h, 9 - h], [12, 9 - h], [12.5, 4.5]], [1.5, 1.5, 0, 1, 1, 0]), { n: 'head', role: S }),
        line(g.seg(3 + h, 23 - h, 11, 23 - h), { n: 'base', role: P })
      ];
    },
    allow: { optical: 'the lamp hangs to the right of its pole, as it does on the street' }
  },
  bench: {
    label: 'Bench', key: 'square', anchor: 'base',
    plan: 'primary: a park bench seen from the side, the backrest a board leaning back above one end of the seat (a barrier is seen from the front and has no back); secondary: the legs',
    weights: { [P]: 0.8, [S]: 0.2 },
    draw(g) {
      const { h } = g, foot = 23 - h;
      return [
        shell(g.polygon([[3 + h, 1 + h], [7 - h, 1 + h], [9.5 - h, 9.5 - h], [5.5 + h, 9.5 - h]], [1, 1, 0.75, 0.75]), { n: 'back', role: P }),
        shell(g.box(4, 11, 18, 4, 1.25), { n: 'seat', role: P, part: 'bench' }),
        line(g.seg(7, 15, 7, foot) + g.seg(19, 15, 19, foot), { n: 'legs', role: S, part: 'bench' })
      ];
    },
    allow: { keyline: 'a bench from the side: the back rises at one end, the seat runs to the other', optical: 'the backrest weighs the left side, as on a real bench', pixel: 'the backrest leans back' }
  },
  tree: {
    label: 'Tree', key: 'portrait', fit: 'y', anchor: 'base',
    plan: 'primary: the round crown; secondary: the trunk',
    weights: { [P]: 0.8, [S]: 0.2 },
    draw(g) {
      const { h } = g, R = 8.5;
      return [shell(g.ring(12, 1 + R, R), { n: 'crown', role: P }), line(g.seg(12, 1 + 2 * R - h, 12, 23 - h), { n: 'trunk', role: S })];
    },
    allow: { size: 'a tree is a crown on a trunk: tall and narrow' }
  },
  shade: {
    label: 'Shade', key: 'square', anchor: 'base',
    plan: 'primary: the parasol canopy; secondary: the pole',
    weights: { [P]: 0.72, [S]: 0.28 },
    draw(g) {
      const { h } = g, x0 = 2 + h, x1 = 22 - h, yb = 11.5, R = 10 - h, ry = yb - 2 - h;
      return [
        shell(`M${n(x0)} ${n(yb)}A${n(R)} ${n(ry)} 0 0 1 ${n(x1)} ${n(yb)}Z`, { n: 'canopy', role: P }),
        line(`M12 ${n(yb)}V18.5A2.5 2.5 0 0 1 7 18.5`, { n: 'pole', role: S })
      ];
    },
    allow: { pixel: 'the canopy is an elliptic arc' }
  },
  water: {
    label: 'Drinking water', key: 'portrait', fit: 'y',
    plan: 'primary: the drop, one closed shape',
    weights: { [P]: 1 },
    draw(g) { return [shell(dropPath(g, 12, 14.75, 8.25, 1), { n: 'drop', role: P })]; },
    allow: { optical: 'a drop is heavy at the foot', size: 'a drop is narrow at the top' }
  },
  toilet: {
    label: 'Toilet', key: 'square',
    plan: 'primary: the restroom figure pair, a man and a woman standing; detail: the divider between them',
    weights: { [P]: 0.86, [D]: 0.14 },
    draw(g) {
      const { h } = g, foot = 23 - h;
      return [
        solid(g.circ(6, 3.5, 2.25) + g.circ(18, 3.5, 2.25), { n: 'heads', role: P }),
        shell(g.box(3, 7.5, 6, 8, [2.5, 2.5, 1, 1]), { n: 'man', role: P }),
        line(g.seg(4.75 + h * 0.5, 15.5, 4.75 + h * 0.5, foot) + g.seg(7.25 - h * 0.5, 15.5, 7.25 - h * 0.5, foot), { n: 'legs', role: P }),
        shell(g.polygon([[16.25, 7.5 + h], [19.75, 7.5 + h], [22 - h, 17 - h], [14 + h, 17 - h]], [1.5, 1.5, 0.5, 0.5]), { n: 'woman', role: P }),
        line(g.seg(16.75, 17, 16.75, foot) + g.seg(19.25, 17, 19.25, foot), { n: 'legs2', role: P }),
        line(g.seg(11.5, 2 + h, 11.5, 22 - h), { n: 'divider', role: D })
      ];
    },
    allow: { keyline: 'two standing figures: the pair is as tall as the square, narrower at the feet', pixel: 'the dress is a trapezoid', size: 'figures are slim', optical: 'the dress widens at the foot' }
  },
  shelter: {
    label: 'Rain shelter', key: 'square', anchor: 'base',
    plan: 'primary: the roof; secondary: the two posts',
    weights: { [P]: 0.6, [S]: 0.4 },
    draw(g) {
      const { h } = g;
      return [
        shell(g.polygon([[12, 1.6 + h], [22.6 - h, 9], [1.4 + h, 9]], [1.25, 0.5, 0.5]), { n: 'roof', role: P }),
        line(g.seg(5, 9, 5, 22 - h) + g.seg(19, 9, 19, 22 - h), { n: 'posts', role: S })
      ];
    },
    allow: { keyline: 'the roof tapers to its eaves; the tips round off inside the square' }
  },
  // ---------------------------------------------------------------------------- transit
  jeepney: {
    label: 'Jeepney stop', key: 'landscape',
    plan: 'primary: the long body with its short hood; secondary: the wheels and the roof rack',
    weights: { [P]: 0.6, [S]: 0.4 },
    draw(g) {
      const { h } = g, t = 5 + h, b = 18 - h;
      return [
        shell(g.polygon([[1 + h, t], [16, t], [16, 10], [23 - h, 10], [23 - h, b], [1 + h, b]], [2, 1.5, 0, 1.5, 1.75, 1.75]), { n: 'body', role: P }),
        line(g.seg(3, 1 + h, 14, 1 + h), { n: 'rack', role: S }),
        shell(g.ring(6.5, 18.5, 2.5) + g.ring(17.5, 18.5, 2.5), { n: 'wheels', role: S, occ: true })
      ];
    },
    tidy: { scrap: 4 },
    allow: { keyline: 'a side view of a long vehicle is wide and low', sliver: 'the front wheel arch meets the rounded corner of the body in the fill' }
  },
  bus: {
    label: 'Bus stop', key: 'portrait',
    plan: 'primary: the front of the bus; secondary: the wheels; detail: the windscreen and lights',
    weights: { [P]: 0.66, [S]: 0.1, [D]: 0.24 },
    draw(g) {
      const { h } = g, r = 1.25;
      return [
        shell(g.box(3, 1, 18, 19, 4.5), { n: 'body', role: P }),
        shell(g.box(8, 5 + (g.s - 2), 8, 5 - (g.s - 2), 1.5), { n: 'screen', role: D, on: 'body' }),
        solid(g.circ(8.5, 14.5, r) + g.circ(15.5, 14.5, r), { n: 'lights', role: D, on: 'body' }),
        line(g.seg(7, 21.5, 7, 23 - h) + g.seg(17, 21.5, 17, 23 - h), { n: 'wheels', role: S })
      ];
    },
    allow: { clear: 'the wheels hang from the body: they read as one with it', pixel: 'the windscreen is centred in the body' }
  },
  rail: {
    label: 'Train', key: 'portrait',
    plan: 'primary: the front of the train; secondary: the feet on the rails; detail: the windscreen and lights',
    weights: { [P]: 0.74, [S]: 0.12, [D]: 0.14 },
    draw(g) {
      const { h } = g, r = 1.25;
      return [
        shell(g.box(3, 1, 18, 18, 6), { n: 'body', role: P }),
        line(g.seg(9, 7, 15, 7), { n: 'screen', role: D, on: 'body' }),
        solid(g.circ(8.5 + (g.s - 2), 13.5, r) + g.circ(15.5 - (g.s - 2), 13.5, r), { n: 'lights', role: D, on: 'body' }),
        line(g.seg(8, 21, 6.5, 23 - h) + g.seg(16, 21, 17.5, 23 - h), { n: 'feet', role: S })
      ];
    },
    allow: { clear: 'the feet stand under the body on the rails', counter: 'at the heaviest stroke the lights keep 1.6 from the rounded corner; moving them in would crowd the windscreen' }
  },
  station: {
    label: 'Train station', key: 'square', anchor: 'base',
    plan: 'primary: the roof over the platform and the platform; secondary: the train front under the roof',
    weights: { [P]: 0.55, [S]: 0.45 },
    draw(g) {
      const { h } = g;
      return [
        line(rpl([[2 + h, 8.5], [12, 2 + h], [22 - h, 8.5]], 1.75), { n: 'roof', role: P }),
        shell(g.box(7, 8, 10, 10, 3.5), { n: 'train', role: S }),
        line(g.seg(2 + h, 22 - h, 22 - h, 22 - h), { n: 'platform', role: P })
      ];
    }
  },
  // ---------------------------------------------------------------------------- facilities and street details
  elevator: {
    label: 'Elevator', key: 'portrait',
    plan: 'primary: the car; detail: the up and down marks',
    weights: { [P]: 0.84, [D]: 0.16 },
    draw(g) {
      const tri = (cx, cy, up) => { const w = 3.25, hh = 2.6, s = up ? -1 : 1; return g.polygon([[cx, cy + s * hh], [cx + w, cy - s * hh * 0.6], [cx - w, cy - s * hh * 0.6]], 0.6); };
      return [shell(g.box(3, 1, 18, 22, 4.5), { n: 'car', role: P }), solid(tri(12, 7.6, true) + tri(12, 16.4, false), { n: 'marks', role: D, on: 'car' })];
    },
    allow: { pixel: 'the marks are triangles' }
  },
  escalator: {
    label: 'Escalator', key: 'landscape',
    plan: 'primary: the moving stair, one band rising to the right',
    weights: { [P]: 1 },
    draw(g) {
      const { h } = g;
      return [shell(g.polygon([[1 + h, 14.5], [6.5, 14.5], [15, 3 + h], [23 - h, 3 + h], [23 - h, 9.5], [17.5, 9.5], [9, 21 - h], [1 + h, 21 - h]], [3.25 - h, 1.5, 1.5, 3.25 - h, 3.25 - h, 1.5, 1.5, 3.25 - h]), { n: 'band', role: P })];
    },
    allow: { size: 'an escalator is a band on the diagonal; its corners stay open' }
  },
  ramp: {
    label: 'Ramp', key: 'landscape', anchor: 'base',
    plan: 'primary: the wedge of the ramp',
    weights: { [P]: 1 },
    draw(g) {
      const { h } = g;
      return [shell(g.polygon([[1 + h, 21 - h], [23 - h, 3 + h], [23 - h, 21 - h]], [1.25, 1.25, 2.5]), { n: 'wedge', role: P })];
    },
    allow: { optical: 'a ramp rises to the right; its weight sits under the high end', size: 'a wedge is half of its box', keyline: 'the slope leaves the top left open' }
  },
  'curb-high': {
    label: 'High curb', key: 'landscape',
    plan: 'primary: the kerb in profile: road, the tall face, the sidewalk',
    weights: { [P]: 1 },
    draw(g) {
      const { h } = g;
      return [line(rpl([[1 + h, 20], [11, 20], [11, 4], [23 - h, 4]], [0, 1.75]), { n: 'kerb', role: P })];
    },
    allow: { size: 'a kerb in profile is one stepped line', optical: 'the sidewalk is high on the right, the road low on the left' }
  },
  'curb-ramp': {
    label: 'Curb ramp', key: 'landscape',
    plan: 'primary: the kerb in profile with a slope instead of a step',
    weights: { [P]: 1 },
    draw(g) {
      const { h } = g;
      return [line(rpl([[1 + h, 20], [6, 20], [17, 4], [23 - h, 4]], [2, 2]), { n: 'kerb', role: P })];
    },
    allow: { size: 'a kerb in profile is one bent line', optical: 'the sidewalk is high on the right, the road low on the left' }
  },
  steps: {
    label: 'Steps', key: 'square',
    plan: 'primary: the stair in profile, three risers',
    weights: { [P]: 1 },
    draw(g) {
      const { h } = g;
      return [line(rpl([[2 + h, 21], [7, 21], [7, 16], [12, 16], [12, 11], [17, 11], [17, 6], [22 - h, 6]], 0.75), { n: 'stair', role: P })];
    },
    allow: { size: 'a stair in profile is one stepped line', keyline: 'three equal steps: the stair is wider than it is tall', optical: 'a stair rises to the right' }
  },
  crossing: {
    label: 'Marked crossing', key: 'square',
    plan: 'primary: four zebra bars',
    weights: { [P]: 1 },
    draw(g) {
      const w = 3, xs = [2, 7.67, 13.33, 19];
      return [solid(xs.map((x) => g.area(x, 2, w, 20, 1)).join(''), { n: 'bars', role: P })];
    },
    allow: { pixel: 'the four bars share the width evenly' }
  },
  'crossing-unmarked': {
    label: 'Crossing without markings', key: 'square',
    plan: 'primary: two dotted edges of a crossing, nothing painted between',
    weights: { [P]: 1 },
    draw(g) {
      const ys = [4, 9.33, 14.67, 20], k = 1.6 / g.dr;
      return [solid(ys.map((y) => g.dot(5, y, k) + g.dot(19, y, k)).join(''), { n: 'dots', role: P })];
    },
    allow: { keyline: 'dots at the edges of a crossing', size: 'two rows of dots' }
  },
  'crossing-signal': {
    label: 'Crossing with lights', key: 'portrait', fit: 'y',
    plan: 'primary: the signal head; detail: three lamps',
    weights: { [P]: 0.79, [D]: 0.21 },
    draw(g) {
      const r = 1.75 - Math.max(0, g.s - 2) * 0.5;
      return [shell(g.box(5, 1, 14, 22, 5.5), { n: 'head', role: P }), solid(g.circ(12, 6.75, r) + g.circ(12, 12, r) + g.circ(12, 17.25, r), { n: 'lamps', role: D, on: 'head' })];
    },
    allow: { size: 'a signal head is tall and narrow by nature' }
  },
  'button-to-cross': {
    label: 'Button to cross', key: 'portrait', fit: 'y',
    plan: 'primary: the push box; detail: the round button and the sign slot above it',
    weights: { [P]: 0.68, [D]: 0.32 },
    draw(g) {
      return [
        shell(g.box(4, 1, 16, 22, 4.5), { n: 'box', role: P }),
        line(g.seg(9.5, 7.5, 14.5, 7.5), { n: 'slot', role: D, on: 'box' }),
        shell(g.ring(12, 15, 3.5 - (g.s - 2) * 0.3), { n: 'button', role: D, on: 'box' })
      ];
    },
    allow: { pixel: 'the slot is centred between the button and the top' }
  },
  beeps: {
    label: 'Beeps when it is safe', key: 'landscape', fit: 'x',
    plan: 'primary: the round sounder; secondary: sound arcs on both sides',
    weights: { [P]: 0.27, [S]: 0.73 },
    draw(g) {
      return [
        shell(g.ring(12, 12, 4), { n: 'sounder', role: P }),
        line(g.arc(12, 12, 7.5, -40, 40) + g.arc(12, 12, 7.5, 140, 220) + g.arc(12, 12, 11 - g.h, -35, 35) + g.arc(12, 12, 11 - g.h, 145, 215), { n: 'waves', role: S })
      ];
    },
    allow: { size: 'sound arcs are open lines', clear: 'the arcs are concentric with the sounder' }
  },
  'tactile-paving': {
    label: 'Tactile paving', key: 'square',
    plan: 'primary: the paving tile; detail: nine raised dots',
    weights: { [P]: 0.75, [D]: 0.25 },
    draw(g) {
      const xs = [7.5, 12, 16.5];
      return [shell(g.box(2, 2, 20, 20, 5), { n: 'tile', role: P }), solid(xs.flatMap((x) => xs.map((y) => g.circ(x, y, 1.25))).join(''), { n: 'dots', role: D, on: 'tile' })];
    }
  },
  lanes: {
    label: 'Lanes', key: 'square',
    plan: 'primary: the two edges of the road; detail: the dashed lane line',
    weights: { [P]: 0.72, [D]: 0.28 },
    draw(g) {
      const { h } = g;
      return [
        line(g.seg(3, 2 + h, 3, 22 - h) + g.seg(21, 2 + h, 21, 22 - h), { n: 'edges', role: P }),
        line(g.seg(12, 3 + h, 12, 7.5 - h) + g.seg(12, 10 + h, 12, 14 - h) + g.seg(12, 16.5 + h, 12, 21 - h), { n: 'dashes', role: D })
      ];
    }
  },
  entrance: {
    label: 'Entrance', key: 'portrait', fit: 'y', anchor: 'base',
    plan: 'primary: the door; detail: the handle',
    weights: { [P]: 0.92, [D]: 0.08 },
    draw(g) {
      return [shell(g.box(5, 1, 14, 22, [5, 5, 1, 1]), { n: 'door', role: P }), solid(g.circ(13.5, 13, 1), { n: 'handle', role: D, on: 'door' })];
    },
    allow: { size: 'a door is tall and narrow by nature' }
  },
  'entrance-steps': {
    label: 'Entrance with steps', key: 'square', anchor: 'base',
    plan: 'primary: the raised door; secondary: the steps up to it',
    weights: { [P]: 0.74, [S]: 0.26 },
    draw(g) {
      const { h } = g;
      return [
        shell(g.box(12, 2, 10, 14, [4, 4, 1, 1]), { n: 'door', role: P }),
        line(rpl([[2 + h, 22 - h], [5, 22 - h], [5, 18], [8, 18], [8, 15], [9.5, 15]], 0.5), { n: 'steps', role: S })
      ];
    },
    allow: { keyline: 'the door and its steps sit in the square; the steps leave the top left open', optical: 'the door is raised to the right of its steps', size: 'a door and steps leave the top left open' }
  },
  'entrance-step-free': {
    label: 'Step-free entrance', key: 'square', anchor: 'base',
    plan: 'primary: the raised door; secondary: the ramp up to it',
    weights: { [P]: 0.78, [S]: 0.22 },
    draw(g) {
      const { h } = g;
      return [
        shell(g.box(12, 2, 10, 14, [4, 4, 1, 1]), { n: 'door', role: P }),
        line(rpl([[2 + h, 22 - h], [3.5, 22 - h], [9.5, 15]], 1.5), { n: 'ramp', role: S })
      ];
    },
    allow: { keyline: 'the door and its ramp sit in the square; the ramp leaves the top left open', optical: 'the door is raised to the right of its ramp', size: 'a door and a ramp leave the top left open' }
  },
  landmark: {
    label: 'Landmark', key: 'square', anchor: 'base',
    plan: 'primary: the pediment and the base; secondary: three columns',
    weights: { [P]: 0.71, [S]: 0.29 },
    draw(g) {
      const { h, s } = g, base = 22 - h, end = base - h - g.clear - h;
      return [
        shell(g.polygon([[12, 1.6 + h], [22.6 - h, 8], [1.4 + h, 8]], [1.25, 0.5, 0.5]), { n: 'roof', role: P }),
        line(g.seg(5, 8 + h + g.clear + h, 5, end) + g.seg(12, 8 + h + g.clear + h, 12, end) + g.seg(19, 8 + h + g.clear + h, 19, end), { n: 'columns', role: S }),
        line(g.seg(2 + h, base, 22 - h, base), { n: 'base', role: P })
      ];
      void s;
    }
  },
  // ---------------------------------------------------------------------------- weather, sun and modes
  sun: {
    label: 'Daylight', key: 'circle',
    plan: 'primary: the disc; secondary: eight rays',
    weights: { [P]: 0.62, [S]: 0.38 },
    draw(g) {
      const r0 = 8.25 + g.h, r1 = 10.75 - g.h;
      let rays = '';
      for (let i = 0; i < 8; i++) rays += g.seg(...at(12, 12, r0, i * 45), ...at(12, 12, r1, i * 45));
      return [shell(g.ring(12, 12, 5.25), { n: 'disc', role: P }), line(rays, { n: 'rays', role: S })];
    }
  },
  sunset: {
    label: 'Sunset light', key: 'square',
    plan: 'primary: the half sun on the horizon; secondary: the horizon, a line of water and three rays',
    weights: { [P]: 0.3, [S]: 0.7 },
    draw(g) {
      const { h } = g, y = 15, R = 5.5 - h;
      let rays = '';
      for (const a of [-145, -90, -35]) rays += g.seg(...at(12, y, R + g.s + 1.75, a), ...at(12, y, 11 - h, a));
      return [
        line(g.arc(12, y, R, 180, 360), { n: 'sun', role: P }),
        line(g.seg(2 + h, y, 22 - h, y) + g.seg(7, 19, 17, 19), { n: 'horizon', role: S }),
        line(rays, { n: 'rays', role: S })
      ];
    },
    allow: { keyline: 'a setting sun sits on the horizon; the square keeps its width', size: 'a half sun and lines', optical: 'the sun sits on its horizon' }
  },
  moon: {
    label: 'Night', key: 'circle',
    plan: 'primary: the crescent, one closed shape',
    weights: { [P]: 1 },
    draw(g) { return [shell(moonPath(g, 12.9, 11.4, 9.9, 5.6, -4.6, 7.4), { n: 'moon', role: P })]; },
    allow: { keyline: 'a crescent: its horns, not a disc, reach the circle' }
  },
  'mode-night': {
    label: 'Night mode', key: 'circle',
    plan: 'primary: the crescent; detail: a small star',
    weights: { [P]: 0.94, [D]: 0.06 },
    draw(g) {
      const star = (cx, cy, r) => `M${n(cx)} ${n(cy - r)}C${n(cx + 0.3)} ${n(cy - 0.3)} ${n(cx + 0.3)} ${n(cy - 0.3)} ${n(cx + r)} ${n(cy)}C${n(cx + 0.3)} ${n(cy + 0.3)} ${n(cx + 0.3)} ${n(cy + 0.3)} ${n(cx)} ${n(cy + r)}C${n(cx - 0.3)} ${n(cy + 0.3)} ${n(cx - 0.3)} ${n(cy + 0.3)} ${n(cx - r)} ${n(cy)}C${n(cx - 0.3)} ${n(cy - 0.3)} ${n(cx - 0.3)} ${n(cy - 0.3)} ${n(cx)} ${n(cy - r)}Z`;
      return [shell(moonPath(g, 12.6, 12, 9.2, 5.2, -4.2, 6.6), { n: 'moon', role: P }), solid(star(19.2, 4.6, 3.1), { n: 'star', role: D })];
    },
    allow: { keyline: 'a crescent and a star: their tips, not a disc, reach the circle' }
  },
  'mode-rain': {
    label: 'Rain mode', key: 'landscape',
    plan: 'primary: the cloud; secondary: three rain streaks',
    weights: { [P]: 0.74, [S]: 0.26 },
    draw(g) {
      const { h } = g;
      return [shell(cloudPath(g, 15), { n: 'cloud', role: P }), line(g.seg(7.5, 17.75, 6.75, 21 - h) + g.seg(12.5, 17.75, 11.75, 21 - h) + g.seg(17.5, 17.75, 16.75, 21 - h), { n: 'rain', role: S })];
    },
    allow: { pixel: 'a cloud is round' }
  },
  'mode-flood': {
    label: 'Flood mode', key: 'landscape',
    plan: 'primary: a house standing in water; secondary: two waves below it',
    weights: { [P]: 0.37, [S]: 0.63 },
    draw(g) {
      const { h } = g;
      return [
        shell(g.polygon([[12, 2 + h], [18 - h, 7], [18 - h, 12 - h], [6 + h, 12 - h], [6 + h, 7]], [1.5, 1, 1, 1, 1]), { n: 'house', role: P }),
        line(wave(1 + h, 22.8 - h, 16.5, 1, 5.45) + wave(1 + h, 22.8 - h, 20.5, 1, 5.45), { n: 'waves', role: S })
      ];
    },
    allow: { pixel: 'the waves are curves', keyline: 'the house roof rises above the landscape box', optical: 'the water fills the foot of the picture' }
  },
  // ---------------------------------------------------------------------------- status
  'state-ok': {
    label: 'Fits you', key: 'circle',
    plan: 'primary: the check (symbol); secondary: the ring (shape says fits: a circle)',
    weights: { [P]: 0.24, [S]: 0.76 },
    draw(g) {
      const k = 1 - (g.s - 2) * 0.25, c = (x, y) => [12 + (x - 12) * k, 12 + (y - 12) * k];
      return [shell(g.ring(12, 12, 10.75), { n: 'ring', role: S }), line(g.pl([c(7.4, 12.4), c(10.6, 15.4), c(16.8, 9)]), { n: 'check', role: P, on: 'ring' })];
    }
  },
  'state-problem': {
    label: 'Blocked for you', key: 'square',
    plan: 'primary: the bar (symbol); secondary: the square (shape says blocked)',
    weights: { [P]: 0.18, [S]: 0.82 },
    draw(g) { const x0 = 2 + g.s + counterOf(g.s) + g.h; return [shell(g.box(2, 2, 20, 20, 5), { n: 'box', role: S }), line(g.seg(x0, 12, 24 - x0, 12), { n: 'bar', role: P, on: 'box' })]; },
    allow: { primary: 'a sign in a container: the bar is small but leads, and the square says blocked too' }
  },
  'state-unknown': {
    label: 'Not checked yet', key: 'circle',
    plan: 'primary: the question mark; secondary: the dashed ring (shape says unknown)',
    weights: { [P]: 0.3, [S]: 0.7 },
    draw(g) {
      const r = 1.4, cy = 13.5 + g.h + g.clear + r;
      return [
        line(dashRing(12, 12, 10.75 - g.h, 10, 17), { n: 'ring', role: S }),
        line(`M9.25 9.5A2.85 2.85 0 1 1 13.4 12C12.5 12.5 12 12.8 12 13.5`, { n: 'mark', role: P }),
        solid(g.circ(12, cy, r), { n: 'dot', role: P })
      ];
    },
    allow: { pixel: 'the ring is arcs' }
  },
  'checked-partly': {
    label: 'Partly checked', key: 'circle',
    plan: 'primary: the filled right half (checked so far); secondary: the ring',
    weights: { [P]: 0.4, [S]: 0.6 },
    draw(g) {
      const r = 10.75 - g.s - counterOf(g.s);
      return [shell(g.ring(12, 12, 10.75), { n: 'ring', role: S }), solid(`M12 ${n(12 - r)}A${n(r)} ${n(r)} 0 0 1 12 ${n(12 + r)}Z`, { n: 'half', role: P, on: 'ring' })];
    }
  },
  'report-open': {
    label: 'Problem reported', key: 'live', fit: 'x',
    plan: 'primary: the triangle; detail: the exclamation mark',
    weights: { [P]: 0.84, [D]: 0.16 },
    draw(g, ctx) { return triangleMark(g, ctx); },
    allow: { optical: 'a triangle stands on its base: its weight sits low, its tip reaches the top' }
  },
  // ---------------------------------------------------------------------------- guidance turns
  'turn-left': {
    label: 'Turn left', key: 'square',
    plan: 'primary: the path turning left and its head',
    weights: { [P]: 1 },
    draw(g) { const { h } = g; return [line(`M19 ${n(22 - h)}V14A5 5 0 0 0 14 9H${n(3.5 + h)}` + head(g, 3.5 + h, 9, 180), { n: 'path', role: P })]; },
    allow: { keyline: 'a turn arrow fills the square only along its path', size: 'one bent line and a head' }
  },
  'turn-right': {
    label: 'Turn right', key: 'square',
    plan: 'primary: the path turning right and its head',
    weights: { [P]: 1 },
    draw(g) { const { h } = g; return [line(`M5 ${n(22 - h)}V14A5 5 0 0 1 10 9H${n(20.5 - h)}` + head(g, 20.5 - h, 9, 0), { n: 'path', role: P })]; },
    allow: { keyline: 'a turn arrow fills the square only along its path', size: 'one bent line and a head' }
  },
  'turn-slight-left': {
    label: 'Keep left', key: 'square',
    plan: 'primary: the path bearing left and its head',
    weights: { [P]: 1 },
    draw(g) {
      const { h } = g, x = 16, c = [x - 6, 15], e = at(...c, 6, -45), t = [e[0] - 6, e[1] - 6];
      return [line(`M${x} ${n(22 - h)}V15A6 6 0 0 0 ${pt(e)}L${pt(t)}` + g.pl([[t[0] + 5.5, t[1]], t, [t[0], t[1] + 5.5]]), { n: 'path', role: P })];
    },
    allow: { keyline: 'a bearing arrow fills the square only along its path', size: 'one bent line and a head', pixel: 'the head lies on the diagonal', optical: 'the head leads up and to the side' }
  },
  'turn-slight-right': {
    label: 'Keep right', key: 'square',
    plan: 'primary: the path bearing right and its head',
    weights: { [P]: 1 },
    draw(g) {
      const { h } = g, x = 8, c = [x + 6, 15], e = at(...c, 6, 225), t = [e[0] + 6, e[1] - 6];
      return [line(`M${x} ${n(22 - h)}V15A6 6 0 0 1 ${pt(e)}L${pt(t)}` + g.pl([[t[0] - 5.5, t[1]], t, [t[0], t[1] + 5.5]]), { n: 'path', role: P })];
    },
    allow: { keyline: 'a bearing arrow fills the square only along its path', size: 'one bent line and a head', pixel: 'the head lies on the diagonal', optical: 'the head leads up and to the side' }
  },
  straight: {
    label: 'Go straight', key: 'square', fit: 'y',
    plan: 'primary: the arrow pointing ahead',
    weights: { [P]: 1 },
    draw(g) { const { h } = g; return [line(g.seg(12, 2 + h, 12, 22 - h) + head(g, 12, 2 + h, 270), { n: 'arrow', role: P })]; },
    allow: { size: 'an arrow is one line and a head', optical: 'the head carries the weight at the top' }
  },
  'u-turn': {
    label: 'Turn around', key: 'square',
    plan: 'primary: the path going up, round and back down, and its head',
    weights: { [P]: 1 },
    draw(g) { const { h } = g; return [line(`M7 ${n(22 - h)}V9.5A4.5 4.5 0 0 1 16 9.5V17` + head(g, 16, 17, 90, 5), { n: 'path', role: P })]; },
    allow: { keyline: 'a u-turn fills the square only along its path', size: 'one bent line and a head' }
  },
  arrive: {
    label: 'You have arrived', key: 'portrait', fit: 'y', anchor: 'base',
    plan: 'primary: the pin; secondary: the ground it stands on; detail: the dot in the pin',
    weights: { [P]: 0.66, [S]: 0.18, [D]: 0.16 },
    draw(g) {
      const { h } = g;
      return [
        shell(pinPath(g, 12, 8.75, 7.75, 19.5), { n: 'pin', role: P }),
        solid(g.dot(12, 8.75, 1.4), { n: 'dot', role: D, on: 'pin' }),
        line(g.seg(5, 23 - h, 19, 23 - h), { n: 'ground', role: S })
      ];
    }
  },
  // ---------------------------------------------------------------------------- hazards (report kinds)
  'hazard-blocked-sidewalk': {
    label: 'Blocked sidewalk', key: 'landscape', anchor: 'base',
    plan: 'primary: the barrier board; secondary: its two legs',
    weights: { [P]: 0.74, [S]: 0.26 },
    draw(g) {
      const { h } = g;
      return [
        line(g.seg(6, 11, 4, 21 - h) + g.seg(18, 11, 20, 21 - h), { n: 'legs', role: S }),
        shell(g.box(1, 3, 22, 8, 2.75), { n: 'board', role: P, occ: true })
      ];
    }
  },
  'hazard-broken-surface': {
    label: 'Broken surface', key: 'landscape',
    plan: 'primary: the paving slab; detail: a crack across it',
    weights: { [P]: 0.74, [D]: 0.26 }, ends: 'out',
    draw(g) {
      const { h } = g;
      return [shell(g.box(1, 3, 22, 18, 4.25), { n: 'slab', role: P }), line(g.pl([[11, 3 + h], [11, 7.5], [8, 11], [14, 14.5], [14, 21 - h]]), { n: 'crack', role: D, on: 'slab' })];
    }
  },
  'hazard-flooding': {
    label: 'Flooding', key: 'landscape',
    plan: 'primary: three waves',
    weights: { [P]: 1 },
    draw(g) { const { h } = g; return [line(wave(1 + h, 23 - h, 5.1, 1.5, 7.33) + wave(1 + h, 23 - h, 12, 1.5, 7.33) + wave(1 + h, 23 - h, 18.9, 1.5, 7.33), { n: 'waves', role: P })]; },
    allow: { pixel: 'waves are curves' }
  },
  'hazard-construction': {
    label: 'Construction', key: 'portrait', anchor: 'base',
    plan: 'primary: the traffic cone; secondary: the base slab; detail: the band across the cone',
    weights: { [P]: 0.62, [S]: 0.26, [D]: 0.12 }, ends: 'out',
    draw(g) {
      const { h } = g;
      return [
        shell(g.polygon([[10, 1 + h], [14, 1 + h], [18.5 - h, 19], [5.5 + h, 19]], [1.25, 1.25, 0, 0]), { n: 'cone', role: P }),
        line(g.seg(8.4, 12, 15.6, 12), { n: 'band', role: D, on: 'cone' }),
        line(g.seg(3 + h, 23 - h, 21 - h, 23 - h), { n: 'base', role: S })
      ];
    },
    allow: { clear: 'the cone stands on its slab' }
  },
};

// The warning triangle with an exclamation mark (report, report-open, the report sign). The
// vertices are solved so the rounded outline reaches x 1..23, top 1.5 and base 22 (outer edges);
// the dot keeps the counter above the base and the stem ends a clear gap above the dot.
function triangleMark(g, ctx) {
  const { s, h } = g, d = s - 2, base = 22 - h, rc = 2.25;
  let ya = 0, xr = 23;
  for (let k = 0; k < 20; k++) {
    const al = Math.atan2(base - ya, xr - 12);
    xr = 23 - h - rc + rc / Math.tan(al / 2);
    ya = 1.5 + h + rc - rc / Math.sin(Math.PI / 2 - al);
  }
  const r = g.dr * (1 - d * 0.27);
  const need = ctx?.variant === 'fill' ? Math.max(0, s - g.clear) : 0, e = Math.min(need, g.clear);
  const y0 = 22 - s - counterOf(s) - r, cy = y0 + e, stemEnd = y0 - r - g.clear - h - (need - e);
  return [
    shell(g.polygon([[12, ya], [xr, base], [24 - xr, base]], [rc, rc, rc]), { n: 'tri', role: P }),
    line(g.seg(12, 9 + d * 1.8, 12, stemEnd), { n: 'stem', role: D, on: 'tri' }),
    solid(g.circ(12, cy, n(r)), { n: 'dot', role: D, on: 'tri' })
  ];
}

// A cloud whose flat bottom is at yb (outer edge): a small hump, a large one and a small one,
// joined where their circles cross.
function cloudPath(g, yb) {
  const { h } = g, C = [[5.25, 4], [11.75, 6], [18.75, 4.25]].map(([x, R]) => ({ x, y: yb - R, r: R - h }));
  const cross = (A, B) => {
    const dx = B.x - A.x, dy = B.y - A.y, dd = Math.hypot(dx, dy), a = (A.r ** 2 - B.r ** 2 + dd ** 2) / (2 * dd), hh = Math.sqrt(A.r ** 2 - a ** 2);
    const mx = A.x + (dx * a) / dd, my = A.y + (dy * a) / dd;
    return [mx + (dy * hh) / dd, my - (dx * hh) / dd]; // the upper crossing
  };
  const I1 = cross(C[0], C[1]), I2 = cross(C[1], C[2]);
  const arc = (c, to) => `A${n(c.r)} ${n(c.r)} 0 ${to[2]} 1 ${pt(to)}`;
  return `M${n(C[2].x)} ${n(yb - h)}H${n(C[0].x)}` + arc(C[0], [...I1, 1]) + arc(C[1], [...I2, 0]) + arc(C[2], [C[2].x, yb - h, 1]) + 'Z';
}

// ------------------------------------------------------------------------------------------------
// Variants made by rule (kit.mjs): an object turned off (slash) and an object with a mark (badge).
const named = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { ...v, name: k }]));
CORE.jeepney = tidy(CORE.jeepney);
for (const [k, v] of Object.entries(CORE)) v.name = k;

export const VARIANTS = named({

  'hazard-light-out': { ...slash(CORE.lamp, { label: 'Street light out' }), allow: { sliver: 'the slash cuts at 45°; its band edges are bevels, not scraps', optical: 'follows the street light' } },
  'hazard-no-curb-ramp': { ...tidy(badge(CORE['curb-high'], 'x', { label: 'No curb ramp' })) },
  'layer-lit-streets': { ...CORE.lamp, label: 'Lit streets' }
});

// The app's names: one drawing can serve two names (saved is the same ribbon as save; the
// report sign and its open state are the same triangle; the confirmed report is drawn in the
// fill variant from the same drawing, see build-icons.mjs).
export const ALIASES = { saved: 'save', 'report-confirmed': 'report-open' };

export const ICONS = { ...CORE };
Object.assign(ICONS, VARIANTS);
export const ALL = ICONS;
export { geo };
