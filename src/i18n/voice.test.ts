import { describe, expect, test } from 'vitest';
import { findLocalVoice } from './voice';

function voice(lang: string, extra: Partial<SpeechSynthesisVoice> = {}): SpeechSynthesisVoice {
  return {
    default: false,
    lang,
    localService: true,
    name: lang,
    voiceURI: lang,
    ...extra,
  };
}

describe('findLocalVoice', () => {
  test('prefers fil-PH, then fil, then tl-PH, then tl for Filipino', () => {
    const tl = voice('tl');
    const tlPh = voice('tl-PH');
    const fil = voice('fil');
    const filPh = voice('fil-PH');
    const enPh = voice('en-PH', { default: true });

    expect(findLocalVoice('fil', [enPh, tl, tlPh, fil, filPh])).toBe(filPh);
    expect(findLocalVoice('fil', [enPh, tl, tlPh, fil])).toBe(fil);
    expect(findLocalVoice('fil', [enPh, tl, tlPh])).toBe(tlPh);
    expect(findLocalVoice('fil', [enPh, tl])).toBe(tl);
  });

  test('matches trimmed, case-insensitive Filipino and Tagalog tags', () => {
    const v = voice('  FIL-ph ');
    expect(findLocalVoice('fil', [voice('en-US'), v])).toBe(v);
    const regional = voice('tl-Latn');
    expect(findLocalVoice('fil', [voice('en-US'), regional])).toBe(regional);
  });

  test('returns null for Filipino when only English or unrelated voices exist', () => {
    expect(findLocalVoice('fil', [voice('en-US', { default: true }), voice('en-PH')])).toBeNull();
    expect(findLocalVoice('fil', [voice('es-ES')])).toBeNull();
    expect(findLocalVoice('fil', [])).toBeNull();
  });

  test('prefers en-PH over other English voices and falls back to default voice', () => {
    const enUs = voice('en-US', { default: true });
    const enPh = voice('en-PH');
    const en = voice('en');
    const otherDefault = voice('ja-JP', { default: true });

    expect(findLocalVoice('en', [enUs, en, enPh])).toBe(enPh);
    expect(findLocalVoice('en', [enUs, en])).toBe(enUs);
    expect(findLocalVoice('en', [otherDefault, voice('fr-FR')])).toBe(otherDefault);
    expect(findLocalVoice('en', [voice('fr-FR')])).toBeNull();
  });
});
