// Writes docs/brand/logo/index.html: every logo and icon output at real sizes on the light, dark and low-glare grounds,
// the safe zones drawn over the maskable and Android icons, the favicon in a tab-sized preview, the splash, and the
// measured sizes. Run after build-logo.mjs:   node pipeline/brand/build-logo-sheet.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const OUT = 'docs/brand/logo';
const n = JSON.parse(readFileSync(`${OUT}/numbers.json`, 'utf8'));
const G = { light: '#F0F0EB', dark: '#0B1020', lowglare: '#080B14' };
const SURF = { light: '#FAFAF7', dark: '#121A2E', lowglare: '#0F1422' };
const INK = { light: '#1A1C23', dark: '#E6EAF2', lowglare: '#D8D3C6' };
const NAME = { light: 'Light', dark: 'Dark', lowglare: 'Low glare' };
const kb = (b) => `${(b / 1024).toFixed(1)} KB`;
const P = '../../../public';
const monoSvg = readFileSync(`${OUT}/logo-mono.svg`, 'utf8');
const monoCompact = readFileSync(`${OUT}/logo-mono-compact.svg`, 'utf8');
const inlineMono = (svg, fill, w, id) => svg.replace(/#1A1C23/g, fill).replace(/landas-logo-mono(-compact)?-k/g, id)
  .replace(/ width="[\d.]+" height="[\d.]+"/, ` width="${w}" style="height:auto;display:block;max-width:100%"`);
const geo = n.logo.geometry;
// clear space = the wordmark's cap height; minimum sizes (see README)
const capPerPx = (g, w) => g.cap * w / g.W;

const themes = ['light', 'dark', 'lowglare'];
const logoRows = themes.map((t) => `
<section class="ground" style="--g:${G[t]};--s:${SURF[t]};--i:${INK[t]}">
  <h3>${NAME[t]} ground</h3>
  <div class="row">
    <figure><img src="logo-${t}.svg" width="360" alt=""><figcaption>with tagline, 360 px wide</figcaption></figure>
    <figure><img src="logo-${t}.svg" width="300" alt=""><figcaption>300 px</figcaption></figure>
    <figure><img src="logo-${t}.svg" width="250" alt=""><figcaption>250 px (smallest with tagline)</figcaption></figure>
  </div>
  <div class="row">
    <figure><img src="logo-${t}-compact.svg" style="height:48px" alt=""><figcaption>compact, 48 px tall</figcaption></figure>
    <figure><img src="logo-${t}-compact.svg" style="height:32px" alt=""><figcaption>32 px</figcaption></figure>
    <figure><img src="logo-${t}-compact.svg" style="height:24px" alt=""><figcaption>24 px (smallest in colour)</figcaption></figure>
    <figure>${inlineMono(monoCompact, INK[t], 128, `m-${t}-a`)}<figcaption>one-colour, 128 px wide</figcaption></figure>
    <figure>${inlineMono(monoCompact, INK[t], 96, `m-${t}-b`)}<figcaption>one-colour, 96 px (smallest)</figcaption></figure>
  </div>
  <div class="row">
    <figure>${inlineMono(monoSvg, INK[t], 300, `m-${t}-c`)}<figcaption>one-colour with tagline, 300 px</figcaption></figure>
  </div>
</section>`).join('');

const mask = (shape) => ({ circle: 'border-radius:50%', squircle: 'border-radius:30%', rounded: 'border-radius:16%', teardrop: 'border-radius:50% 50% 50% 16%' })[shape];
const masked = (src, size) => ['circle', 'squircle', 'rounded', 'teardrop'].map((s) => `<figure><img src="${src}" width="${size}" height="${size}" style="${mask(s)}" alt=""><figcaption>${s}</figcaption></figure>`).join('');
const tint = [['#3F4A3A', '#D8E8C8'], ['#5A3E36', '#F6DDD2'], ['#203A55', '#D3E4F5'], ['#E3E8E0', '#2A332E']];

const iconRow = (src, sizes, extra = '') => sizes.map((s) => `<figure><img src="${src}" width="${s}" height="${s}" ${extra} alt=""><figcaption>${s} px</figcaption></figure>`).join('');
const numbersRows = [
  ...Object.entries(n.icons).map(([f, v]) => `<tr><td>${f.replace('public/', '')}</td><td>${v.size} × ${v.size}</td><td>${kb(v.bytes)}</td><td>${v.turtleRadiusPct ? `turtle circle ${v.turtleRadiusPct}%` : 'one-colour drawing, alpha only'}; quantisation error ${v.meanError}/255 (unquantised PNG ${kb(v.unquantised)})</td></tr>`),
  `<tr><td>favicon.svg</td><td>vector</td><td>${n.favicon.svg.bytes} B (${n.favicon.svg.gzip} B gzip)</td><td>the simple drawing, dark-scheme tones</td></tr>`,
  `<tr><td>favicon.ico</td><td>16, 32, 48</td><td>${kb(n.favicon.ico.bytes)}</td><td>PNG entries</td></tr>`,
  ...Object.entries(n.logo).filter(([f]) => f.endsWith('.svg')).map(([f, v]) => `<tr><td>${f.replace(`${OUT}/`, '')}</td><td>viewBox ${v.viewBox.join(' × ')}</td><td>${kb(v.bytes)} (${kb(v.gzip)} gzip)</td><td>${f.includes('mono') ? 'one colour, all vector' : 'all vector: the v2 mark and the outlined wordmark'}</td></tr>`),
  `<tr><td>splash (inline CSS + HTML)</td><td>${n.splash.markCss[0]} px mark</td><td>${kb(n.splash.total.bytes)} (${kb(n.splash.total.gzip)} gzip)</td><td>the vector mark and the wordmark inline; nothing fetched</td></tr>`,
  ...Object.entries(n.android).map(([d, v]) => `<tr><td>android mipmap-${d}</td><td>${v.px} × ${v.px}</td><td>${kb(v['ic_launcher_foreground.png'] + v['ic_launcher_background.png'] + v['ic_launcher_monochrome.png'] + v['ic_launcher.png'])}</td><td>foreground ${v['ic_launcher_foreground.png']} B, background ${v['ic_launcher_background.png']} B, monochrome ${v['ic_launcher_monochrome.png']} B, legacy ${v['ic_launcher.png']} B</td></tr>`),
].join('\n');
const AND = 'android/res/mipmap-xxxhdpi';

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Landas logo and icons</title>
<link rel="icon" href="${P}/favicon.svg" type="image/svg+xml">
<style>
  @font-face { font-family: Atkinson; src: url(${P}/fonts/atkinson-hyperlegible-next-latin.woff2) format('woff2'); font-weight: 200 800; }
  :root { color-scheme: light; font: 16px/1.5 Atkinson, system-ui, sans-serif; color: #1A1C23; background: #F0F0EB; }
  body { margin: 0; padding: 32px clamp(16px, 4vw, 56px) 64px; max-width: 1280px; }
  h1 { font-size: 32px; font-weight: 800; margin: 0 0 4px; } h2 { font-size: 22px; margin: 48px 0 8px; } h3 { font-size: 16px; margin: 0 0 12px; color: var(--i); }
  p { max-width: 70ch; margin: 0 0 12px; color: #46524F; }
  .ground { background: var(--g); color: var(--i); border-radius: 16px; padding: 24px; margin: 16px 0; }
  .ground figcaption { color: color-mix(in srgb, var(--i) 70%, var(--g)); }
  .row { display: flex; flex-wrap: wrap; gap: 24px 32px; align-items: flex-end; margin-bottom: 20px; }
  .ground img, .ground svg, .panel img { max-width: 100%; height: auto; }
  .ground figure, .panel figure { max-width: 100%; }
  figure { margin: 0; display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
  figcaption { font-size: 13px; color: #46524F; }
  .panel { background: #FAFBF7; border: 1px solid #D3D8CE; border-radius: 16px; padding: 24px; margin: 16px 0; }
  .zone { position: relative; display: inline-block; line-height: 0; }
  .zone svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .clear { position: relative; display: inline-block; padding: var(--c); outline: 1px dashed #B83A14; background: repeating-linear-gradient(45deg, #F6E1D8 0 4px, transparent 4px 8px); }
  .clear img { display: block; background: #F0F0EB; }
  .tabs { display: flex; gap: 2px; padding: 8px; border-radius: 12px; }
  .tab { display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px; border-radius: 10px 10px 0 0; font: 12px system-ui, sans-serif; min-width: 180px; }
  .tab img { width: 16px; height: 16px; }
  .mono-tint { width: 96px; height: 96px; border-radius: 50%; display: grid; place-items: center; }
  .mono-tint i { width: 96px; height: 96px; display: block; -webkit-mask: url(${AND}/ic_launcher_monochrome.png) center / 144px 144px no-repeat; mask: url(${AND}/ic_launcher_monochrome.png) center / 144px 144px no-repeat; }
  .home { display: flex; flex-wrap: wrap; gap: 24px; padding: 24px; border-radius: 16px; background: linear-gradient(160deg, #2C3E50, #4A6A5C); }
  .home figcaption { color: #E6EAF2; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; } td, th { text-align: left; padding: 6px 8px; border-bottom: 1px solid #D3D8CE; vertical-align: top; }
  .scroll { overflow-x: auto; }
  iframe { border: 1px solid #D3D8CE; border-radius: 16px; background: #fff; }
  code { font-size: 14px; }
</style>
</head>
<body>
<h1>Landas logo and icons</h1>
<p>The mark is the vector v2 pawikan (<code>public/icons/mark.svg</code>, the same drawing as the app's turtle), inlined
as vector in every colour lockup; the one-colour versions and the favicon use its simple drawing
(<code>public/favicon.svg</code>). The wordmark is <strong>Landas</strong> in Fraunces at 600, the header's face and weight,
outlined, tracking -0.02em. Tagline: <strong>${n.tagline}</strong> (Atkinson Hyperlegible Next Medium, sized to the
wordmark's width). Built by <code>node pipeline/brand/build-logo.mjs</code>; rules in <code>README.md</code> beside this page.</p>

<h2>Logo on the three grounds</h2>
${logoRows}

<h2>Clear space and minimum size</h2>
<div class="panel">
  <div class="row">
    <figure><span class="clear" style="--c:${(capPerPx(geo.tagline, 360)).toFixed(1)}px"><img src="logo-light.svg" width="360" alt=""></span><figcaption>clear space on every side = the height of the capital L (dashed: the keep-out area)</figcaption></figure>
    <figure><span class="clear" style="--c:${(capPerPx(geo.compact, 48 * geo.compact.W / geo.compact.H)).toFixed(1)}px"><img src="logo-light-compact.svg" style="height:48px" alt=""></span><figcaption>compact: the same rule</figcaption></figure>
  </div>
</div>

<h2>PWA icons ("any", purpose any)</h2>
<div class="panel"><div class="row">${iconRow(`${P}/icons/icon-512.png`, [192, 96, 48])}${iconRow(`${P}/icons/icon-192.png`, [32])}</div></div>

<h2>Maskable icons, with the safe zone</h2>
<p>Red circle: the 40% safe zone (W3C manifest). Dashed circle: the 32% circle the whole turtle, shadow included, is
placed in. Below: the same icon under four launcher masks.</p>
<div class="panel"><div class="row">
  <figure><span class="zone"><img src="${P}/icons/icon-512-maskable.png" width="320" height="320" alt=""><svg viewBox="0 0 512 512"><circle cx="256" cy="256" r="204.8" fill="none" stroke="#B83A14" stroke-width="3"/><circle cx="256" cy="256" r="163.84" fill="none" stroke="#1A1C23" stroke-width="2" stroke-dasharray="8 6"/></svg></span><figcaption>512 maskable at 320 px</figcaption></figure>
  <figure><span class="zone"><img src="${P}/icons/icon-192-maskable.png" width="192" height="192" alt=""><svg viewBox="0 0 192 192"><circle cx="96" cy="96" r="76.8" fill="none" stroke="#B83A14" stroke-width="1.5"/></svg></span><figcaption>192 maskable, real size</figcaption></figure>
</div><div class="row">${masked(`${P}/icons/icon-512-maskable.png`, 96)}${masked(`${P}/icons/icon-192-maskable.png`, 48)}</div></div>

<h2>Android adaptive icon layers</h2>
<p>108 dp layers (432 px at xxxhdpi). Outer dashed square: the 72 dp area a mask can show. Red circle: the 66 dp safe
zone that is never clipped. The foreground has no shadow (Android asks for clean edges); the turtle fills a 62 dp
circle.</p>
<div class="panel"><div class="row">
  <figure><span class="zone" style="background:url(${AND}/ic_launcher_background.png) 0 0/100% 100%"><img src="${AND}/ic_launcher_foreground.png" width="288" height="288" alt=""><svg viewBox="0 0 108 108"><rect x="18" y="18" width="72" height="72" fill="none" stroke="#1A1C23" stroke-width=".5" stroke-dasharray="2 1.5"/><circle cx="54" cy="54" r="33" fill="none" stroke="#B83A14" stroke-width=".8"/></svg></span><figcaption>background + foreground, 432 px shown at 288</figcaption></figure>
  <figure><span class="zone" style="background:#888"><img src="${AND}/ic_launcher_foreground.png" width="144" height="144" alt=""><svg viewBox="0 0 108 108"><circle cx="54" cy="54" r="33" fill="none" stroke="#B83A14" stroke-width="1"/></svg></span><figcaption>foreground alone</figcaption></figure>
  <figure><span class="zone" style="background:#888"><img src="${AND}/ic_launcher_monochrome.png" width="144" height="144" alt=""><svg viewBox="0 0 108 108"><circle cx="54" cy="54" r="33" fill="none" stroke="#B83A14" stroke-width="1"/></svg></span><figcaption>monochrome layer</figcaption></figure>
</div>
<div class="home">
  ${['50%', '30%', '16%'].map((r) => `<figure><span style="display:block;width:72px;height:72px;border-radius:${r};overflow:hidden;background:url(${AND}/ic_launcher_background.png) center/108px 108px"><img src="${AND}/ic_launcher_foreground.png" width="108" height="108" style="margin:-18px" alt=""></span><figcaption>mask ${r}</figcaption></figure>`).join('')}
  ${tint.map(([bg, fg]) => `<figure><span class="mono-tint" style="background:${bg};width:72px;height:72px"><i style="background:${fg};width:72px;height:72px;-webkit-mask-size:108px 108px;mask-size:108px 108px"></i></span><figcaption>themed (Android 13+)</figcaption></figure>`).join('')}
  <figure><img src="${AND}/../mipmap-xxxhdpi/ic_launcher.png" width="48" height="48" alt=""><figcaption>legacy 48 dp</figcaption></figure>
</div></div>

<h2>Apple touch icon and monochrome</h2>
<div class="panel"><div class="row">
  <figure><img src="${P}/icons/apple-touch-icon.png" width="180" height="180" style="border-radius:22.5%" alt=""><figcaption>180, as iOS masks it</figcaption></figure>
  <figure><img src="${P}/icons/apple-touch-icon.png" width="60" height="60" style="border-radius:22.5%" alt=""><figcaption>60 pt home screen</figcaption></figure>
  <figure><span class="zone" style="background:#46524F"><img src="${P}/icons/icon-monochrome-512.png" width="128" height="128" alt=""></span><figcaption>manifest monochrome (alpha only)</figcaption></figure>
</div></div>

<h2>Favicon</h2>
<div class="panel">
  <div class="tabs" style="background:#DEE1E6"><span class="tab" style="background:#fff"><img src="${P}/favicon.svg" alt="">Landas</span><span class="tab"><img src="${P}/favicon.ico" alt="">favicon.ico</span></div>
  <div class="tabs" style="background:#202124;margin-top:12px"><span class="tab" style="background:#35363A;color:#E8EAED"><img src="${P}/favicon.svg" alt="">Landas (dark browser; the tones lighten when the system is dark)</span></div>
  <div class="row" style="margin-top:16px">${iconRow(`${P}/favicon.svg`, [16, 24, 32, 64])}</div>
</div>

<h2>Splash</h2>
<p>Pure HTML and CSS inside <code>#root</code>: the ground paints at once; the turtle and wordmark fade in after
400 ms, so a fast start shows nothing extra. The first render of the app replaces it. Below: the test page held
open (the app is told to wait).</p>
<div class="row">
  <figure><iframe src="splash-test.html?hold=600000" width="320" height="560" title="Splash preview" loading="eager"></iframe><figcaption>splash, system light theme</figcaption></figure>
  <figure><img src="shots/splash-dark-390.png" width="260" alt="The splash in the dark theme"><figcaption>splash, system dark theme (screenshot)</figcaption></figure>
</div>

<h2>Measured sizes</h2>
<div class="scroll"><table><thead><tr><th>File</th><th>Size</th><th>Bytes</th><th>Notes</th></tr></thead><tbody>
${numbersRows}
</tbody></table></div>

</body>
</html>
`;
writeFileSync(`${OUT}/index.html`, html);
console.log(`wrote ${OUT}/index.html (${html.length} bytes)`);
