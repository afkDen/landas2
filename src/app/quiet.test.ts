import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdForMap, mapSettled, whenQuiet } from './quiet';

describe('work that waits for the map', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('runs at once when no map is on its way', () => {
    const fn = vi.fn();
    whenQuiet(fn);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('waits for the map, then runs in order, and a cancelled piece never runs', () => {
    const ran: string[] = [];
    holdForMap();
    whenQuiet(() => ran.push('a'));
    whenQuiet(() => ran.push('b'))();
    whenQuiet(() => ran.push('c'));
    whenQuiet(() => ran.push('now'), true);
    vi.advanceTimersByTime(3000);
    expect(ran).toEqual([]);
    mapSettled();
    vi.advanceTimersByTime(1000);
    expect(ran).toEqual(['now', 'a', 'c']);
  });

  it('gives up on a map that never draws', () => {
    const fn = vi.fn();
    holdForMap();
    whenQuiet(fn);
    vi.advanceTimersByTime(7900);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(fn).toHaveBeenCalledOnce();
  });
});
