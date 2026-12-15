// Builds data/stations/stations.json, the curated LRT-1 / LRT-2 / MRT-3 station dataset (SPEC AC17).
//   node scripts/build-stations.mjs [--osm data/build/places/station-osm.json] [--stops data/build/places/stops.json]
//                                   [--cities data/build/places/station-cities.json] [--check]
// Inputs: data/stations/curated.json (hand-written: every station, its anchor in the map data, step-free status with
// sources, operator-reported facilities) plus the local map extract (pipeline/places: station features and stops)
// and the station cities (pipeline/places/cities.py). Facts found in the map extract carry the "osm" source and the
// element they came from; operator facilities are used only where the map has none of that kind. Nothing is guessed:
// a station with no elevator in either source simply lists none, and its step-free status stays as curated.
// --check: rebuild in memory and fail if the committed file differs (CI, without the large inputs it skips).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const OSM = opt('--osm', 'data/build/places/station-osm.json');
const STOPS = opt('--stops', 'data/build/places/stops.json');
const CITIES = opt('--cities', 'data/build/places/station-cities.json');
const OUT = 'data/stations/stations.json';

for (const f of [OSM, STOPS, CITIES]) {
  if (!existsSync(f)) {
    console.log(`build-stations: ${f} is missing; run the places pipeline first (see docs/DECISIONS.md). Nothing changed.`);
    process.exit(argv.includes('--check') ? 0 : 1);
  }
}

const curated = JSON.parse(readFileSync('data/stations/curated.json', 'utf8'));
const osm = JSON.parse(readFileSync(OSM, 'utf8'));
const stops = JSON.parse(readFileSync(STOPS, 'utf8'));
const cities = JSON.parse(readFileSync(CITIES, 'utf8'));
const byRef = new Map(osm.features.map((f) => [f.ref, f]));

/** Metres between two points (equirectangular; fine at station scale). */
function dist(a, b) {
  const k = Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot((a.lon - b.lon) * 111_320 * k, (a.lat - b.lat) * 110_574);
}
const r6 = (v) => Math.round(v * 1e6) / 1e6;

// Search radii around the station's anchor (an elevated station is about 130 m long; entrances sit on both sides
// of the avenue below). Elevators that belong to a shop or a mall (access=customers/private) are left out.
const R = { elevator: 110, escalator: 110, entrance: 160, toilet: 70 };
const notPublic = (t) => ['customers', 'private', 'no'].includes(t.access ?? '');

const known = (v) => (v === 'yes' || v === 'designated' ? 'yes' : v === 'no' ? 'no' : v === 'limited' ? 'no' : 'unknown');
function where(t) {
  const s = (t.name ?? t.description ?? t.ref ?? '').trim();
  return s && s.length <= 80 ? s : null;
}

const kinds = stops.kinds;
const toiletK = kinds.indexOf('toilets');
const STEP = [null, 'yes', 'no', 'no'];

