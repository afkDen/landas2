import { beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * The backup engine on one device, with storage and the network stubbed: no request before consent, changes made
 * without signal wait and go when signal returns, and a backup turned off elsewhere stops here without touching the
 * device's own items.
 */
class MemoryStorage {
  private data = new Map<string, string>();
  getItem(k: string) {
    return this.data.has(k) ? this.data.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, String(v));
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  clear() {
    this.data.clear();
  }
}

type Call = { method: string; url: string; body: Record<string, unknown> };

async function load(online = true) {
  vi.resetModules();
  const storage = new MemoryStorage();
  const target = new EventTarget();
  const nav = { onLine: online };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('window', Object.assign(target, { setTimeout, clearTimeout, setInterval: () => 0 }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  const calls: Call[] = [];
  let server: { kind: string; id: string; rev: number; body: unknown }[] = [];
  let reply: (c: Call) => Response = (c) => {
    if (c.url === '/api/me/sync' && c.method === 'POST') {
      for (const ch of c.body.changes as { kind: string; id: string; body: unknown }[]) {
        server = server.filter((s) => !(s.kind === ch.kind && s.id === ch.id));
        server.push({ kind: ch.kind, id: ch.id, rev: 1, body: ch.body });
      }
      return Response.json({ items: server, results: [] });
    }
    return Response.json({ on: true });
  };
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const call = { method: init.method ?? 'GET', url, body: init.body ? JSON.parse(String(init.body)) : {} };
    calls.push(call);
    if (!nav.onLine) throw new TypeError('offline');
    return reply(call);
  });
  const engine = await import('./engine');
  const places = await import('../places/saved-places');
  const profiles = await import('../app/active-profile');
  return {
    engine,
    places,
    profiles,
    calls,
    nav,
    target,
    storage,
    setReply: (f: typeof reply) => (reply = f),
    serverItems: () => server,
  };
}

const church = { id: 'n1', name: 'Quiapo Church', area: 'Manila', kind: 'church', lon: 120.98, lat: 14.59, fromDevice: false, approx: false };
const profile = {
  id: 'custom:a',
  name: 'Daily',
  base: 'wheelchair' as const,
  missingData: 'cautious' as const,
  limits: { maxInclinePermille: 50, minWidthCm: 90, maxKerbMm: 20, stairsAllowed: false, speedMps: 0.8 },
};

describe('backup engine on one device', () => {
  beforeEach(() => vi.unstubAllGlobals());

  test('before the person says yes, nothing is ever sent, even when signed in and saving things', async () => {
    const t = await load();
    t.engine.start();
    t.places.toggleSavedPlace(church);
    t.profiles.setActiveProfile('custom:a', [profile]);
    await t.engine.syncNow();
    expect(t.calls).toEqual([]);
    expect(t.engine.isOn()).toBe(false);
  });

  test('saying yes records consent first, then sends this device’s needs and places', async () => {
    const t = await load();
    t.places.toggleSavedPlace(church);
    t.profiles.setActiveProfile('custom:a', [profile]);
    await t.engine.turnOn('walker_abc123');
    expect(t.calls[0]).toMatchObject({ method: 'POST', url: '/api/me/sync/consent', body: { version: 'backup-1', handle: 'walker_abc123' } });
    const sent = t.calls.filter((c) => c.url === '/api/me/sync').flatMap((c) => c.body.changes as { kind: string; id: string }[]);
    expect(sent.map((c) => `${c.kind}:${c.id}`).sort()).toEqual(['place:n1', 'profile:custom:a']);
  });

  test('changes made without signal wait on the device and go when signal returns', async () => {
    const t = await load();
    await t.engine.turnOn('walker_abc123');
    t.nav.onLine = false;
    t.places.toggleSavedPlace(church);
    await t.engine.syncNow();
    const before = t.calls.length;
    await t.engine.syncNow();
    expect(t.calls.length).toBe(before); // no request while offline
    // The queue survives a reload: the difference is kept with the switch.
    expect(t.storage.getItem('landas.backup.v1')).toContain('"base"');
    t.nav.onLine = true;
    await t.engine.syncNow();
    expect(t.serverItems().map((s) => s.id)).toEqual(['n1']);
  });

  test('turned off on another device: stops here and keeps everything on this device', async () => {
    const t = await load();
    t.places.toggleSavedPlace(church);
    await t.engine.turnOn('walker_abc123');
    t.setReply(() => Response.json({ code: 'backup_off', detail: 'off' }, { status: 409 }));
    t.profiles.setActiveProfile('custom:a', [profile]);
    await t.engine.syncNow();
    expect(t.engine.isOn()).toBe(false);
    expect(t.storage.getItem('landas.backup.stopped')).toBe('elsewhere');
    expect(t.places.savedPlaces().map((p) => p.id)).toEqual(['n1']);
    expect(t.profiles.getSavedProfiles().saved).toHaveLength(1);
    const after = t.calls.length;
    await t.engine.syncNow();
    expect(t.calls.length).toBe(after);
  });

  test('turning off deletes the copy in the account and keeps the device’s items', async () => {
    const t = await load();
    t.places.toggleSavedPlace(church);
    await t.engine.turnOn('walker_abc123');
    t.setReply((c) => (c.method === 'DELETE' ? Response.json({ on: false, deleted: 1 }) : Response.json({})));
    expect(await t.engine.turnOff()).toEqual({ on: false, deleted: 1 });
    expect(t.calls.at(-1)).toMatchObject({ method: 'DELETE', url: '/api/me/sync' });
    expect(t.engine.isOn()).toBe(false);
    expect(t.places.savedPlaces()).toHaveLength(1);
  });

  test('large backups are split into requests that fit the API limit', async () => {
    const t = await load();
    const changes = Array.from({ length: 150 }, (_, i) => ({ kind: 'place' as const, id: `n${i}`, baseRev: 0, body: { ...church, id: undefined, name: `Place ${i}` } }));
    const parts = t.engine.chunk(changes);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(JSON.stringify(p).length).toBeLessThan(16_000);
    expect(parts.flat()).toHaveLength(150);
  });
});
