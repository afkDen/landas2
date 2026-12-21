import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { tryAgain } from './try-again';

type Listener = (event: unknown) => void;

function fakeMap() {
  const listeners: Record<string, Listener> = {};
  const load = vi.fn(() => Promise.resolve());
  const map = {
    on: (name: string, listener: Listener) => void (listeners[name] = listener),
    off: (name: string) => void delete listeners[name],
    refreshTiles: vi.fn(),
    setSprite: vi.fn(),
    getSource: () => ({ load }),
    getStyle: () => ({ sprite: '/app/sprites/landas' }),
  };
  const tile = (x: number) => ({ tileID: { canonical: { z: 14, x, y: 1 } } });
  return {
    map: map as unknown as Parameters<typeof tryAgain>[0], refreshTiles: map.refreshTiles, reload: load, setSprite: map.setSprite,
    fail: (source: string, x: number) => listeners.error?.({ sourceId: source, tile: tile(x), error: new Error('Failed to fetch') }),
    load: (source: string, x: number) => listeners.data?.({ sourceId: source, tile: tile(x) }),
    headerFails: () => listeners.error?.({ sourceId: 'basemap', error: new Error('Failed to fetch') }),
    other: (error: Error) => listeners.error?.({ error }),
  };
}

describe('when a part of the map does not arrive', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const start = () => {
    const fake = fakeMap();
    const onLost = vi.fn();
    const onMissing = vi.fn();
    const stop = tryAgain(fake.map, { onLost, onMissing });
    return { ...fake, onLost, onMissing, stop };
  };

  test('one failed tile is asked for again and the map stays', () => {
    const t = start();
    t.load('basemap', 1);
    t.fail('basemap', 2);
    vi.advanceTimersByTime(1000);
    expect(t.refreshTiles).toHaveBeenCalledWith('basemap', [{ z: 14, x: 2, y: 1 }]);
    for (let i = 0; i < 6; i++) {
      t.fail('basemap', 2);
      vi.advanceTimersByTime(5000);
    }
    expect(t.refreshTiles).toHaveBeenCalledTimes(3);
    expect(t.onLost).not.toHaveBeenCalled();
  });

  test('without one street tile after three more tries the map is lost', () => {
    const t = start();
    for (let i = 0; i < 3; i++) {
      t.fail('basemap', 1);
      expect(t.onLost).not.toHaveBeenCalled();
      vi.advanceTimersByTime(5000);
    }
    t.fail('basemap', 1);
    expect(t.onLost).toHaveBeenCalled();
  });

  test('a street map whose header never arrives is lost after the tries', () => {
    const t = start();
    for (let i = 0; i < 3; i++) {
      t.headerFails();
      expect(t.onLost).not.toHaveBeenCalled();
      vi.advanceTimersByTime(5000);
    }
    expect(t.refreshTiles).not.toHaveBeenCalled();
    expect(t.reload).toHaveBeenCalledTimes(3);
    t.headerFails();
    expect(t.onLost).toHaveBeenCalled();
  });

  test('icons, letters and sidewalks that never come do not close the map', () => {
    const t = start();
    for (let i = 0; i < 6; i++) {
      t.other(Object.assign(new Error('Failed to fetch'), { url: 'http://x/app/sprites/landas.json' }));
      t.other(new Error('Could not load glyph range 0-255'));
      t.fail('pedestrian', 1);
      vi.advanceTimersByTime(5000);
    }
    expect(t.setSprite).toHaveBeenCalledTimes(3);
    expect(t.onMissing).toHaveBeenLastCalledWith('pedestrian', true);
    expect(t.onLost).not.toHaveBeenCalled();
  });
});
