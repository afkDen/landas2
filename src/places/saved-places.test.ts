import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SearchResult } from '../search/engine';
import {
  getRecentTrips,
  getShortcuts,
  RECENT_TRIPS_KEY,
  recordRecentTrip,
  SAVED_PLACES_KEY,
  savedPlaces,
  setShortcut,
  SHORTCUTS_KEY,
  toggleSavedPlace,
} from './saved-places';

function place(id: string, name: string, offset = 0): SearchResult {
  return {
    id,
    name,
    area: 'Manila',
    kind: 'church',
    lon: 120.98 + offset * 0.001,
    lat: 14.59 + offset * 0.001,
    fromDevice: false,
    approx: false,
  };
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key) {
      map.delete(key);
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

describe('saved-places persistence', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('sets, replaces, and removes Home and Work shortcuts', () => {
    const homeA = place('p1', 'Quiapo Church', 1);
    const homeB = place('p2', 'Malate Church', 2);
    const workA = place('p3', 'Manila City Hall', 3);

    expect(getShortcuts()).toEqual({});
    expect(setShortcut('home', homeA)).toBe(true);
    expect(setShortcut('work', workA)).toBe(true);
    expect(getShortcuts()).toEqual({ home: homeA, work: workA });

    expect(setShortcut('home', homeB)).toBe(true);
    expect(getShortcuts()).toEqual({ home: homeB, work: workA });

    expect(setShortcut('home', null)).toBe(true);
    expect(getShortcuts()).toEqual({ work: workA });

    expect(setShortcut('work', null)).toBe(true);
    expect(getShortcuts()).toEqual({});
    expect(storage.getItem(SHORTCUTS_KEY)).toBeNull();
  });

  test('toggles saved favourite places cleanly', () => {
    const p1 = place('p1', 'Quiapo Church', 1);
    const p2 = place('p2', 'Rizal Park', 2);

    expect(toggleSavedPlace(p1)).toBe(true);
    expect(toggleSavedPlace(p2)).toBe(true);
    expect(savedPlaces().map((p) => p.id)).toEqual(['p2', 'p1']);

    expect(toggleSavedPlace(p1)).toBe(true);
    expect(savedPlaces().map((p) => p.id)).toEqual(['p2']);
  });

  test('deduplicates recent trips by from.id|to.id and caps at 6 entries', () => {
    const places = Array.from({ length: 8 }, (_, i) => place(`p${i}`, `Place ${i}`, i));

    for (let i = 0; i < 7; i++) {
      expect(recordRecentTrip(places[0]!, places[i + 1]!, 1000 + i)).toBe(true);
    }

    let trips = getRecentTrips();
    expect(trips).toHaveLength(6);
    expect(trips.map((t) => `${t.from.id}|${t.to.id}`)).toEqual([
      'p0|p7',
      'p0|p6',
      'p0|p5',
      'p0|p4',
      'p0|p3',
      'p0|p2',
    ]);

    // Re-recording an existing trip moves it to the top without creating a duplicate.
    expect(recordRecentTrip(places[0]!, places[3]!, 2000)).toBe(true);
    trips = getRecentTrips();
    expect(trips).toHaveLength(6);
    expect(trips[0]?.to.id).toBe('p3');
    expect(trips[0]?.at).toBe(2000);
    expect(trips.filter((t) => t.from.id === 'p0' && t.to.id === 'p3')).toHaveLength(1);

    // Reverse direction is a distinct trip.
    expect(recordRecentTrip(places[3]!, places[0]!, 3000)).toBe(true);
    trips = getRecentTrips();
    expect(trips).toHaveLength(6);
    expect(`${trips[0]?.from.id}|${trips[0]?.to.id}`).toBe('p3|p0');
  });

  test('falls back safely on corrupt JSON or malformed entries', () => {
    storage.setItem(SAVED_PLACES_KEY, '{bad json');
    storage.setItem(SHORTCUTS_KEY, 'not-json');
    storage.setItem(RECENT_TRIPS_KEY, '["bad", {"from": {"id": "1"}, "to": null, "at": 10}]');

    expect(savedPlaces()).toEqual([]);
    expect(getShortcuts()).toEqual({});
    expect(getRecentTrips()).toEqual([]);

    storage.setItem(SAVED_PLACES_KEY, JSON.stringify({ not: 'an-array' }));
    storage.setItem(SHORTCUTS_KEY, JSON.stringify(['wrong-shape']));
    expect(savedPlaces()).toEqual([]);
    expect(getShortcuts()).toEqual({});

    storage.setItem(
      SHORTCUTS_KEY,
      JSON.stringify({ home: { id: 'ok', name: 'OK', area: 'Manila', lon: 120.98, lat: 14.59 }, work: { id: '' } }),
    );
    expect(getShortcuts()).toEqual({
      home: {
        id: 'ok',
        name: 'OK',
        area: 'Manila',
        kind: 'pin',
        lon: 120.98,
        lat: 14.59,
        fromDevice: false,
        approx: false,
      },
    });
  });

  test('handles blocked or full localStorage without throwing', () => {
    const blocked: Storage = {
      length: 0,
      clear() {
        throw new Error('Blocked');
      },
      getItem() {
        throw new Error('SecurityError');
      },
      key() {
        return null;
      },
      removeItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };
    vi.stubGlobal('localStorage', blocked);

    const p1 = place('p1', 'Quiapo Church', 1);
    const p2 = place('p2', 'Rizal Park', 2);

    expect(savedPlaces()).toEqual([]);
    expect(getShortcuts()).toEqual({});
    expect(getRecentTrips()).toEqual([]);
    expect(toggleSavedPlace(p1)).toBe(false);
    expect(setShortcut('home', p1)).toBe(false);
    expect(setShortcut('home', null)).toBe(false);
    expect(recordRecentTrip(p1, p2)).toBe(false);
  });
});
