import { describe as group, expect, test } from 'vitest';
import { closeBy, closestPoint, describe, pickAt, type SourceLayer } from './inspect';

const way = (props: object, coordinates: number[][] = [[120.98, 14.58], [120.981, 14.58]], layer: SourceLayer = 'ways') => ({
  layer, props: props as Record<string, unknown>, geometry: { type: 'LineString' as const, coordinates },
});
const point = (props: object, lon: number, lat = 14.58, layer: SourceLayer = 'points') => ({
  layer, props: props as Record<string, unknown>, geometry: { type: 'Point' as const, coordinates: [lon, lat] },
});
const texts = (props: object, layer: SourceLayer = 'ways') => describe({ layer, props: props as Record<string, unknown> }).facts.map((f) => f.text);

group('what the street card says', () => {
  test('a tagged street reads in plain words', () => {
    const d = describe(way({ kind: 'secondary', name: 'Taft Avenue', sidewalk_left: 'yes', sidewalk_right: 'yes', lanes: 4, oneway: 'yes', surface: 'paved', lit: 'yes' }));
    expect(d.title).toBe('Taft Avenue');
    expect(d.facts.map((f) => f.text)).toEqual(['Sidewalk on both sides', '4 lanes, one way', 'Paved', 'Lit at night']);
    expect(d.unknown).toEqual([]);
  });

  test('a guess is never said as a fact: it is not checked, and named as a guess', () => {
    const d = describe(way({ kind: 'residential', surface: 'paved', sidewalk_left: 'yes', sidewalk_right: 'yes', inferred: 'surface,sidewalk' }));
    expect(d.facts).toEqual([]);
    expect(d.unknown).toEqual(['sidewalks', 'ground', 'street lights']);
    expect(d.guessed).toEqual(['ground']);
    expect(d.title).toBe('Street without a name');
  });

  test('no sidewalk is said only when both sides are tagged without one', () => {
    expect(texts({ kind: 'primary', sidewalk_left: 'no', sidewalk_right: 'no' })).toContain('No sidewalk');
    expect(texts({ kind: 'primary', sidewalk_left: 'no' })).not.toContain('No sidewalk');
    expect(texts({ kind: 'primary', sidewalk_left: 'separate', sidewalk_right: 'separate' })[0]).toMatch(/beside the road/);
  });

  test('crossings: type, paint and lights come from their own tags', () => {
    const title = (p: object) => describe({ layer: 'ways', props: { kind: 'crossing', ...p } }).title;
    expect(title({ crossing: 'traffic_signals' })).toBe('Crossing with traffic lights');
    expect(title({ crossing: 'marked' })).toBe('Marked crossing');
    expect(title({ crossing_markings: 'zebra' })).toBe('Marked crossing');
    expect(title({ crossing_markings: 'no' })).toBe('Crossing without markings');
    expect(title({ crossing: 'marked', inferred: 'crossing' })).toBe('Crossing');
    expect(title({})).toBe('Crossing');
    expect(describe({ layer: 'ways', props: { kind: 'crossing' } }).unknown[0]).toBe('markings and lights');
  });

  test('curbs offer the right report, and a height only when it is tagged', () => {
    expect(describe({ layer: 'points', props: { kind: 'kerb', kerb: 'raised' } })).toMatchObject({ title: 'High curb', hazard: 'no_curb_ramp' });
    expect(texts({ kind: 'kerb', kerb: 'raised', kerb_mm: 150 }, 'points')).toEqual(['The curb is about 15 cm high']);
    expect(describe({ layer: 'points', props: { kind: 'kerb', kerb: 'lowered' } }).hazard).toBeUndefined();
  });

  test('never more than five facts', () => {
    expect(texts({ kind: 'sidewalk', surface: 'paved', width: 150, incline: 10, covered: 'yes', lit: 'yes', tactile: 'yes', wheelchair: 'no' })).toHaveLength(5);
  });
});

