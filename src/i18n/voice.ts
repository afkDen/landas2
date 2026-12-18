import type { AppLocale } from './locale';

/**
 * Picks the best device speech voice for `locale`, or `null` when none fits.
 * Filipino requires a verified `fil` or `tl` voice and never falls back to English.
 */
export function findLocalVoice(locale: AppLocale, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const norm = (v: SpeechSynthesisVoice) => (v.lang ?? '').trim().toLowerCase();

  if (locale === 'fil') {
    const filVoices = voices.filter((v) => {
      const lang = norm(v);
      return lang === 'fil' || lang === 'tl' || lang.startsWith('fil-') || lang.startsWith('tl-');
    });
    if (filVoices.length === 0) return null;
    return (
      filVoices.find((v) => norm(v) === 'fil-ph') ??
      filVoices.find((v) => norm(v) === 'fil') ??
      filVoices.find((v) => norm(v) === 'tl-ph') ??
      filVoices.find((v) => norm(v) === 'tl') ??
      filVoices[0] ??
      null
    );
  }

  return (
    voices.find((v) => norm(v) === 'en-ph') ??
    voices.find((v) => {
      const lang = norm(v);
      return lang === 'en' || lang.startsWith('en-');
    }) ??
    voices.find((v) => v.default) ??
    null
  );
}
