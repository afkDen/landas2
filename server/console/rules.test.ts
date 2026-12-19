import { describe, expect, test } from 'vitest';
import { MIN_PEOPLE, canAct, cellBounds, publishCells, roundPeople, stageOf, windowFor, type RawCell, type Stage } from './rules.js';

const cell = (x: number, people: number, top = 'broken_surface'): RawCell => ({ x, y: 5840, people, top, place: 'Demo Barangay' });

describe('the five-people rule and hidden squares (THREAT_MODEL C1, C2)', () => {
  test('a square with 4 different people is hidden and counted; 5 is shown', () => {
    const { cells, hidden } = publishCells([cell(1, 4), cell(2, 5), cell(3, 0), cell(4, 12)]);
    expect(cells.map((c) => c.id).sort()).toEqual(['2:5840', '4:5840']);
    expect(hidden).toBe(2);
    expect(MIN_PEOPLE).toBe(5);
  });

  test('hidden squares never add to anything shown', () => {
    const { cells } = publishCells([cell(1, 4), cell(2, 4), cell(3, 4), cell(4, 6)]);
    expect(cells).toHaveLength(1);
    expect(cells[0]!.people).toBe(5);
  });

  test('counts are rounded to the nearest 5 and never shown below the threshold', () => {
    expect([5, 6, 7, 8, 12, 13, 22, 23, 31].map(roundPeople)).toEqual([5, 5, 5, 10, 10, 15, 20, 25, 30]);
    expect(roundPeople(5)).toBeGreaterThanOrEqual(MIN_PEOPLE);
  });

  test('a square with an unknown problem kind is held back, not shown', () => {
    expect(publishCells([cell(1, 9, 'something_else')])).toEqual({ cells: [], hidden: 1 });
  });

  test('shown squares carry no raw count, only the rounded one and a level', () => {
    const { cells } = publishCells([cell(1, 33), cell(2, 16), cell(3, 7)]);
    expect(cells.map((c) => [c.people, c.level])).toEqual([[35, 3], [15, 2], [5, 1]]);
    expect(Object.keys(cells[0]!).sort()).toEqual(['bounds', 'id', 'level', 'people', 'place', 'top']);
  });

  test('the grid is fixed: the same square always has the same corners', () => {
    expect(cellBounds(48393, 5840)).toEqual([120.9825, 14.6, 120.985, 14.6025]);
  });

  test('the window ends at the start of today in Manila and starts on the first of a month a year back', () => {
    const { since, until } = windowFor(new Date('2026-12-20T03:00:00Z')); // 11:00 in Manila
    expect(until.toISOString()).toBe('2026-12-19T16:00:00.000Z');
    expect(since.toISOString()).toBe('2025-11-30T16:00:00.000Z');
    // Late evening UTC is already the next day in Manila.
    expect(windowFor(new Date('2026-12-20T17:00:00Z')).until.toISOString()).toBe('2026-12-20T16:00:00.000Z');
  });
});

describe('repair steps (AC21): officers plan and finish work, only walkers resolve', () => {
  const s = (reportStatus: string, repairStatus: string | null, stillThereSince = 0) => stageOf({ reportStatus, repairStatus, stillThereSince });

  test('stages follow the report and the repair row', () => {
    expect(s('verified', null)).toBe('open');
    expect(s('verified', 'scheduled')).toBe('scheduled');
    expect(s('pending', 'scheduled')).toBe('checking');
    expect(s('verified', 'scheduled', 2)).toBe('still_there');
    expect(s('cleared', 'scheduled')).toBe('resolved');
    expect(s('cleared', 'resolved')).toBe('resolved');
  });

  test('reports that are not confirmed barriers have no stage', () => {
    expect(s('pending', null)).toBeNull();
    expect(s('rejected', 'scheduled')).toBeNull();
    expect(s('merged', null)).toBeNull();
    expect(s('held', 'scheduled')).toBeNull();
  });

  test('an officer can only plan an open barrier and finish a planned one; no action reaches resolved', () => {
    const stages: (Stage | null)[] = ['open', 'scheduled', 'checking', 'still_there', 'resolved', null];
    const allowed = stages.flatMap((st) => (['schedule', 'done'] as const).filter((a) => canAct(st, a)).map((a) => `${st}:${a}`));
    expect(allowed).toEqual(['open:schedule', 'scheduled:done', 'still_there:done']);
  });
});