const usedSources = new Set();
const stations = [];
let order = { lrt1: 0, lrt2: 0, mrt3: 0 };
for (const s of curated.stations) {
  const anchor = byRef.get(s.anchor);
  if (!anchor) throw new Error(`${s.id}: anchor ${s.anchor} not in ${OSM}`);
  const city = cities[s.id];
  if (!city?.psgc) throw new Error(`${s.id}: no city`);
  const at = { lon: anchor.lon, lat: anchor.lat };
  const near = (r) => osm.features.filter((f) => dist(at, f) <= r);

  const facilities = [];
  const add = (kind, f, extra = {}) => {
    const n = facilities.filter((x) => x.kind === kind).length + 1;
    facilities.push({ id: `${kind}-${n}`, kind, where: f ? where(f.tags) : null, lon: f ? r6(f.lon) : null, lat: f ? r6(f.lat) : null, sources: f ? ['osm'] : [], ...extra });
  };
  const elevators = near(R.elevator).filter((f) => f.tags.highway === 'elevator' && !notPublic(f.tags));
  const escalators = near(R.escalator).filter((f) => f.tags.conveying && f.tags.conveying !== 'no' && !notPublic(f.tags));
  elevators.sort((a, b) => dist(at, a) - dist(at, b)).forEach((f) => add('elevator', f, { osm: f.ref }));
  escalators.sort((a, b) => dist(at, a) - dist(at, b)).forEach((f) => add('escalator', f, { osm: f.ref }));
  // Operator facts fill in a kind the map does not have here.
  for (const spec of s.operatorFacilities ?? []) {
    const [kind, place] = spec.split(':');
    if ((kind === 'elevator' && elevators.length) || (kind === 'escalator' && escalators.length)) continue;
    add(kind, null);
    const f = facilities[facilities.length - 1];
    f.where = place ?? null;
    f.sources = s.sources.filter((x) => x !== 'osm' && x !== 'rappler-lrt1-audit');
  }
  // Public toilets inside or next to the station.
  for (let i = 0; i < stops.k.length; i++) {
    if (stops.k[i] !== toiletK) continue;
    const p = { lon: stops.x[i] / 1e5, lat: stops.y[i] / 1e5 };
    if (dist(at, p) > R.toilet) continue;
    add('toilet', null, { lon: r6(p.lon), lat: r6(p.lat), sources: ['osm'], osm: stops.r[i], stepFree: STEP[stops.s[i]] ?? 'unknown', where: stops.n[i] || null });
  }

  const entrances = near(R.entrance)
    .filter((f) => /entrance/.test(f.tags.railway ?? '') || (f.tags.entrance && (f.tags.railway || f.tags.public_transport || f.tags.highway === 'elevator')))
    .sort((a, b) => dist(at, a) - dist(at, b))
    .map((f, i) => ({
      id: `entrance-${i + 1}`,
      label: where(f.tags),
      lon: r6(f.lon),
      lat: r6(f.lat),
      stepFree: f.tags.highway === 'elevator' ? 'yes' : known(f.tags.wheelchair),
      sources: ['osm'],
      osm: f.ref,
    }));

  // Step-free: curated from sources; the map can only add evidence, never remove the curated "no".
  let stepFree = s.stepFree;
  const sources = [...s.sources];
  if (stepFree === 'unknown' && elevators.length) sources.push('osm');
  if (elevators.length || entrances.length || facilities.some((f) => f.sources.includes('osm'))) if (!sources.includes('osm')) sources.push('osm');
  sources.push('psgc-2q-2026');
  for (const x of [...sources, ...facilities.flatMap((f) => f.sources), ...entrances.flatMap((e) => e.sources)]) usedSources.add(x);

  stations.push({
    id: s.id, line: s.line, name: s.name, alt: s.alt, lon: r6(at.lon), lat: r6(at.lat), psgc: city.psgc, city: city.city,
    order: ++order[s.line], stepFree, osm: s.anchor, entrances, facilities, sources: [...new Set(sources)],
  });
}
for (const l of Object.values(curated.lines)) l.sources.forEach((x) => usedSources.add(x));
for (const x of usedSources) if (!curated.sources[x]) throw new Error(`unknown source ${x}`);

const out = {
  version: 1,
  checked: curated.checked,
  extract_date: osm.extract_date,
  lines: curated.lines,
  stations,
  sources: Object.fromEntries(Object.entries(curated.sources).filter(([k]) => usedSources.has(k))),
};
const text = `${JSON.stringify(out, null, 1)}\n`;
if (argv.includes('--check')) {
  const old = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (old !== text) {
    console.error('build-stations: data/stations/stations.json is out of date; run node scripts/build-stations.mjs');
    process.exit(1);
  }
  console.log('build-stations: up to date');
} else {
  writeFileSync(OUT, text);
}
const count = (k) => stations.reduce((n, s) => n + s.facilities.filter((f) => f.kind === k).length, 0);
console.log(
  `build-stations: ${stations.length} stations (LRT-1 ${order.lrt1}, LRT-2 ${order.lrt2}, MRT-3 ${order.mrt3}), ` +
    `${stations.reduce((n, s) => n + s.entrances.length, 0)} entrances, elevators ${count('elevator')}, escalators ${count('escalator')}, toilets ${count('toilet')}`,
);
for (const s of stations) {
  const c = (k) => s.facilities.filter((f) => f.kind === k).length;
  console.log(`  ${s.id.padEnd(30)} ${s.city.padEnd(12)} step-free ${s.stepFree.padEnd(7)} ent ${s.entrances.length} elev ${c('elevator')} esc ${c('escalator')} wc ${c('toilet')}`);
}
