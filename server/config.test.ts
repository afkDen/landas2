import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ANDROID_PASSKEY_ORIGIN, passkeyOrigins } from './config.js';

afterEach(() => vi.unstubAllEnvs());

describe('who may answer with a passkey', () => {
  test('the site that asked and our own Android app, and nobody for another site', () => {
    vi.stubEnv('APP_ORIGINS', 'https://landas.example');
    expect(passkeyOrigins('https://landas.example')).toEqual(['https://landas.example', ANDROID_PASSKEY_ORIGIN]);
    expect(passkeyOrigins('https://other.example')).toEqual([]);
    expect(passkeyOrigins(null)).toEqual([]);
  });

  test('the app is the one named in assetlinks.json', () => {
    const [link] = JSON.parse(readFileSync('public/.well-known/assetlinks.json', 'utf8'));
    expect(link.target.package_name).toBe('ph.landas.app');
    const [hex] = link.target.sha256_cert_fingerprints as string[];
    const hash = Buffer.from(hex!.replaceAll(':', ''), 'hex').toString('base64url');
    expect(ANDROID_PASSKEY_ORIGIN).toBe('android:apk-key-hash:' + hash);
  });
});
