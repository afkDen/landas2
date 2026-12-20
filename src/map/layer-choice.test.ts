import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LAYER_DEFAULTS, readLayerChoice, restByProfile } from './layer-choice';

describe('map layer choices on the device', () => {
  let store: Record<string, string>;
  beforeEach(() => {
    store = {};
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  test('a first visit is quiet: fit and stations on, stops, rest stops and floods off', () => {
    expect(readLayerChoice()).toEqual(LAYER_DEFAULTS);
    expect(LAYER_DEFAULTS).toEqual({ fit: true, flood: false, stations: true, stops: false });
  });

  test('saved choices come back; broken or partial values fall back to the defaults', () => {
    store['landas.map.layers.v1'] = JSON.stringify({ stops: true, rest: false, flood: 'yes' });
    expect(readLayerChoice()).toEqual({ fit: true, flood: false, stations: true, stops: true, rest: false });
    store['landas.map.layers.v1'] = '{not json';
    expect(readLayerChoice()).toEqual(LAYER_DEFAULTS);
  });

  test('wheelchair and cane profiles rely on rest stops; others do not', () => {
    expect(restByProfile({ base: 'wheelchair' })).toBe(true);
    expect(restByProfile({ base: 'cane_senior' })).toBe(true);
    expect(restByProfile({ base: 'standard' })).toBe(false);
    expect(restByProfile({ base: 'blind_low_vision' })).toBe(false);
  });
});
