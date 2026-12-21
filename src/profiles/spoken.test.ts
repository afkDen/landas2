import { afterEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT, KEY, OWN_ALERTS, stored } from '../app/theme';
import { spokenFor } from './spoken';

const saved = (value: object) =>
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === KEY ? JSON.stringify(value) : null) });
afterEach(() => vi.unstubAllGlobals());

describe('voice and vibration', () => {
  test('are on for blind and low vision needs, and quiet for everyone else', () => {
    expect(spokenFor(DEFAULT, 'blind_low_vision')).toEqual({ voice: true, haptics: true });
    for (const base of ['standard', 'wheelchair', 'cane_senior', 'ligtas_night'] as const)
      expect(spokenFor(DEFAULT, base)).toEqual({ voice: false, haptics: false });
  });

  test("follow the person's own choice after a reload, whatever their needs", () => {
    saved({ theme: 'light', voice: false, [OWN_ALERTS]: true });
    expect(spokenFor(stored(), 'blind_low_vision')).toEqual({ voice: false, haptics: true });
    saved({ theme: 'light', voice: true, [OWN_ALERTS]: true });
    expect(spokenFor(stored(), 'standard')).toEqual({ voice: true, haptics: false });
  });

  test('an "off" an older version saved with any other setting is not a choice', () => {
    saved({ theme: 'dark', highContrast: true, voice: false, haptics: false });
    expect(spokenFor(stored(), 'blind_low_vision')).toEqual({ voice: true, haptics: true });
    expect(stored()).toEqual({ theme: 'dark', highContrast: true, largerText: false, doubleText: false });
  });
});
