// icon masters: render the 2.5D brand masters (headless Blender) and encode them. Run from the app root:
//   node pipeline/brand/build-icon-masters.mjs              # geometry, render every theme, encode, update the manifest
//   node pipeline/brand/build-icon-masters.mjs --encode     # encode only, from the render cache
//   node pipeline/brand/build-icon-masters.mjs --theme light [--only bench,shade]   # a partial render, for tuning
//
// 1. Geometry: each master icon's 16 render (icons-def.mjs, `x16` parts dropped) is sampled into polylines in
//    Chromium (SVGGeometryElement.getPointAtLength, so arcs and relative commands are exact), filled dots kept as
//    discs. Written to data/build/icon-masters/geom.json.
// 2. Render: pipeline/brand/icon_master_blender.py, one Blender run per theme, Blender 5.2 headless with
//    --factory-startup and BLENDER_USER_RESOURCES=data/build/blender-profile (never attached to a running Blender).
//    384 px RGBA PNGs in data/build/icon-masters/<theme>/ (gitignored).
// 3. Encode (sharp): WebP and AVIF at 96 and 192 px, a palette PNG at 192 px, into src/ui/icons/masters/<theme>/.
// 4. Manifest: src/ui/icons/manifest.json `master25d` gets the file paths (build-icons.mjs writes the same).
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { ICONS } from './icons-def.mjs';
import { THEMES, SIZES, PNG_SIZE, RENDER, OUT, PLATE, PALETTE, BUDGET, SOLID, ACCENT_PARTS, masterFiles } from './icon-masters-def.mjs';

const root = process.cwd();
const BLENDER = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const SCRIPT = 'pipeline/brand/icon_master_blender.py';
const CACHE = 'data/build/icon-masters';
const argv = process.argv.slice(2);
const opt = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : null);
const encodeOnly = argv.includes('--encode');
const themes = opt('--theme') ? [opt('--theme')] : THEMES;
const only = opt('--only') ? opt('--only').split(',') : null;
const MASTERS = ICONS.filter((i) => i.master25d && (!only || only.includes(i.id)));

// ---------------------------------------------------------------------------------------------------- 1. geometry
async function geometry() {
  const parts = MASTERS.map((i) => ({
    id: i.id, group: i.group,
    els: i.parts.filter((el) => !el.includes('data-x16="1"')).map((el) => el.replace(' data-x16="1"', '')),
  }));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" id="s"></svg>');
  const out = await page.evaluate((parts) => {
    const svg = document.getElementById('s');
    const STEP = 0.2, JUMP = 0.9;
    return parts.map(({ id, group, els }) => {
      const lines = [], dots = [];
      for (const [part, markup] of els.entries()) {
        svg.innerHTML = markup;
        const el = svg.firstElementChild;
        if (el.getAttribute('data-f') === '1' && el.tagName === 'circle') {
          dots.push({ part, x: +el.getAttribute('cx'), y: +el.getAttribute('cy'), r: +el.getAttribute('r') });
          continue;
        }
        const len = el.getTotalLength();
        const n = Math.max(2, Math.ceil(len / STEP));
        let cur = [];
        let prev = null;
        for (let k = 0; k <= n; k++) {
          const p = el.getPointAtLength((len * k) / n);
          const q = [Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000];
          if (prev && Math.hypot(q[0] - prev[0], q[1] - prev[1]) > JUMP) { lines.push({ part, pts: cur }); cur = []; }
          if (!prev || Math.hypot(q[0] - prev[0], q[1] - prev[1]) > 1e-3) cur.push(q);
          prev = q;
        }
        lines.push({ part, pts: cur });
      }
      return {
        id, group,
        lines: lines.filter((l) => l.pts.length > 1).map(({ part, pts }) => {
          const a = pts[0], b = pts[pts.length - 1];
          const closed = Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.35;
          return { part, closed, pts: closed ? pts.slice(0, -1) : pts };
        }),
        dots,
      };
    });
  }, parts);
  await browser.close();
  return out;
}

