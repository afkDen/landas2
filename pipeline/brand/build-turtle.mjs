// Run from the app root with node --import tsx pipeline/brand/build-turtle.mjs
import { writeFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { Pawikan } from '../../src/ui/Pawikan.tsx';

const xmlns = 'http://www.w3.org/2000/svg';
const mark = renderToStaticMarkup(
  createElement(
    'svg',
    { xmlns, viewBox: '0 0 256 256', role: 'img' },
    createElement('title', null, 'Landas'),
    createElement(Pawikan, { state: 'idle' }),
  ),
);
await writeFile('public/icons/mark.svg', mark);

// Pixel-sized cut. Keep the route wide enough for a single pixel at 16px.
const cut =
  '<path d="M10 17Q1 16 0 23Q4 24 10 20M20 17Q25 25 31 23Q30 18 20 16"/><path fill="#38499b" d="M3 17C5 5 19 3 23 14L21 18Q9 23 3 17"/><path stroke="#ffefbd" stroke-width="2.4" fill="none" stroke-linecap="round" d="M9 19C9 14 19 15 14 12Q12 11 14 9"/><path d="M19 18Q19 25 8 28Q12 16 19 18"/><circle cx="25" cy="13" r="7"/><circle cx="26" cy="13" r="1.6" fill="#112941"/>';
const favicon = `<svg xmlns="${xmlns}" viewBox="0 0 32 32" fill="#21af8d"><style>@media(prefers-color-scheme: dark){svg{fill:#5fdab1}path[fill]{fill:#7389ec}}</style>${cut}</svg>`;
await writeFile('public/favicon.svg', favicon);
const png = await sharp(Buffer.from(favicon), { density: 288 }).resize(32).png().toBuffer();
const header = Buffer.from('00000100010020200000010020000000000016000000', 'hex');
header.writeUInt32LE(png.length, 14);
await writeFile('public/favicon.ico', Buffer.concat([header, png]));

async function icon(file, side, scale, mono = false) {
  const offset = (1 - scale) * 128;
  const art = mono
    ? '<mask id="cut"><g fill="white" transform="scale(8)">' +
      cut.replace('#38499b', 'white').replace('#ffefbd', 'black').replace('#112941', 'black') +
      '</g></mask><rect width="256" height="256" mask="url(#cut)"/>'
    : mark;
  const svg = `<svg xmlns="${xmlns}" width="1024" height="1024" viewBox="0 0 256 256">
    ${mono ? '' : '<rect width="256" height="256" fill="#fff8e8"/>'}
    <g transform="translate(${offset} ${offset}) scale(${scale})">${art}</g>
  </svg>`;
  await sharp(Buffer.from(svg))
    .resize(side)
    .png({ palette: true, dither: 0, compressionLevel: 9 })
    .toFile('public/icons/' + file + '.png');
}
for (const side of [192, 512]) {
  await icon('icon-' + side, side, 0.88);
  await icon('icon-' + side + '-maskable', side, 0.69);
}
await icon('apple-touch-icon', 180, 0.84);
await icon('icon-monochrome-512', 512, 0.7, true);
