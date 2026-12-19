import { describe, expect, test } from 'vitest';
import { canonical, diff, keyOf, resolve, type Base, type Body, type Change, type Local, type ServerItem } from './merge';

const prof = (name: string, speedMps = 0.8): Body => ({
  name,
  base: 'wheelchair',
  missingData: 'cautious',
  limits: { maxInclinePermille: 50, minWidthCm: 90, maxKerbMm: 20, stairsAllowed: false, speedMps },
});
const place = (name: string): Body => ({ name, area: 'Manila', kind: 'church', lon: 120.98, lat: 14.59, fromDevice: false, approx: false });

const P = (id: string) => keyOf('profile', id);
const local = (entries: [string, Body][]): Local => new Map(entries);
const base = (items: ServerItem[]): Base =>
  Object.fromEntries(items.map((s) => [keyOf(s.kind, s.id), { rev: s.rev, json: s.body ? canonical(s.body) : null }]));

let n = 0;
const opts = { newId: () => `custom:new${++n}`, copyName: (name: string) => `${name} (copy)` };

/** A server that applies compare-and-set exactly like server/me/sync.ts. */
function serverApply(state: Map<string, ServerItem>, changes: Change[]) {
  for (const c of changes) {
    const k = keyOf(c.kind, c.id);
    const row = state.get(k);
    const same = row && (c.body === null ? row.body === null : !!row.body && canonical(row.body) === canonical(c.body));
    if (same || (!row && c.body === null)) continue;
    if (!row) state.set(k, { kind: c.kind, id: c.id, rev: 1, body: c.body });
    else if (row.rev === c.baseRev) state.set(k, { ...row, rev: row.rev + 1, body: c.body });
  }
  return [...state.values()];
}

describe('diff: what a device sends', () => {
  test('new items start from revision 0, edits name their base, deletions send null, unchanged items send nothing', () => {
    const b = base([
      { kind: 'profile', id: 'custom:a', rev: 3, body: prof('A') },
      { kind: 'place', id: 'n1', rev: 1, body: place('Church') },
      { kind: 'place', id: 'n2', rev: 2, body: null },
    ]);
    const l = local([
      [P('custom:a'), prof('A', 0.5)],
      [P('custom:b'), prof('B')],
    ]);
    expect(diff(l, b)).toEqual([
      { kind: 'profile', id: 'custom:a', baseRev: 3, body: prof('A', 0.5) },
      { kind: 'profile', id: 'custom:b', baseRev: 0, body: prof('B') },
      { kind: 'place', id: 'n1', baseRev: 1, body: null },
    ]);
    // Key order inside a body does not count as a change.
    const reordered = { limits: prof('A').limits, missingData: 'cautious', base: 'wheelchair', name: 'A' };
    expect(diff(local([[P('custom:a'), reordered]]), base([{ kind: 'profile', id: 'custom:a', rev: 3, body: prof('A') }]))).toEqual([]);
  });
});

