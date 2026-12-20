import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The icon outputs are generated together (docs/design/round2/icons/build-icons.mjs). A name that is
// in the manifest but missing from the sprite draws nothing, and a map image missing from the sprite
// sheet silently drops a symbol from the map, so the three are checked against each other.
const read = (p: string) => readFileSync(p, 'utf8');
type Entry = { id: string; symbol: string; symbol16: string; symbolTwoTone: string; symbolDuotone?: string; glyph24: string; glyph16: string; map: string | null };
type Manifest = { icons: Entry[]; forms: { duotone: { names: string[] } }; mapSprite: { base: string; images: string[] }; aliases: Record<string, string> };
type SpriteIndex = Record<string, { x: number; y: number; width: number; height: number; pixelRatio: number; sdf?: boolean }>;

const manifest = JSON.parse(read('src/ui/icons/manifest.json')) as Manifest;
const sprite = read('src/ui/icons/sprite.svg');
const symbolIds = new Set([...sprite.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));

describe('icon sprite', () => {
  it('has every form of every manifest icon, and each symbol id once', () => {
    const missing = manifest.icons.flatMap((i) => [i.symbol, i.symbol16, i.symbolTwoTone, i.symbolDuotone].filter((s): s is string => !!s && !symbolIds.has(s)));
    expect(missing).toEqual([]);
    expect(symbolIds.size).toBe([...sprite.matchAll(/<symbol id="/g)].length);
  });

  it('has every duotone drawing', () => {
    expect(manifest.forms.duotone.names.filter((n) => !symbolIds.has(`id-${n}`))).toEqual([]);
  });

  it('keeps mask ids unique across symbols', () => {
    const ids = [...sprite.matchAll(/<(?:mask|clipPath) id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBe(new Set(ids).size);
  });

  it('only references things inside the sprite', () => {
    const refs = [...sprite.matchAll(/(?:url\(#|href="#)([^)"]+)/g)].map((m) => m[1]);
    const defined = new Set([...sprite.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    expect(refs.filter((r) => !defined.has(r))).toEqual([]);
  });

  it('has a glyph file for every icon and both weights', () => {
    expect(manifest.icons.flatMap((i) => [i.glyph24, i.glyph16]).filter((f) => !existsSync(f))).toEqual([]);
  });

  it('resolves every alias to a drawn icon', () => {
    const ids = new Set(manifest.icons.map((i) => i.id));
    expect(Object.values(manifest.aliases).filter((a) => !ids.has(a))).toEqual([]);
  });
});

describe('map sprite', () => {
  const x1 = JSON.parse(read(`${manifest.mapSprite.base}.json`)) as SpriteIndex;
  const x2 = JSON.parse(read(`${manifest.mapSprite.base}@2x.json`)) as SpriteIndex;

  it('lists the same images at 1x and 2x, the 2x cells exactly double', () => {
    expect(Object.keys(x2).sort()).toEqual(Object.keys(x1).sort());
    for (const [name, a] of Object.entries(x1)) {
      const b = x2[name];
      expect(b, name).toBeDefined();
      if (!b) continue;
      expect([b.x, b.y, b.width, b.height, b.pixelRatio, !!b.sdf], name).toEqual([a.x * 2, a.y * 2, a.width * 2, a.height * 2, 2, !!a.sdf]);
    }
  });

  it('has every image the manifest names, including each icon marked for the map', () => {
    const want = [...manifest.mapSprite.images, ...manifest.icons.filter((i) => i.map).map((i) => i.id)];
    expect(want.filter((n) => !x1[n])).toEqual([]);
  });

  it('keeps the image names the map styles use', () => {
    const used = ['plate', 'report-tri', 'report-ring', 'badge-ok', 'badge-problem', 'badge-unknown', 'chevron', 'station', 'bench', 'shade', 'water', 'toilet', 'shelter', 'bus', 'jeepney', 'rail', 'pattern-flood-light', 'pattern-flood-dark', 'pattern-flood-night', 'hazard-blocked-sidewalk', 'hazard-broken-surface', 'hazard-flooding', 'hazard-no-curb-ramp', 'hazard-construction', 'hazard-light-out'];
    expect(used.filter((n) => !x1[n])).toEqual([]);
  });

  it('keeps symbol cells at 30 px so the styles\u2019 size / 24 stays true', () => {
    expect(Object.entries(x1).filter(([, c]) => c.sdf && (c.width !== 30 || c.height !== 30)).map(([n]) => n)).toEqual([]);
  });
});
