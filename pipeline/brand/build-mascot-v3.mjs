// T051: build the round 3 pawikan (matte Blender render) from scratch: renders, stills, loops, icons, small drawing.
// Run from the app root:
//   node pipeline/brand/build-mascot-v3.mjs            # render (headless Blender, isolated profile) and encode
//   node pipeline/brand/build-mascot-v3.mjs --encode   # encode only, from the render cache in .factory/tmp/mascot-v3
//   node pipeline/brand/build-mascot-v3.mjs --resume   # render only what the cache is missing (an interrupted run), then encode
// Blender runs only headless with --factory-startup and BLENDER_USER_RESOURCES=.factory/blender-profile.
// Encoding uses sharp (pinned devDependency). Outputs: src/ui/mascot/, public/icons/, public/favicon.svg, and the
// loop measurements in docs/brand/mascot/drafts-v3/final/ (strips, animated WebP for comparison, numbers.json).
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync, rmSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';

const root = process.cwd();
const BLENDER = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const SCRIPT = 'pipeline/brand/pawikan3_blender.py';
const CACHE = '.factory/tmp/mascot-v3';
const OUT = 'src/ui/mascot';
const FINAL = 'docs/brand/mascot/drafts-v3/final';
const THEMES = ['light', 'dark', 'lowglare'];
// Loops: frames and per-frame timing (ms). Slow and calm (DESIGN sections 8 and 15).
export const LOOPS = {
  breathe: { frames: 12, ms: 4000 / 12 },             // one 4 s breath, seamless
  sleep: { frames: 12, ms: 5000 / 12 },               // chin down, one 5 s breath; "z z z" is drawn in CSS
  blink: { frames: 4, ms: [120, 40, 60, 40] },        // awake: open (held by the player 6-10 s), closing, shut, opening
  nod: { frames: 10, ms: 60 },                        // 600 ms, once per event
  lift: { frames: 12, ms: 100 },                      // the gentle reaction: 1.2 s, once
};
const FRAME = 240;                                    // loop frame size: 120 CSS px at 2x
const encodeOnly = process.argv.includes('--encode');
const resume = process.argv.includes('--resume');      // keep the render cache; render only what is missing
const have = f => resume && existsSync(f);

function blender(args) {
  const r = spawnSync(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', SCRIPT, '--', ...args], {
    env: { ...process.env, BLENDER_USER_RESOURCES: resolve(root, '.factory/blender-profile') }, encoding: 'utf8', maxBuffer: 1 << 26,
  });
  const lines = (r.stdout + r.stderr).split('\n').filter(l => /PAWIKAN3|Error|Traceback/.test(l));
  console.log(lines.join('\n'));
  if (r.status !== 0) throw new Error('blender failed: ' + args.join(' '));
  return lines.join('\n');
}

const log = [];
if (!encodeOnly) {
  if (!resume) rmSync(CACHE, { recursive: true, force: true });
  mkdirSync(`${CACHE}/loops`, { recursive: true });
  if (resume && existsSync(`${CACHE}/render-log.txt`)) log.push(...readFileSync(`${CACHE}/render-log.txt`, 'utf8').split('\n').filter(Boolean));
  const step = args => { log.push(blender(args)); writeFileSync(`${CACHE}/render-log.txt`, log.join('\n')); };  // saved after every step
  for (const t of THEMES) {
    if (!have(`${CACHE}/rest-${t}.png`)) step(['--draft', 'B', '--theme', t, '--size', '768', '--samples', '64', '--out', `${CACHE}/rest-${t}.png`]);
    if (!have(`${CACHE}/heading-${t}.png`)) step(['--draft', 'D', '--theme', t, '--size', '1024', '--samples', '64', '--out', `${CACHE}/heading-${t}.png`]);
    for (const [l, spec] of Object.entries(LOOPS))   // a loop counts as done when its last frame exists
      if (!have(`${CACHE}/loops/${l}-${t}-${String(spec.frames - 1).padStart(2, '0')}.png`))
        step(['--draft', 'B', '--theme', t, '--size', '384', '--samples', '32', '--loop', l, '--outdir', `${CACHE}/loops`]);
  }
  if (!have(`${CACHE}/mask/d-shell.png`)) blender(['--draft', 'D', '--mask', `${CACHE}/mask`]);
  if (!have(`${CACHE}/pawikan.glb`)) step(['--draft', 'B', '--theme', 'light', '--glb', `${CACHE}/pawikan.glb`]);
  for (const f of readdirSync(`${CACHE}/loops`)) if (f.endsWith('.sil.png')) rmSync(`${CACHE}/loops/${f}`);   // leftovers of an interrupted run
}