describe('resolve: conflicts never lose a change', () => {
  test('two phones edit the same profile: the first keeps the original, the second becomes a named copy and stays in use', () => {
    const start: ServerItem = { kind: 'profile', id: 'custom:a', rev: 1, body: prof('Daily') };
    const server = new Map([[P('custom:a'), start]]);
    // Phone A lands first.
    serverApply(server, [{ kind: 'profile', id: 'custom:a', baseRev: 1, body: prof('Daily', 0.6) }]);
    // Phone B started from revision 1 too.
    const mine = local([[P('custom:a'), prof('Daily', 1.2)]]);
    const changes = diff(mine, base([start]));
    const r = resolve({ sent: mine, now: mine, changes, server: serverApply(server, changes), activeProfile: 'custom:a', ...opts });
    expect(r.local.get(P('custom:a'))).toEqual(prof('Daily', 0.6));
    const copyId = r.renamed['custom:a']!;
    expect(r.local.get(P(copyId))).toEqual(prof('Daily (copy)', 1.2));
    expect(r.copies).toBe(1);
    // The copy goes up next round, as a new item.
    expect(diff(r.local, r.base)).toEqual([{ kind: 'profile', id: copyId, baseRev: 0, body: prof('Daily (copy)', 1.2) }]);
  });

  test('copy names stay unique and within 32 characters', () => {
    const long = 'A very long name for my needs!!';
    const server: ServerItem[] = [{ kind: 'profile', id: 'custom:a', rev: 2, body: prof(long, 0.6) }];
    const mine = local([
      [P('custom:a'), prof(long, 1.2)],
      [P('custom:z'), prof('Short (copy)')],
    ]);
    const changes: Change[] = [{ kind: 'profile', id: 'custom:a', baseRev: 1, body: prof(long, 1.2) }];
    const r = resolve({ sent: mine, now: mine, changes, server, ...opts });
    const names = [...r.local.values()].map((b) => String(b.name));
    for (const name of names) expect(name.length).toBeLessThanOrEqual(32);
    expect(names.filter((x) => x.endsWith('(copy)'))).toHaveLength(2);
    expect(new Set(names.map((x) => x.toLowerCase())).size).toBe(names.length);

    const clash = local([
      [P('custom:a'), prof('Daily', 1.2)],
      [P('custom:c'), prof('Daily (copy)')],
    ]);
    const r2 = resolve({
      sent: clash,
      now: clash,
      changes: [{ kind: 'profile', id: 'custom:a', baseRev: 1, body: prof('Daily', 1.2) }],
      server: [{ kind: 'profile', id: 'custom:a', rev: 2, body: prof('Daily', 0.6) }],
      ...opts,
    });
    expect([...r2.local.values()].map((b) => b.name)).toContain('Daily 2 (copy)');
  });

  test('an edit beats a deletion, whichever phone made which', () => {
    // Deleted here, edited elsewhere: put back with the other phone's edit.
    const del = resolve({
      sent: local([]),
      now: local([]),
      changes: [{ kind: 'profile', id: 'custom:a', baseRev: 1, body: null }],
      server: [{ kind: 'profile', id: 'custom:a', rev: 2, body: prof('Edited elsewhere') }],
      ...opts,
    });
    expect(del.local.get(P('custom:a'))).toEqual(prof('Edited elsewhere'));
    expect(del.restored).toBe(1);
    // Edited here, deleted elsewhere: ours is kept and sent again over the deletion marker.
    const mine = local([[P('custom:a'), prof('Edited here')]]);
    const edit = resolve({
      sent: mine,
      now: mine,
      changes: [{ kind: 'profile', id: 'custom:a', baseRev: 1, body: prof('Edited here') }],
      server: [{ kind: 'profile', id: 'custom:a', rev: 2, body: null }],
      ...opts,
    });
    expect(edit.local.get(P('custom:a'))).toEqual(prof('Edited here'));
    expect(diff(edit.local, edit.base)).toEqual([{ kind: 'profile', id: 'custom:a', baseRev: 2, body: prof('Edited here') }]);
  });

  test('deletions from another phone apply, except to the profile in use here', () => {
    const mine = local([
      [P('custom:a'), prof('In use')],
      [P('custom:b'), prof('Old')],
      [keyOf('place', 'n1'), place('Church')],
    ]);
    const r = resolve({
      sent: mine,
      now: mine,
      changes: [],
      server: [
        { kind: 'profile', id: 'custom:a', rev: 2, body: null },
        { kind: 'profile', id: 'custom:b', rev: 2, body: null },
        { kind: 'place', id: 'n1', rev: 2, body: null },
      ],
      activeProfile: 'custom:a',
      ...opts,
    });
    expect([...r.local.keys()]).toEqual([P('custom:a')]);
    expect(diff(r.local, r.base)).toEqual([{ kind: 'profile', id: 'custom:a', baseRev: 2, body: prof('In use') }]);
  });

  test('home or work that lost is kept as a saved place; a place saved on both phones is one place', () => {
    const mineHome = { id: 'pin:mine', ...place('My home') };
    const mine = local([
      [keyOf('shortcut', 'home'), mineHome],
      [keyOf('place', 'n1'), place('Church')],
    ]);
    const r = resolve({
      sent: mine,
      now: mine,
      changes: [
        { kind: 'shortcut', id: 'home', baseRev: 0, body: mineHome },
        { kind: 'place', id: 'n1', baseRev: 0, body: place('Church') },
      ],
      server: [
        { kind: 'shortcut', id: 'home', rev: 1, body: { id: 'pin:other', ...place('Other home') } },
        { kind: 'place', id: 'n1', rev: 1, body: place('Church') },
      ],
      ...opts,
    });
    expect(r.local.get(keyOf('shortcut', 'home'))).toEqual({ id: 'pin:other', ...place('Other home') });
    expect(r.local.get(keyOf('place', 'pin:mine'))).toEqual(place('My home'));
    expect(r.local.get(keyOf('place', 'n1'))).toEqual(place('Church'));
    expect(r.copies).toBe(1);
  });

  test('a change made while the request was out is kept and sent next time', () => {
    const sent = local([[P('custom:a'), prof('A')]]);
    const now = local([[P('custom:a'), prof('A', 0.4)]]);
    const r = resolve({
      sent,
      now,
      changes: [{ kind: 'profile', id: 'custom:a', baseRev: 0, body: prof('A') }],
      server: [{ kind: 'profile', id: 'custom:a', rev: 1, body: prof('A') }],
      ...opts,
    });
    expect(r.local.get(P('custom:a'))).toEqual(prof('A', 0.4));
    expect(diff(r.local, r.base)).toEqual([{ kind: 'profile', id: 'custom:a', baseRev: 1, body: prof('A', 0.4) }]);
  });

  test('an item the server lost (no deletion marker) is sent again, never deleted here', () => {
    const mine = local([[P('custom:a'), prof('A')]]);
    const r = resolve({ sent: mine, now: mine, changes: [], server: [], ...opts });
    expect(r.local.get(P('custom:a'))).toEqual(prof('A'));
    expect(diff(r.local, r.base)).toEqual([{ kind: 'profile', id: 'custom:a', baseRev: 0, body: prof('A') }]);
  });

  test('two phones end with the same items after a few rounds, whatever happened in between', () => {
    const server = new Map<string, ServerItem>();
    const phones = [
      { local: local([[P('custom:a'), prof('Mine')], [keyOf('place', 'n1'), place('Church')]]), base: {} as Base },
      { local: local([[P('custom:b'), prof('Theirs')], [keyOf('place', 'n2'), place('Park')]]), base: {} as Base },
    ];
    const sync = (p: (typeof phones)[number]) => {
      for (let i = 0; i < 3; i++) {
        const changes = diff(p.local, p.base);
        const r = resolve({ sent: p.local, now: p.local, changes, server: serverApply(server, changes), ...opts });
        p.local = r.local;
        p.base = r.base;
      }
    };
    sync(phones[0]!);
    sync(phones[1]!);
    sync(phones[0]!);
    const keys = (l: Local) => [...l.keys()].sort();
    expect(keys(phones[0]!.local)).toEqual(keys(phones[1]!.local));
    expect(keys(phones[0]!.local)).toHaveLength(4);
  });
});
