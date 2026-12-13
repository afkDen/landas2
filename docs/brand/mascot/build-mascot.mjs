// ROUND 1 (flat, superseded by the owner's 2.5D direction, brief 0.16). Kept as a record and as a
// geometry starting point for round 2. Builds the refined flat draft C from one parametric drawing.
// Run from apps/landas2:  node docs/brand/mascot/build-mascot.mjs
// Writes (all under docs/brand/mascot/drafts/): c-refined.svg, c-refined-16.svg (16 px hint),
//         c-refined-mono.svg (one colour), poses-round1/*.svg. Nothing is written to src/.
// Artwork: CC BY 4.0, "LANDAS pawikan mascot" by the LANDAS project.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = resolve(here, '../../..');
const out = (p, s) => { const f = resolve(app, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, s); console.log(p, s.length, 'bytes'); };

// Classes are prefixed (pw-) and there are no ids, so several copies can sit inline on one page.
// Colours come from the specimen tokens; the hex fallbacks are the light theme for <img> use.
const STYLE = '<style>.pw-b{fill:var(--pawikan,#2F5E5C)}.pw-s{fill:var(--pawikan-shell,#4C7B76)}'
  + '.pw-k{fill:none;stroke:var(--pawikan,#2F5E5C);stroke-width:2.5;stroke-linecap:round}'
  + '.pw-e{fill:none;stroke:var(--pawikan-eye,#FAFBF7);stroke-width:2;stroke-linecap:round}'
  + '.pw-d{fill:var(--pawikan-eye,#FAFBF7)}.pw-g{fill:var(--pawikan-ground,#E2E6DC)}'
  + '.pw-u{fill:var(--pawikan-shell,#4C7B76)}</style>';

// Shared shapes (side view, facing right, unrotated; the 96 grid, eye stroke 2 = icon stroke).
const SHELL = 'M13 53C15 41 30 33 46 33C61 33 73 40 79 49C72 56 54 60 40 60C28 60 17 59 14 57C13 56 12.8 54.5 13 53Z';
const PLATES = 'M19 52C21 43 33 38 46 38C58 38 68 43 73 49C66 53 52 55 40 55C30 55 22 54.5 19 52Z';
const SEAMS = 'M35 39Q33 47 34 55M56 38.5Q57.5 46 56 53.5';
const FRONT = 'M70 54C66 64 56 74 46 79C43 80.5 41 78 43.5 76C51 69 57 61 61 54Z';
const BACK = 'M22 56C18 60.5 12.5 63.5 8.5 64C6.2 64.3 5.8 62 7.8 61C11.5 59 15 56.8 17.5 54Z';
const NECK = '<ellipse cx="77.5" cy="48.6" rx="6.5" ry="4.8"/>';
const HEAD = '<ellipse cx="85" cy="47" rx="9" ry="7.2"/>';
const EYE_OPEN = '<circle class="pw-d" cx="87.6" cy="44.8" r="1.6"/>';
const EYE_SHUT = '<path class="pw-e" d="M85.8 45.4q1.8 1.5 3.6 0"/>';
const EYE_UP = '<circle class="pw-d" cx="88" cy="43.8" r="1.6"/>';
const SMILE = '<path class="pw-e" d="M89.4 50.6q1.3.7 2.6-.3"/>';
const bubbles = (pts) => `<g class="pw-bubbles">${pts.map(([x, y, r]) => `<circle class="pw-u" cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`;

// One figure. Pose knobs: body tilt, head tilt (about the neck), front flipper angle (about the shoulder),
// eye, extras (ground, bubbles), and a frame offset for optical centring.
function turtle({ label, tilt = -8, head = 0, flip = 0, back = 0, eye = EYE_OPEN, mouth = '', ground = false, extra = '', dx = 0, dy = 0 }) {
  const g = ground ? '<ellipse class="pw-g" cx="48" cy="84" rx="38" ry="4"/>' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="${label}">${STYLE}${g}`
    + `<g class="pw-body" transform="translate(${dx} ${dy}) rotate(${tilt} 48 52)">`
    + `<path class="pw-b pw-flip-back" d="${BACK}"${back ? ` transform="rotate(${back} 19 55)"` : ''}/>`
    + `<path class="pw-b pw-flip-front" d="${FRONT}"${flip ? ` transform="rotate(${flip} 66 55)"` : ''}/>`
    + `<g class="pw-shell"><path class="pw-b" d="${SHELL}"/><path class="pw-s" d="${PLATES}"/><path class="pw-k" d="${SEAMS}"/></g>`
    + `<g class="pw-head"${head ? ` transform="rotate(${head} 76 50)"` : ''}><g class="pw-b">${NECK}${HEAD}</g>${eye}${mouth}</g>`
    + `</g>${extra}</svg>\n`;
}

