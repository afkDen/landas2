/**
 * Pure planning for the backup of needs and saved places (SPEC AC5; docs/DECISIONS.md "Profile and saved-place
 * backup"). No storage, no network: the engine (engine.ts) feeds it what this device has, what it last agreed with
 * the server ("base"), and what the server answered.
 *
 * The rules, in order:
 * 1. Every item has a server revision. A change names the revision it started from; the server only accepts it if
 *    that is still current (compare-and-set). The first change to arrive keeps the original.
 * 2. A change that lost is never dropped. A profile becomes a copy named "… (copy)" (and becomes the active one if
 *    it was); a home or work place that lost is kept as a saved place. A saved place is the place itself, so two
 *    versions of one place are the same place and the server's is kept.
 * 3. An edit beats a deletion, in both directions.
 * 4. The profile in use on this device is never removed by another device: it is put back.
 * 5. Anything changed on this device while a request was out is left alone and sent next time.
 * 6. An item the server no longer has at all (and no deletion marker) is sent again, never deleted here.
 */

export type Kind = 'profile' | 'place' | 'shortcut';
export type Body = Record<string, unknown>;
/** "kind:id", e.g. "profile:custom:5f…", "place:n123", "shortcut:home". */
export type Key = string;

export type Change = { kind: Kind; id: string; baseRev: number; body: Body | null };
/** What the server holds for one item. `body: null` marks a deletion other devices must apply. */
export type ServerItem = { kind: Kind; id: string; rev: number; body: Body | null };
/** The last state this device and the server agreed on, per item. */
export type Base = Record<Key, { rev: number; json: string | null }>;
export type Local = Map<Key, Body>;

export const keyOf = (kind: Kind, id: string): Key => `${kind}:${id}`;
export function splitKey(key: Key): { kind: Kind; id: string } {
  const i = key.indexOf(':');
  return { kind: key.slice(0, i) as Kind, id: key.slice(i + 1) };
}

/** Stable JSON (sorted keys), the same as the server's, so equal bodies compare equal. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** What this device must send: new or changed items, and items it deleted since the last agreement. */
export function diff(local: Local, base: Base): Change[] {
  const out: Change[] = [];
  for (const [key, body] of local) {
    const b = base[key];
    if (!b) out.push({ ...splitKey(key), baseRev: 0, body });
    else if (b.json !== canonical(body)) out.push({ ...splitKey(key), baseRev: b.rev, body });
  }
  for (const [key, b] of Object.entries(base)) {
    if (b.json !== null && !local.has(key)) out.push({ ...splitKey(key), baseRev: b.rev, body: null });
  }
  return out;
}

export type Resolution = {
  local: Local;
  base: Base;
  /** Changes that met a change from another device; both versions were kept. */
  copies: number;
  /** Deletions on this device undone because another device changed the item. */
  restored: number;
  /** Profiles that became copies: old id → new id (so the active profile can follow). */
  renamed: Record<string, string>;
};

export type ResolveInput = {
  /** This device when the request left. */
  sent: Local;
  /** This device now (it may have changed while the request was out). */
  now: Local;
  changes: readonly Change[];
  server: readonly ServerItem[];
  /** The profile in use on this device, e.g. "custom:…" or a base profile id. */
  activeProfile?: string;
  /** Makes a fresh profile id (tests pass a counter). */
  newId: () => string;
  /** "{name} (copy)", already translated. */
  copyName: (name: string) => string;
};

const PROFILE_NAME_MAX = 32;

function uniqueCopyName(name: string, taken: Set<string>, copyName: (n: string) => string): string {
  for (let n = 1; n < 100; n++) {
    const base = n === 1 ? name : `${name} ${n}`;
    let candidate = copyName(base);
    if (candidate.length > PROFILE_NAME_MAX) {
      const over = candidate.length - PROFILE_NAME_MAX;
      candidate = copyName(base.slice(0, Math.max(1, base.length - over)).trimEnd());
    }
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return copyName(String(Date.now() % 1000));
}

/** Folds the server's answer into this device's items and the new base. */
export function resolve(input: ResolveInput): Resolution {
  const { sent, now, changes, server, activeProfile, newId, copyName } = input;
  const byKey = new Map(server.map((s) => [keyOf(s.kind, s.id), s]));
  const sentChange = new Map(changes.map((c) => [keyOf(c.kind, c.id), c]));
  const base: Base = {};
  for (const [key, s] of byKey) base[key] = { rev: s.rev, json: s.body ? canonical(s.body) : null };

  const local: Local = new Map();
  let copies = 0;
  let restored = 0;
  const renamed: Record<string, string> = {};
  const extra: [Key, Body][] = [];

  const keys = new Set<Key>([...byKey.keys(), ...sent.keys(), ...now.keys()]);
  for (const key of keys) {
    const before = sent.get(key);
    const after = now.get(key);
    // Rule 5: changed here while the request was out. Keep it; it goes next time.
    if ((before ? canonical(before) : null) !== (after ? canonical(after) : null)) {
      if (after) local.set(key, after);
      continue;
    }
    const s = byKey.get(key);
    const c = sentChange.get(key);
    const { kind, id } = splitKey(key);
    if (c) {
      const accepted = c.body === null ? !s || s.body === null : !!s?.body && canonical(s.body) === canonical(c.body);
      if (accepted) {
        if (c.body) local.set(key, c.body);
        continue;
      }
      if (c.body === null) {
        // Rule 3: deleted here, changed elsewhere: keep the other device's change.
        if (s?.body) {
          local.set(key, s.body);
          restored++;
        }
        continue;
      }
      if (!s || s.body === null) {
        // Rule 3 the other way: changed here, deleted elsewhere. Keep ours; it is sent again.
        local.set(key, c.body);
        continue;
      }
      // Both devices changed it (rule 2). The server's version keeps the original.
      local.set(key, s.body);
      if (kind === 'profile') {
        const fresh = newId();
        extra.push([keyOf('profile', fresh), { ...c.body, name: String(c.body.name) }]);
        renamed[id] = fresh;
        copies++;
      } else if (kind === 'shortcut') {
        const { id: placeId, ...place } = c.body as Body & { id: string };
        const placeKey = keyOf('place', placeId);
        if (!byKey.get(placeKey)?.body && !now.has(placeKey)) extra.push([placeKey, place]);
        copies++;
      }
      continue;
    }
    // Not sent by this device: take the server's state.
    if (s?.body) local.set(key, s.body);
    else if (s && !s.body && before && kind === 'profile' && id === activeProfile) {
      local.set(key, before); // Rule 4: in use here; put it back.
    } else if (!s && before) {
      local.set(key, before); // Rule 6: the server lost it; send it again.
    }
  }

  // Name the profile copies so they never clash with an existing name.
  const taken = new Set(
    [...local].filter(([k]) => k.startsWith('profile:')).map(([, b]) => String(b.name).toLowerCase()),
  );
  for (const [key, body] of extra) {
    if (key.startsWith('profile:')) {
      const name = uniqueCopyName(String(body.name), taken, copyName);
      taken.add(name.toLowerCase());
      local.set(key, { ...body, name });
    } else if (!local.has(key)) {
      local.set(key, body);
    }
  }
  return { local, base, copies, restored, renamed };
}