// ---------- helpers ----------
async function rgba(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
// figure box (alpha > 50%: the light theme's shadow is capped at 42%, so only the figure counts), normalised 0..1
async function figureBox(files) {
  let b = [1, 1, 0, 0];
  for (const f of files) {
    const { data, w, h } = await rgba(f);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 128) {
      b = [Math.min(b[0], x / w), Math.min(b[1], y / h), Math.max(b[2], (x + 1) / w), Math.max(b[3], (y + 1) / h)];
    }
  }
  return b;
}
// a square crop around the figure; margin 1.22 leaves 9% a side, clear of the 7% edge fade below; drop moves the
// square down (room for the shadow under the side view; 0 for the top-down icon pose, or the fade eats the shell)
function squareCrop(b, margin = 1.22, drop = 0.06) {
  const w = b[2] - b[0], h = b[3] - b[1];
  const side = Math.min(1, Math.max(w, h) * margin);
  let cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2 + h * drop;
  cx = Math.min(Math.max(cx, side / 2), 1 - side / 2); cy = Math.min(Math.max(cy, side / 2), 1 - side / 2);
  return [cx - side / 2, cy - side / 2, side];
}
// crop, resize, and fade alpha to zero over the outer 7% so the soft shadow never ends on a visible edge
async function frame(file, crop, size) {
  const m = await sharp(file).metadata();
  const left = Math.round(crop[0] * m.width), top = Math.round(crop[1] * m.height), side = Math.round(crop[2] * m.width);
  const { data, info } = await sharp(file).extract({ left, top, width: Math.min(side, m.width - left), height: Math.min(side, m.height - top) })
    .resize(size, size, { kernel: 'lanczos3', fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const f = size * 0.07;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.min(x + 0.5, y + 0.5, size - x - 0.5, size - y - 0.5);
    if (d < f) { const i = (y * size + x) * 4 + 3; const k = d / f; data[i] = Math.round(data[i] * k * k * (3 - 2 * k)); }
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
}
const AVIF = { quality: 62, effort: 7, chromaSubsampling: '4:4:4' };
const WEBP = { quality: 84, alphaQuality: 90, effort: 6, smartSubsample: true };
const bytes = f => statSync(f).size;
const gz = f => gzipSync(readFileSync(f), { level: 9 }).length;

mkdirSync(OUT, { recursive: true }); mkdirSync(FINAL, { recursive: true }); mkdirSync('public/icons', { recursive: true });
const sizes = {};
const put = async (img, base, fmts) => {
  for (const fm of fmts) {
    const file = `${base}.${fm}`;
    if (fm === 'avif') await img.clone().avif(AVIF).toFile(file);
    if (fm === 'webp') await img.clone().webp(WEBP).toFile(file);
    if (fm === 'png') await img.clone().png({ palette: true, quality: 92, effort: 10, compressionLevel: 9 }).toFile(file);
    sizes[file] = bytes(file);
  }
};

// ---------- stills: one render per theme per pose, @1x/@2x sizes, AVIF + WebP, PNG fallback at the largest ----------
const loopFiles = (l, t) => Array.from({ length: LOOPS[l].frames }, (_, i) => `${CACHE}/loops/${l}-${t}-${String(i).padStart(2, '0')}.png`);
const restBox = squareCrop(await figureBox([`${CACHE}/rest-light.png`, ...Object.keys(LOOPS).flatMap(l => loopFiles(l, 'light'))]));
const headBox = squareCrop(await figureBox([`${CACHE}/heading-light.png`]), 1.2, 0);
for (const t of THEMES) {
  for (const s of [64, 128, 256]) await put(await frame(`${CACHE}/rest-${t}.png`, restBox, s), `${OUT}/pawikan-rest-${t}-${s}`, s === 256 ? ['avif', 'webp', 'png'] : ['avif', 'webp']);
  for (const s of [64, 128, 256, 512]) await put(await frame(`${CACHE}/heading-${t}.png`, headBox, s), `${OUT}/pawikan-heading-${t}-${s}`, s === 512 ? ['avif', 'webp', 'png'] : ['avif', 'webp']);
}

// ---------- loops: sprite strip (stepped by CSS steps()) vs animated WebP; keep the smaller, cheaper one ----------
const numbers = { loops: {}, stills: {}, icons: {} };
for (const [l, spec] of Object.entries(LOOPS)) {
  numbers.loops[l] = {};
  for (const t of THEMES) {
    const frames = [];
    for (const f of loopFiles(l, t)) frames.push(await (await frame(f, restBox, FRAME)).png().toBuffer());
    const strip = sharp({ create: { width: FRAME * frames.length, height: FRAME, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(frames.map((input, i) => ({ input, left: i * FRAME, top: 0 })));
    const stripBuf = await strip.png().toBuffer();
    await put(sharp(stripBuf), `${OUT}/pawikan-${l}-${t}-sprite`, ['avif', 'webp']);
    const delay = Array.isArray(spec.ms) ? spec.ms : frames.map(() => Math.round(spec.ms));
    // animated WebP, encoded only to compare against the strip: the light one is kept for the cost measurement, the rest stay in the cache
    const anim = t === 'light' ? `${FINAL}/${l}-light-animated.webp` : `${CACHE}/${l}-${t}-animated.webp`;
    await sharp(frames, { join: { animated: true } }).webp({ ...WEBP, loop: 0, delay }).toFile(anim);
    if (t === 'light') await sharp(stripBuf).resize({ width: Math.round(FRAME * frames.length / 2) }).png({ palette: true }).toFile(`${FINAL}/${l}-strip.png`);
    numbers.loops[l][t] = {
      frames: frames.length, frameSize: FRAME,
      spriteAvif: sizes[`${OUT}/pawikan-${l}-${t}-sprite.avif`], spriteWebp: sizes[`${OUT}/pawikan-${l}-${t}-sprite.webp`], animatedWebp: bytes(anim),
      decodedSpriteKB: Math.round(FRAME * FRAME * 4 * frames.length / 1024),
    };
  }
}

// ---------- app icons (light always; launchers are not ours to theme) ----------
const ground = (size, radius) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="g" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#FAFBF7"/><stop offset="1" stop-color="#DDE3D6"/></radialGradient></defs><rect width="${size}" height="${size}" rx="${radius}" fill="url(#g)"/></svg>`);
async function icon(size, radius, turtle, file) {
  const t = await (await frame(`${CACHE}/heading-light.png`, headBox, turtle)).png().toBuffer();
  const off = Math.round((size - turtle) / 2);
  const img = sharp(ground(size, radius)).composite([{ input: t, left: off, top: off }]);
  await img.png({ palette: true, quality: 90, effort: 10, compressionLevel: 9, dither: 0.6 }).toFile(file);
  numbers.icons[file] = bytes(file);
}
await icon(512, 112, 420, 'public/icons/icon-512.png');
await icon(192, 42, 158, 'public/icons/icon-192.png');
// maskable: full bleed; the turtle sits inside the central circle of radius 40% (web.dev safe zone)
await icon(512, 0, 330, 'public/icons/icon-512-maskable.png');

// ---------- the simple drawing for 16-24 px, measured from the render ----------
// A traced outline melts into a blob at 16 px, so the drawing is built from the render's own parts instead: the D pose
// is rendered as two masks (figure, shell); image moments fit an ellipse to the shell and to each limb that shows
// outside it. The head and paddles are then thickened so they survive at 16 px, the tail is dropped, and the result is
// written as a few rotated ellipses (crisp, tiny, two flat tones).
async function maskParts(figFile, shellFile) {
  const load = async f => { const { data, info } = await sharp(f).extractChannel(3).raw().toBuffer({ resolveWithObject: true }); return { d: data, W: info.width, H: info.height }; };
  const F = await load(figFile), Sh = await load(shellFile), { W, H } = F;
  const inS = (x, y) => x >= 0 && y >= 0 && x < W && y < H && Sh.d[y * W + x] > 128;
  const near = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (inS(x + dx, y + dy)) return true; return false; };
  const ellipse = pts => {   // uniform-ellipse fit: semi-axes are 2 * sqrt(eigenvalues of the covariance)
    const n = pts.length; let mx = 0, my = 0; for (const [x, y] of pts) { mx += x; my += y; } mx /= n; my /= n;
    let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of pts) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
    sxx /= n; syy /= n; sxy /= n;
    const tr = sxx + syy, q = Math.sqrt(Math.max(tr * tr / 4 - (sxx * syy - sxy * sxy), 0)), l1 = tr / 2 + q, l2 = tr / 2 - q;
    return { cx: mx, cy: my, a: 2 * Math.sqrt(l1), b: 2 * Math.sqrt(Math.max(l2, 0)), ang: Math.atan2(l1 - sxx, sxy) * 180 / Math.PI, area: n };
  };
  const shellPts = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inS(x, y)) shellPts.push([x, y]);
  const shell = ellipse(shellPts);
  const lab = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (F.d[y * W + x] > 128 && !near(x, y, 3)) lab[y * W + x] = 1;
  const limbs = [];
  for (let i = 0; i < W * H; i++) if (lab[i] === 1) {
    const stack = [i], pts = []; lab[i] = 2;
    while (stack.length) {
      const j = stack.pop(), x = j % W, y = (j / W) | 0; pts.push([x, y]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = ny * W + nx;
        if (nx >= 0 && nx < W && ny >= 0 && ny < H && lab[k] === 1) { lab[k] = 2; stack.push(k); }
      }
    }
    if (pts.length > shell.area * 0.004) limbs.push(ellipse(pts));   // drops the tail and edge slivers
  }
  return { shell, limbs };
}
const { shell: sh, limbs } = await maskParts(`${CACHE}/mask/d-figure.png`, `${CACHE}/mask/d-shell.png`);
// the head is the part furthest along the heading (up and to the right on screen)
const along = l => ((l.cx - sh.cx) - (l.cy - sh.cy)) / Math.SQRT2;
const head = limbs.reduce((m, l) => along(l) > along(m) ? l : m);
const shapes = [], SHELL = 0.86;
// distance from the shell centre to the (shrunk) shell's edge in a direction: each part is anchored there, so it
// overlaps the rim instead of floating
const edge = (ux, uy) => { const t = sh.ang * Math.PI / 180, p = ux * Math.cos(t) + uy * Math.sin(t), q = -ux * Math.sin(t) + uy * Math.cos(t);
  return SHELL / Math.sqrt((p / sh.a) ** 2 + (q / sh.b) ** 2); };
for (const l of limbs) {
  const dx = l.cx - sh.cx, dy = l.cy - sh.cy, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, e = edge(ux, uy);
  if (l === head) { const r = l.a * 1.05; shapes.push({ cx: sh.cx + ux * (e + r * 0.55), cy: sh.cy + uy * (e + r * 0.55), a: r, b: r, ang: 0, cls: 'b' }); continue; }
  const big = l.area > sh.area * 0.02;                     // fore paddles; the rest are the small rear flippers
  const a = l.a * (big ? 1.3 : 1.45), b = Math.max(l.b * (big ? 1.55 : 1.4), big ? 32 : 24);
  const t = l.ang * Math.PI / 180, reach = Math.abs(a * (Math.cos(t) * ux + Math.sin(t) * uy)) + b * Math.abs(-Math.sin(t) * ux + Math.cos(t) * uy) * 0.4;
  const off = e + reach * 0.55;                            // the paddle's inner end sits under the shell rim
  shapes.push({ cx: sh.cx + ux * off, cy: sh.cy + uy * off, a, b, ang: l.ang, cls: 'b' });
}
shapes.push({ cx: sh.cx, cy: sh.cy, a: sh.a * SHELL, b: sh.b * SHELL, ang: sh.ang, cls: 's' });
// fit every shape into a 64 box with 2 units of room
const ext = s => { const t = s.ang * Math.PI / 180, ex = Math.hypot(s.a * Math.cos(t), s.b * Math.sin(t)), ey = Math.hypot(s.a * Math.sin(t), s.b * Math.cos(t)); return [s.cx - ex, s.cy - ey, s.cx + ex, s.cy + ey]; };
const bb = shapes.map(ext).reduce((m, e) => [Math.min(m[0], e[0]), Math.min(m[1], e[1]), Math.max(m[2], e[2]), Math.max(m[3], e[3])]);
const k = 60 / Math.max(bb[2] - bb[0], bb[3] - bb[1]), ox = 32 - (bb[0] + bb[2]) / 2 * k, oy = 32 - (bb[1] + bb[3]) / 2 * k;
const r1 = v => +v.toFixed(1);
const svgShapes = shapes.map(s => `<ellipse class="pw16-${s.cls === 's' ? 'shell' : 'body'}" cx="${r1(s.cx * k + ox)}" cy="${r1(s.cy * k + oy)}" rx="${r1(s.a * k)}" ry="${r1(s.b * k)}"${s.ang ? ` transform="rotate(${r1(s.ang)} ${r1(s.cx * k + ox)} ${r1(s.cy * k + oy)})"` : ''}/>`).join('');
const small = (themed) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${themed}${svgShapes}</svg>\n`;
writeFileSync(`${OUT}/pawikan-16.svg`, small(`<style>.pw16-body{fill:var(--pw16-body,#5A8C85)}.pw16-shell{fill:var(--pw16-shell,#2F5E5C)}</style>`));
writeFileSync('public/favicon.svg', small(`<style>.pw16-body{fill:#5A8C85}.pw16-shell{fill:#2F5E5C}@media (prefers-color-scheme:dark){.pw16-body{fill:#86BCB2}.pw16-shell{fill:#5A948B}}</style>`));
for (const f of [`${OUT}/pawikan-16.svg`, 'public/favicon.svg']) sizes[f] = bytes(f);
numbers.small = { shapes: shapes.length, raw: bytes(`${OUT}/pawikan-16.svg`), gzip: gz(`${OUT}/pawikan-16.svg`) };
for (const [k, v] of Object.entries(sizes)) if (/pawikan-(rest|heading)/.test(k)) numbers.stills[k.replace(`${OUT}/`, '')] = v;
if (existsSync(`${CACHE}/pawikan.glb`)) numbers.glb = { bytes: bytes(`${CACHE}/pawikan.glb`), gzip: gz(`${CACHE}/pawikan.glb`) };
if (existsSync(`${CACHE}/render-log.txt`)) numbers.renderLog = readFileSync(`${CACHE}/render-log.txt`, 'utf8').split('\n').filter(Boolean);
writeFileSync(`${FINAL}/numbers.json`, JSON.stringify(numbers, null, 1) + '\n');
// manifest for the player (T048): files per theme, frame size, and per-frame timing in ms
const manifest = {
  licence: '"LANDAS pawikan mascot" by the LANDAS project, licensed CC BY 4.0',
  themes: THEMES, formats: ['avif', 'webp'],
  stills: {
    rest: { sizes: [64, 128, 256], fallbackPng: 256, file: 'pawikan-rest-{theme}-{size}.{format}' },
    heading: { sizes: [64, 128, 256, 512], fallbackPng: 512, file: 'pawikan-heading-{theme}-{size}.{format}' },
  },
  loops: Object.fromEntries(Object.entries(LOOPS).map(([l, s]) => [l, {
    file: `pawikan-${l}-{theme}-sprite.{format}`, frames: s.frames, frameSize: FRAME, cssSize: FRAME / 2,
    ms: Array.isArray(s.ms) ? s.ms : Array(s.frames).fill(Math.round(s.ms)),
    repeat: { breathe: 3, sleep: 'until hidden', blink: 'hold frame 0 for 6-10 s, at most 3 per visit', nod: 1, lift: 1 }[l],
  }])),
  small: 'pawikan-16.svg',
  reducedMotion: 'show the resting (or heading) still; no loops',
};
writeFileSync(`${OUT}/pawikan.json`, JSON.stringify(manifest, null, 1) + '\n');
console.log(JSON.stringify({ loops: numbers.loops, icons: numbers.icons, small: numbers.small, glb: numbers.glb }, null, 1));
console.log('files in', OUT, readdirSync(OUT).length);