// The mark: gliding forward and a little upward, awake, calm. Centred optically in the 96 box.
out('docs/brand/mascot/drafts/c-refined.svg', turtle({ label: 'LANDAS sea turtle', dx: -1, dy: -6 }));

// Poses (stills; the motion task animates the named groups).
const P = 'docs/brand/mascot/drafts/poses-round1/';
out(P + 'idle.svg', turtle({ label: 'Sea turtle, awake and calm', dx: -1, dy: -6 }));
out(P + 'sleeping.svg', turtle({ label: 'Sea turtle asleep on the ground', tilt: 2, head: 20, flip: 40, back: -10, eye: EYE_SHUT, ground: true, dx: 0, dy: 19,
  extra: bubbles([[90, 58, 1.6], [87, 50, 2.2], [91, 41, 2.8]]) }));
out(P + 'empty.svg', turtle({ label: 'Sea turtle resting, eyes closed', tilt: 0, head: 2, flip: 34, back: -8, eye: EYE_SHUT, ground: true, dx: -4, dy: 19,
  extra: bubbles([[88, 48, 1.6], [85, 40, 2.2], [89, 31, 2.8]]) }));
out(P + 'thinking.svg', turtle({ label: 'Sea turtle looking up, thinking', tilt: -4, head: -14, flip: 10, eye: EYE_UP, dx: -4, dy: 0,
  extra: bubbles([[83, 26, 1.6], [87, 18, 2.2], [82, 9, 2.8]]) }));
out(P + 'explaining.svg', turtle({ label: 'Sea turtle explaining, flipper raised', tilt: -4, head: 6, flip: -72, dx: -3, dy: -4 }));
out(P + 'success.svg', turtle({ label: 'Sea turtle arrived, head lifted, small smile', tilt: -6, head: -16, flip: 6, mouth: SMILE, dx: -3, dy: 0 }));

// 16 px hint: one colour, no eyes, no plates; head and flippers thickened so they survive at 2 to 3 px.
out('docs/brand/mascot/drafts/c-refined-16.svg',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="LANDAS sea turtle"><g fill="currentColor" transform="translate(-1 -6) rotate(-8 48 52)">'
  + '<path d="M70 52C66 64 57 75 47 81C42 84 37.5 79.5 42 76C49 70 54 62 57 53Z"/>'
  + '<path d="M23 54C19 60 13 65 8 66C3.5 67 2.5 61 6.5 59.5C11 57.5 14 55 16 52Z"/>'
  + '<path d="M12 53C14 40 30 31 46 31C62 31 75 39 81 49C73 57 55 62 40 62C28 62 16 61 13 58C12 57 11.8 55 12 53Z"/>'
  + '<ellipse cx="78" cy="50" rx="8" ry="7"/><ellipse cx="85.5" cy="46.5" rx="10.5" ry="9"/></g></svg>\n');

// One colour: the silhouette in currentColor with the plate seams and the eye cut out (mask), for
// monochrome icons, stamps and print.
out('docs/brand/mascot/drafts/c-refined-mono.svg',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="LANDAS sea turtle"><defs><mask id="pw-m">'
  + '<rect width="96" height="96" fill="#fff"/><g transform="translate(-1 -6) rotate(-8 48 52)" fill="none" stroke="#000" stroke-linecap="round" stroke-width="2.5">'
  + `<path d="${PLATES.replace(/Z$/, '')}" stroke-width="2"/><path d="${SEAMS}"/><circle cx="87.6" cy="44.8" r="1.6" fill="#000" stroke="none"/></g></mask></defs>`
  + `<g fill="currentColor" mask="url(#pw-m)" transform="translate(-1 -6) rotate(-8 48 52)"><path d="${BACK}"/><path d="${FRONT}"/><path d="${SHELL}"/>${NECK}${HEAD}</g></svg>\n`);