group('what a tap picks', () => {
  const road = way({ kind: 'primary', name: 'Taft Avenue' });
  test('a crossing under the finger wins over the road it crosses', () => {
    const crossing = way({ kind: 'crossing' }, [[120.9805, 14.5799], [120.9805, 14.5801]]);
    expect(pickAt([road, crossing], { lon: 120.98052, lat: 14.58002 }, 4)?.props.kind).toBe('crossing');
    expect(pickAt([road, crossing], { lon: 120.9807, lat: 14.58002 }, 4)?.props.kind).toBe('primary');
  });
  test('an empty spot picks nothing, and scenery is never picked', () => {
    expect(pickAt([road], { lon: 120.9805, lat: 14.583 }, 4)).toBeNull();
    expect(pickAt([point({ kind: 'tree' }, 120.98, 14.58, 'street')], { lon: 120.98, lat: 14.58 }, 4)).toBeNull();
  });
  test('the closest spot on a line lies on the line, not at its ends', () => {
    const p = closestPoint(road.geometry, { lon: 120.9805, lat: 14.5803 });
    expect(p.lon).toBeCloseTo(120.9805, 6);
    expect(p.lat).toBeCloseTo(14.58, 6);
  });
});

group('close by', () => {
  const from = { lon: 120.98, lat: 14.58 };
  test('nearest first, within 200 m, one entry for a crossing mapped twice', () => {
    const list = closeBy(
      [
        point({ kind: 'crossing' }, 120.9803),
        way({ kind: 'crossing', crossing: 'traffic_signals' }, [[120.98032, 14.57995], [120.98032, 14.58005]]),
        point({ kind: 'kerb', kerb: 'lowered' }, 120.9801),
        way({ kind: 'steps', steps: 'yes' }, [[120.981, 14.58], [120.981, 14.5801]]),
        point({ kind: 'kerb', kerb: 'raised' }, 120.99),
        way({ kind: 'primary', name: 'Taft Avenue' }),
      ],
      from,
    );
    expect(list.map((x) => describe(x.pick).title)).toEqual(['Curb ramp', 'Crossing with traffic lights', 'Steps']);
    expect(list[0]!.direction).toBe('east');
  });
  test('a crossing says what its line and its point know together, and takes over no guesses', () => {
    const [c] = closeBy([
      way({ kind: 'crossing', surface: 'paved' }, [[120.9803, 14.57995], [120.9803, 14.58005]]),
      point({ kind: 'crossing', crossing: 'traffic_signals', button: 'yes', lit: 'yes', inferred: 'lit' }, 120.9803),
    ], from);
    const d = describe(c!.pick);
    expect(d.title).toBe('Crossing with traffic lights');
    expect(d.facts.map((f) => f.text)).toContain('Button to cross');
    expect(d.facts.map((f) => f.text)).not.toContain('Lit at night');
  });
  test('a curb nobody described is left out, and one junction has one set of lights', () => {
    const list = closeBy([
      point({ kind: 'kerb', barrier: 'kerb' }, 120.9801),
      point({ kind: 'traffic_signals' }, 120.9802, 14.58, 'street'),
      point({ kind: 'traffic_signals' }, 120.9804, 14.58, 'street'),
    ], from);
    expect(list).toHaveLength(1);
  });
  test('one kind cannot fill the list', () => {
    const curbs = [1, 2, 3, 4, 5].map((i) => point({ kind: 'kerb', kerb: 'raised' }, 120.98 + i * 0.0001));
    const list = closeBy([...curbs, way({ kind: 'steps', steps: 'yes' }, [[120.9812, 14.58], [120.9812, 14.5801]])], from);
    expect(list.filter((x) => x.pick.props.kind === 'kerb')).toHaveLength(2);
    expect(list.at(-1)!.pick.props.kind).toBe('steps');
  });
  test('the picked thing is not listed next to itself', () => {
    const c = point({ kind: 'crossing' }, 120.98);
    expect(closeBy([c], from, { except: { ...c, at: from } })).toEqual([]);
  });
});
