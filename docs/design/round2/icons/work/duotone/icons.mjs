// LANDAS duotone icons (16 grid, a light body with an accent) for the bottom navigation, the
// navigation rail and the feature tiles (Your needs profiles, Help out actions, first run, empty
// states). Drawn for the kubai-duotone engine in this folder (kit.mjs); every drawing is original
// to LANDAS. Each icon is { label, key, layers }: layers back to front, the light body first
// (tone b, `Bt`), then the accent parts.
import { R3, R, M, r, K, D, W, rr, pill, circ, polygon, L, C, Bt } from './kit.mjs';

const f3 = (v) => +v.toFixed(3);

// An almond eye of width w and height h about (cx, cy): two circular arcs meeting at rounded tips.
const almond = (cx, cy, w, h, rf = 0.75) => {
  const a = w / 2, b = h / 2, e = ((a - rf) ** 2 - (b - rf) ** 2) / (2 * (b - rf)), R0 = b + e;
  const k = rf / (R0 - rf), fx = a - rf;
  const P = (sx, sy) => `${f3(cx + sx * fx * (1 + k))} ${f3(cy + sy * e * k)}`;
  return `M${P(-1, -1)}A${f3(R0)} ${f3(R0)} 0 0 1 ${P(1, -1)}A${rf} ${rf} 0 0 1 ${P(1, 1)}A${f3(R0)} ${f3(R0)} 0 0 1 ${P(-1, 1)}A${rf} ${rf} 0 0 1 ${P(-1, -1)}Z`;
};

export const ICONS = {
  // ------------------------------------------------------------------ navigation
  map: {
    label: 'Map',
    key: 'landscape',
    layers: [
      // A folded map as three panels, the middle one dropped by one unit so the folds read; the
      // middle panel carries the accent.
      L(rr(1, 2, 4, 11, [r, 0, 0, r]) + rr(11, 2, 4, 11, [0, r, r, 0]), Bt),
      L(rr(6, 3, 4, 11, 0.75))
    ]
  },
  saved: {
    label: 'Saved',
    key: 'portrait',
    layers: [
      // A bookmark ribbon. Its foot is a V: a round notch on a ribbon this wide read as an arched
      // doorway at 24 px, so the V (the slope a ribbon is known by) is used, tips and notch rounded.
      // Its top band is the accent.
      L(polygon([[2, 1], [14, 1], [14, 15.69], [8, 11.5], [2, 15.69]], [M, M, 0.75, 0.5, 0.75]), Bt),
      L(polygon([[2, 1], [14, 1], [14, 15.69], [8, 11.5], [2, 15.69]], [M, M, 0.75, 0.5, 0.75]), { clip: rr(0, 0, 16, 4.5) })
    ]
  },
  'help-out': {
    label: 'Help out',
    key: 'portrait',
    layers: [
      // An accent pole and a light flag with a round bite out of its free end.
      L(pill(2, 1, K, 14)),
      L(rr(4.5, 1.5, 9.5, 8, [0.75, r, r, 0.75]), { ...Bt, cut: [C(circ(14.5, 5.5, 2))] })
    ]
  },
  you: {
    label: 'You',
    key: 'square',
    layers: [
      // An accent head over light shoulders.
      L(circ(8, 4.5, 2.5)),
      L(rr(2, 8, 12, 6, [5, 5, r, r]), Bt)
    ]
  },
  // ------------------------------------------------------------------ your needs (profiles)
  'profile-standard': {
    label: 'Standard walking',
    key: 'tall',
    layers: [
      // A person standing: accent head over a light body (the cane profile adds its cane to the
      // same figure, so the profiles read as one family).
      L(rr(3, 6, 10, 9, [4, 4, 1, 1]), Bt),
      L(circ(8, 3, 2))
    ]
  },
  'profile-wheelchair': {
    label: 'Wheelchair and stroller',
    key: 'square',
    layers: [
      // A light wheel (a light stroke, as a ring) and the seated person in the accent: head,
      // back, seat and the leg down to the footrest. The person sits in front of the wheel.
      L(circ(6.25, 9.75, 3.25), { ...Bt, sw: 2 }),
      L(circ(7, 3.25, 1.25), { part: 'p' }),
      L(pill(6.25, 5.25, K, 5.75) + pill(6.25, 9.5, 7, K) + pill(12.5, 9.5, K, 4.5), { gap: W, part: 'p' })
    ]
  },
  'profile-cane': {
    label: 'Cane and senior',
    key: 'portrait',
    layers: [
      // A light person, and the accent head and cane with its crook.
      L(rr(2, 6, 5.5, 9, [2.75, 2.75, 1, 1]), Bt),
      L(circ(4.75, 3, 2)),
      L('M10.75 14.25V6A1.5 1.5 0 0 1 13.25 6V6.75', { sw: K })
    ]
  },
  eye: {
    label: 'Look',
    key: 'wide',
    layers: [
      L(almond(8, 8, 14, 11), Bt),
      L(circ(8, 8, 2.75))
    ]
  },
  'profile-ligtas-night': {
    label: 'Ligtas night walking',
    key: 'portrait',
    layers: [
      // A light shield, rounded at the foot, with an accent crescent on it.
      L(rr(2, 1, 12, 14, [M, M, 6, 6]), Bt),
      L(circ(7.5, 7, 3.25), { cut: [C(circ(9.5, 5.5, 2.75))] })
    ]
  },
  // ------------------------------------------------------------------ help out and offline
  report: {
    label: 'Pin a problem',
    key: 'square',
    layers: [
      // A light sign with an accent exclamation mark.
      L(rr(2, 2, 12, 12, R), Bt),
      L(pill(7.25, 4, 1.5, 5) + circ(8, 11, 1.2))
    ]
  },
  'check-street': {
    label: 'Check a street',
    key: 'portrait',
    layers: [
      // A light clipboard, the accent clip over its top edge and an accent check on it.
      L(rr(2, 2, 12, 13, M), Bt),
      L(rr(5.25, 1, 5.5, 2.75, 0.75), { gap: W }),
      L('M5.25 9.25L7.25 11.25L10.75 7.25', { sw: K })
    ]
  },
  mapathon: {
    label: 'Mapathon',
    key: 'square',
    layers: [
      // Two people walking together: the one behind light, the one in front with an accent head.
      L(circ(10.5, 4.25, 2.25) + rr(7.5, 7.5, 6.5, 6.5, [3, 3, r, r]), Bt),
      L(circ(5.25, 7.25, 2.25), { gap: W, part: 'front' }),
      L(rr(2, 10.5, 7, 3.5, [3, 3, r, r]), { ...Bt, gap: W, part: 'front' })
    ]
  },
  download: {
    label: 'Save an area for offline use',
    key: 'square',
    layers: [
      // A light tray and an accent arrow coming down into it.
      L(rr(2, 7, 12, 7, M), Bt),
      L(polygon([[7.25, 2], [8.75, 2], [8.75, 7], [11.25, 7], [8, 10.91], [4.75, 7], [7.25, 7]], [0.75, 0.75, 0, 1, 1, 1, 0]), { gap: W })
    ]
  }
};

// The blind and low-vision profile: a person with the long cane held out ahead along the ground,
// the sign people know for blind walkers (the cane profile's short cane stands upright instead).
ICONS['profile-low-vision'] = {
  label: 'Blind and low vision',
  key: 'portrait',
  layers: [
    L(rr(2, 6, 5.5, 9, [2.75, 2.75, 1, 1]), Bt),
    L(circ(4.75, 3, 2)),
    L('M9.25 9.25L13.25 14.25', { sw: K })
  ]
};
void R3; void D;
