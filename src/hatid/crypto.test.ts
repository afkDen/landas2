import { describe, expect, test } from 'vitest';
import {
  KEY_RE,
  fromB64u,
  importKey,
  keyFromHash,
  newKeyText,
  open,
  packBox,
  posLabel,
  randomText,
  seal,
  shareLink,
  thinLine,
  unpackBox,
  type Position,
} from './crypto';

const sid = randomText(16);
const fix: Position = { seq: 1, t: 1_766_000_000_000, lon: 120.98196, lat: 14.58937, acc: 8, still: false };

describe('Hatid encryption', () => {
  test('a position survives the round trip with the right key, session and sequence', async () => {
    const key = await importKey(newKeyText());
    const box = await seal(key, sid, posLabel(1), fix);
    expect(await open<Position>(key, sid, posLabel(1), box)).toEqual(fix);
  });

  test('the sealed box carries no readable position', async () => {
    const key = await importKey(newKeyText());
    const box = await seal(key, sid, posLabel(1), fix);
    const raw = new TextDecoder().decode(fromB64u(box.ct));
    expect(raw).not.toContain('120.98');
    expect(raw).not.toContain('14.58');
    expect(JSON.stringify(box)).not.toMatch(/120\.98|14\.58/);
  });

  test('a changed byte, another key, another session or a replayed sequence is refused', async () => {
    const keyText = newKeyText();
    const key = await importKey(keyText);
    const box = await seal(key, sid, posLabel(2), fix);
    const bytes = fromB64u(box.ct);
    bytes[0] = bytes[0]! ^ 1;
    const { b64u } = await import('./crypto');
    await expect(open(key, sid, posLabel(2), { iv: box.iv, ct: b64u(bytes) })).rejects.toThrow();
    await expect(open(await importKey(newKeyText()), sid, posLabel(2), box)).rejects.toThrow();
    await expect(open(key, randomText(16), posLabel(2), box)).rejects.toThrow();
    await expect(open(key, sid, posLabel(3), box)).rejects.toThrow();
    await expect(open(key, sid, 'route', box)).rejects.toThrow();
  });

  test('the key lives only in the fragment of the link', () => {
    const keyText = newKeyText();
    expect(keyText).toMatch(KEY_RE);
    const link = new URL(shareLink('https://landas2.vercel.app/', sid, keyText));
    expect(link.pathname).toBe(`/h/${sid}`);
    expect(link.search).toBe('');
    expect(link.hash).toBe(`#k=${keyText}`);
    // What a browser sends to the server: the URL without its fragment.
    const sent = link.origin + link.pathname + link.search;
    expect(sent).not.toContain(keyText);
    expect(keyFromHash(link.hash)).toBe(keyText);
  });

  test('a missing or damaged key in the link is rejected', async () => {
    expect(keyFromHash('')).toBeNull();
    expect(keyFromHash('#k=short')).toBeNull();
    expect(keyFromHash('#x=' + newKeyText())).toBeNull();
    await expect(importKey('not-a-key')).rejects.toThrow();
  });

  test('route boxes pack into one column and back', async () => {
    const key = await importKey(newKeyText());
    const box = await seal(key, sid, 'route', { name: 'Ana', to: 'Quiapo Church', line: [], arriveBy: 1, distanceM: 1 });
    expect(unpackBox(packBox(box))).toEqual(box);
  });

  test('long lines are thinned, keeping both ends', () => {
    const line = Array.from({ length: 2000 }, (_, i) => [120 + i * 1e-5, 14 + i * 1e-5] as [number, number]);
    const thin = thinLine(line, 400);
    expect(thin).toHaveLength(400);
    expect(thin[0]).toEqual([120, 14]);
    expect(thin.at(-1)).toEqual([Math.round((120 + 1999e-5) * 1e5) / 1e5, Math.round((14 + 1999e-5) * 1e5) / 1e5]);
  });
});
