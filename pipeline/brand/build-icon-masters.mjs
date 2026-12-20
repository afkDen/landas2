// icon masters: render the 2.5D brand masters (headless Blender) and encode them. Run from the app root:
//   node pipeline/brand/build-icon-masters.mjs              # geometry, render every theme, encode, update the manifest
//   node pipeline/brand/build-icon-masters.mjs --encode     # encode only, from the render cache
//   node pipeline/brand/build-icon-masters.mjs --theme light [--only bench,shade]   # a partial render, for tuning
//
// 1. Geometry: each master icon's round 2 line drawing (docs/design/round2/icons/work/line/icons.mjs, the drawing
//    build-icons.mjs makes the flat sprite from) is laid out at GEOM_STROKE by the line engine's own layersOf, and
//    each layer is sampled into polylines in Chromium (SVGGeometryElement.getPointAtLength, so arcs and relative
//    commands are exact). Filled round parts (heads) are kept as discs. Written to data/build/icon-masters/geom.json.
// 2. Render: pipeline/brand/icon_master_blender.py, one Blender run per theme, Blender 5.2 headless with
//    --factory-startup and BLENDER_USER_RESOURCES=data/build/blender-profile (never attached to a running Blender).
//    384 px RGBA PNGs in data/build/icon-masters/<theme>/ (gitignored).
// 3. Encode (sharp): WebP and AVIF at 96 and 192 px, a palette PNG at 192 px, into src/ui/icons/masters/<theme>/.
// 4. Manifest: src/ui/icons/manifest.json `master25d` gets the file paths and `masterBudgets` the budgets; every
//    other field is left as build-icons.mjs wrote it (that script carries both fields over when it rebuilds).
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { ICONS as LINE, ALIASES } from '../../docs/design/round2/icons/work/line/icons.mjs';
import { layersOf } from '../../docs/design/round2/icons/work/line/kit.mjs';
import { MASTERS as FAMILY, GEOM_STROKE, THEMES, SIZES, PNG_SIZE, RENDER, OUT, PLATE, PALETTE, BUDGET, SOLID, DROP, TUBE_SCALE, ACCENT_PARTS, masterFiles } from './icon-masters-def.mjs';

const root = process.cwd();
const BLENDER = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const SCRIPT = 'pipeline/brand/icon_master_blender.py';
const CACHE = 'data/build/icon-masters';
const argv = process.argv.slice(2);
const opt = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : null);
const encodeOnly = argv.includes('--encode');
const themes = opt('--theme') ? [opt('--theme')] : THEMES;
const only = opt('--only') ? opt('--only').split(',') : null;
const MASTERS = Object.entries(FAMILY).filter(([id]) => !only || only.includes(id)).map(([id, group]) => ({ id, group }));
for (const { id } of MASTERS) if (!LINE[ALIASES[id] ?? id]) throw new Error(`no round 2 drawing for ${id}`);

// ---------------------------------------------------------------------------------------------------- 1. geometry
async function geometry() {
  // the drawing's layers, back to front; `lift` marks a part the flat icon sets in front of others with a clear band
  const parts = MASTERS.map(({ id, group }) => ({
    id, group,
    layers: layersOf(LINE[ALIASES[id] ?? id], GEOM_STROKE, 'outline')
      .map((l, i) => ({ name: l.n ?? String(i), k: l.k, d: l.d, tf: l.tf ?? null, lift: !!(l.gap || l.occ || l.cut || l.cutD) }))
      .filter((l) => !(DROP[id] ?? []).includes(l.name)),
  }));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" id="s"></svg>');
  const out = await page.evaluate(({ parts, SOLID }) => {
    const svg = document.getElementById('s');
    const STEP = 0.2, JUMP = 0.9;
    return parts.map(({ id, group, layers }) => {
      const lines = [], dots = [];
      for (const l of layers) {
        svg.innerHTML = `<path d="${l.d}"${l.tf ? ` transform="${l.tf}"` : ''}/>`;
        const el = svg.firstElementChild;
        const m = l.tf ? el.transform.baseVal.consolidate().matrix : null;
        const len = el.getTotalLength();
        const n = Math.max(2, Math.ceil(len / STEP));
        const runs = [];
        let cur = [], prev = null;
        for (let k = 0; k <= n; k++) {
          let p = el.getPointAtLength((len * k) / n);
          if (m) p = new DOMPoint(p.x, p.y).matrixTransform(m);
          const q = [Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000];
          if (prev && Math.hypot(q[0] - prev[0], q[1] - prev[1]) > JUMP) { runs.push(cur); cur = []; }
          if (!prev || Math.hypot(q[0] - prev[0], q[1] - prev[1]) > 1e-3) cur.push(q);
          prev = q;
        }
        runs.push(cur);
        // a solid slab: a layer the drawing fills (its outer edge given), or a shell listed in SOLID (centre line)
        const slab = l.k === 'solid' ? 'edge' : (SOLID[id] ?? []).includes(l.name) ? 'centre' : null;
        for (const pts of runs.filter((r) => r.length > 1)) {
          const a = pts[0], b = pts[pts.length - 1];
          const closed = Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.35;
          const ring = closed ? pts.slice(0, -1) : pts;
          if (slab === 'edge' && closed) {
            // a round filled part (a head) becomes a soft sphere
            const cx = ring.reduce((t, p) => t + p[0], 0) / ring.length, cy = ring.reduce((t, p) => t + p[1], 0) / ring.length;
            const rs = ring.map((p) => Math.hypot(p[0] - cx, p[1] - cy)), r = rs.reduce((t, v) => t + v, 0) / rs.length;
            if (rs.every((v) => Math.abs(v - r) < 0.08 * r)) { dots.push({ part: l.name, x: cx, y: cy, r, lift: l.lift }); continue; }
          }
          lines.push({ part: l.name, closed, slab: closed ? slab : null, lift: l.lift, pts: ring });
        }
      }
      return { id, group, lines, dots };
    });
  }, { parts, SOLID });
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
  const icons = geom.map((g) => ({ ...g, plate: PLATE[g.group], tube: TUBE_SCALE[g.id] ?? 1, accentParts: ACCENT_PARTS[g.id] ?? null }));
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
  if (!FAMILY[entry.id]) continue;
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
