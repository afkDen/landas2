import { describe, expect, test } from 'vitest';
import { syncRequest, canonical, open, seal } from './sync.js';

process.env.AUTH_SECRET ??= 'test-only-auth-secret-0123456789abcdef';

const profile = {
  name: 'Wheels',
  base: 'wheelchair',
  missingData: 'cautious',
  limits: { maxInclinePermille: 50, minWidthCm: 90, maxKerbMm: 20, stairsAllowed: false, speedMps: 0.8 },
};

describe('backup bodies at rest (AC5, THREAT_MODEL §5.5)', () => {
  test('a sealed body opens only for the same user, kind and item, and holds no plain text', () => {
    const sealed = seal('u1', 'profile', 'custom:a', profile);
    expect(Buffer.from(sealed).toString('latin1')).not.toContain('Wheels');
    expect(open('u1', 'profile', 'custom:a', sealed)).toEqual(profile);
    expect(open('u2', 'profile', 'custom:a', sealed)).toBeUndefined();
    expect(open('u1', 'profile', 'custom:b', sealed)).toBeUndefined();
    expect(open('u1', 'place', 'custom:a', sealed)).toBeUndefined();
    const tampered = new Uint8Array(sealed);
    tampered[tampered.length - 1]! ^= 1;
    expect(open('u1', 'profile', 'custom:a', tampered)).toBeUndefined();
  });

  test('two seals of the same body differ (fresh nonce), and canonical JSON ignores key order', () => {
    expect(Buffer.from(seal('u', 'profile', 'custom:a', profile))).not.toEqual(Buffer.from(seal('u', 'profile', 'custom:a', profile)));
    expect(canonical({ b: 1, a: { d: 2, c: [1, { f: 1, e: 2 }] } })).toBe(canonical({ a: { c: [1, { e: 2, f: 1 }], d: 2 }, b: 1 }));
  });
});

describe('what a device may send', () => {
  const ok = (changes: unknown[]) => syncRequest.safeParse({ handle: 'walker_abc123', changes }).success;

  test('accepts the three kinds with their own id shapes', () => {
    expect(ok([{ kind: 'profile', id: 'custom:0b9d', baseRev: 0, body: profile }])).toBe(true);
    expect(ok([{ kind: 'place', id: 'n123', baseRev: 2, body: { name: 'Quiapo Church', area: 'Manila', kind: 'church', lon: 120.98, lat: 14.59, fromDevice: false, approx: false } }])).toBe(true);
    expect(ok([{ kind: 'shortcut', id: 'home', baseRev: 1, body: null }])).toBe(true);
  });

  test('refuses unknown fields, wrong ids and limits outside the profile rules', () => {
    expect(ok([{ kind: 'profile', id: 'wheelchair', baseRev: 0, body: profile }])).toBe(false);
    expect(ok([{ kind: 'shortcut', id: 'school', baseRev: 0, body: null }])).toBe(false);
    expect(ok([{ kind: 'profile', id: 'custom:a', baseRev: 0, body: { ...profile, diagnosis: 'x' } }])).toBe(false);
    expect(ok([{ kind: 'profile', id: 'custom:a', baseRev: 0, body: { ...profile, limits: { ...profile.limits, speedMps: 99 } } }])).toBe(false);
    expect(ok([{ kind: 'profile', id: 'custom:a', baseRev: -1, body: profile }])).toBe(false);
    expect(ok(Array.from({ length: 61 }, (_, i) => ({ kind: 'shortcut', id: 'home', baseRev: i, body: null })))).toBe(false);
  });
});