// ---------------------------------------------------------------------------------------------------- 2. render
function blender(args) {
  const r = spawnSync(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', SCRIPT, '--', ...args], {
    env: { ...process.env, BLENDER_USER_RESOURCES: resolve(root, 'data/build/blender-profile') }, encoding: 'utf8', maxBuffer: 1 << 26,
  });
  const lines = (r.stdout + r.stderr).split('\n').filter((l) => /ICONMASTER|Error|Traceback|line \d+/.test(l));
  console.log(lines.join('\n'));
  if (r.status !== 0) throw new Error('blender failed: ' + args.join(' '));
}

if (!encodeOnly) {
  mkdirSync(CACHE, { recursive: true });
  const geom = await geometry();
  const icons = geom.map((g) => ({ ...g, plate: PLATE[g.group], solid: SOLID[g.id] ?? [], accentParts: ACCENT_PARTS[g.id] ?? null }));
  writeFileSync(`${CACHE}/geom.json`, JSON.stringify({ icons, palette: PALETTE, size: RENDER }));
  for (const t of themes) {
    mkdirSync(`${CACHE}/${t}`, { recursive: true });
    blender(['--geom', resolve(root, `${CACHE}/geom.json`), '--theme', t, '--outdir', resolve(root, `${CACHE}/${t}`), '--size', String(RENDER)]);
  }
}

// ---------------------------------------------------------------------------------------------------- 3. encode
const report = [];
for (const t of themes) {
  mkdirSync(`${OUT}/${t}`, { recursive: true });
  for (const icon of MASTERS) {
    const src = `${CACHE}/${t}/${icon.id}.png`;
    if (!existsSync(src)) throw new Error(`missing render ${src}; run without --encode`);
    const f = masterFiles(icon.id)[t];
    for (const s of SIZES) {
      const img = () => sharp(src).resize(s, s, { kernel: 'lanczos3' });
      await img().webp({ quality: 86, alphaQuality: 90, effort: 6, smartSubsample: true }).toFile(f[`webp${s}`]);
      await img().avif({ quality: 62, effort: 7, chromaSubsampling: '4:4:4' }).toFile(f[`avif${s}`]);
    }
    await sharp(src).resize(PNG_SIZE, PNG_SIZE, { kernel: 'lanczos3' })
      .png({ palette: true, colours: 256, dither: 0.6, effort: 10, compressionLevel: 9 }).toFile(f.png192);
    const sizes = Object.fromEntries(Object.entries(f).map(([k, p]) => [k, statSync(p).size]));
    for (const [k, b] of Object.entries(sizes)) if (b > BUDGET[k]) console.warn(`over budget: ${f[k]} ${b} B > ${BUDGET[k]}`);
    report.push({ theme: t, id: icon.id, ...sizes });
  }
}

// ---------------------------------------------------------------------------------------------------- 4. manifest
const mp = 'src/ui/icons/manifest.json';
const manifest = JSON.parse(readFileSync(mp, 'utf8'));
for (const entry of manifest.icons) {
  const def = ICONS.find((i) => i.id === entry.id);
  if (!def?.master25d) continue;
  const files = masterFiles(entry.id);
  if (THEMES.every((t) => Object.values(files[t]).every((p) => existsSync(p)))) entry.master25d = files;
}
manifest.masterBudgets = BUDGET;
writeFileSync(mp, JSON.stringify(manifest, null, 2) + '\n');

const sum = (k) => report.reduce((a, r) => a + r[k], 0);
const max = (k) => Math.max(...report.map((r) => r[k]));
console.log(`icon masters: ${MASTERS.length} icons x ${themes.length} themes`);
for (const k of Object.keys(BUDGET)) console.log(`  ${k}: max ${max(k)} B, total ${sum(k)} B (budget ${BUDGET[k]} B each)`);
writeFileSync(`${CACHE}/sizes.json`, JSON.stringify(report, null, 1));
