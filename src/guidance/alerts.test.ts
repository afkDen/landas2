import { afterEach, describe, expect, test, vi } from 'vitest';
import { m, resetAppLocale, setAppLocale } from '../i18n';

const nativeMock = vi.hoisted(() => ({
  android: false,
  speakResult: true,
  hasVoiceResult: true as boolean | null,
  hasVoiceCalls: [] as string[],
  spokenCalls: [] as Array<{ text: string; lang: string; rate?: number; volume?: number }>,
  vibrateCalls: [] as number[][],
  stopSpeechCalls: 0,
  stopVibrationCalls: 0,
}));

vi.mock('../platform', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    isNativeAndroid: () => nativeMock.android,
    hasNativeVoice: vi.fn(async (lang: string) => {
      nativeMock.hasVoiceCalls.push(lang);
      return nativeMock.hasVoiceResult;
    }),
    speakNative: vi.fn(async (opts: { text: string; lang: string; rate?: number; volume?: number }) => {
      nativeMock.spokenCalls.push(opts);
      return nativeMock.speakResult;
    }),
    stopNativeSpeech: vi.fn(async () => {
      nativeMock.stopSpeechCalls++;
    }),
    vibrateNative: vi.fn(async (timings: number[]) => {
      nativeMock.vibrateCalls.push(timings);
      return true;
    }),
    stopNativeVibration: vi.fn(async () => {
      nativeMock.stopVibrationCalls++;
    }),
  };
});

import { Alerts, localVoice } from './alerts';

interface MockVoice {
  lang: string;
  localService: boolean;
  name?: string;
}

interface MockUtterance {
  text: string;
  lang: string;
  voice: SpeechSynthesisVoice | null;
  volume: number;
  rate: number;
  onstart: ((ev: Event) => void) | null;
  onerror: ((ev: Event) => void) | null;
  onend: ((ev: Event) => void) | null;
}

function installGuidanceEnv(options: {
  voices: MockVoice[];
  speakBehavior?: 'start-and-end' | 'error';
}) {
  const spoken: Array<{ text: string; lang: string }> = [];
  const audioRequests: string[] = [];
  const vibrations: Array<number | number[]> = [];
  let oscillatorsStarted = 0;

  class MockSpeechSynthesisUtterance implements MockUtterance {
    text: string;
    lang = '';
    voice: SpeechSynthesisVoice | null = null;
    volume = 1;
    rate = 1;
    onstart: ((ev: Event) => void) | null = null;
    onerror: ((ev: Event) => void) | null = null;
    onend: ((ev: Event) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }

  class MockAudio {
    src: string;
    volume = 1;
    playbackRate = 1;
    onplaying: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(src: string) {
      this.src = src;
      audioRequests.push(src);
    }
    play() {
      return Promise.resolve();
    }
    pause() {}
  }

  class MockAudioContext {
    currentTime = 0;
    destination = {};
    resume() {
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
    createOscillator() {
      return {
        frequency: { value: 0 },
        connect() {
          return this;
        },
        start() {
          oscillatorsStarted++;
        },
        stop() {},
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
        },
        connect() {
          return this;
        },
      };
    }
  }

  const speechSynthesis = {
    getVoices: () => options.voices as unknown as SpeechSynthesisVoice[],
    speak: (utterance: MockUtterance) => {
      spoken.push({ text: utterance.text, lang: utterance.lang });
      if (options.speakBehavior === 'error') {
        utterance.onerror?.(new Event('error'));
        return;
      }
      utterance.onstart?.(new Event('start'));
      utterance.onend?.(new Event('end'));
    },
    cancel: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };

  vi.stubGlobal('window', {
    speechSynthesis,
    SpeechSynthesisUtterance: MockSpeechSynthesisUtterance,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  });
  vi.stubGlobal('navigator', {
    vibrate: (pattern: number | number[]) => {
      vibrations.push(pattern);
      return true;
    },
  });
  vi.stubGlobal('SpeechSynthesisUtterance', MockSpeechSynthesisUtterance);
  vi.stubGlobal('Audio', MockAudio);
  vi.stubGlobal('AudioContext', MockAudioContext);

  return {
    spoken,
    audioRequests,
    vibrations,
    getOscillatorCount: () => oscillatorsStarted,
  };
}

describe('guidance alerts localization and honest fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetAppLocale();
    nativeMock.android = false;
    nativeMock.speakResult = true;
    nativeMock.hasVoiceResult = true;
    nativeMock.hasVoiceCalls = [];
    nativeMock.spokenCalls = [];
    nativeMock.vibrateCalls = [];
    nativeMock.stopSpeechCalls = 0;
    nativeMock.stopVibrationCalls = 0;
  });

  test('localVoice picks en-PH in English and prefers fil-PH then tl-PH in Filipino', () => {
    installGuidanceEnv({
      voices: [
        { lang: 'en-GB', localService: false },
        { lang: 'en-US', localService: true },
        { lang: 'en-PH', localService: true },
        { lang: 'tl-PH', localService: true },
        { lang: 'fil-PH', localService: true },
      ],
    });

    setAppLocale('en');
    expect(localVoice()?.lang).toBe('en-PH');

    setAppLocale('fil');
    expect(localVoice()?.lang).toBe('fil-PH');

    installGuidanceEnv({
      voices: [
        { lang: 'fil-PH', localService: false },
        { lang: 'tl-PH', localService: true },
        { lang: 'en-PH', localService: true },
      ],
    });
    expect(localVoice()?.lang).toBe('tl-PH');
  });

  test('speaks Filipino sample and turn cues when a local fil-PH voice is present', () => {
    const env = installGuidanceEnv({
      voices: [
        { lang: 'en-PH', localService: true },
        { lang: 'fil-PH', localService: true },
      ],
    });
    setAppLocale('fil');
    const feedback: string[] = [];
    const alerts = new Alerts(true, true, (msg) => feedback.push(msg));

    alerts.test();
    expect(env.spoken).toEqual([{ text: m.settings_sample(), lang: 'fil-PH' }]);
    expect(feedback.at(-1)).toBe(m.guide_question());

    alerts.confirm();
    expect(feedback.at(-1)).toBe(m.guide_confirmed());

    alerts.play({ id: 'left', text: m.guide_left() });
    expect(env.spoken.at(-1)).toEqual({ text: m.guide_left(), lang: 'fil-PH' });
    expect(env.audioRequests).toEqual([]);
    alerts.close();
  });

  test('uses earcons, vibration, and honest notice with zero English MP3 requests when Filipino voice is missing', () => {
    const env = installGuidanceEnv({
      voices: [
        { lang: 'en-PH', localService: true },
        { lang: 'fil-PH', localService: false },
      ],
    });
    setAppLocale('fil');
    const feedback: string[] = [];
    const alerts = new Alerts(true, true, (msg) => feedback.push(msg));

    alerts.test();
    expect(env.audioRequests).toEqual([]);
    expect(env.spoken).toEqual([]);
    expect(env.vibrations).toContainEqual([60]);
    expect(env.getOscillatorCount()).toBeGreaterThan(0);
    expect(feedback.at(-1)).toBe(m.guide_fil_no_voice());

    alerts.play({ id: 'left', text: m.guide_left() });
    expect(env.audioRequests).toEqual([]);
    expect(env.vibrations).toContainEqual([400, 120, 100]);
    expect(feedback.at(-1)).toBe(m.guide_fil_no_voice());
    alerts.close();
  });

  test('falls back honestly to tones without English MP3 if Filipino speech synthesis errors', () => {
    const env = installGuidanceEnv({
      voices: [{ lang: 'fil-PH', localService: true }],
      speakBehavior: 'error',
    });
    setAppLocale('fil');
    const feedback: string[] = [];
    const alerts = new Alerts(true, true, (msg) => feedback.push(msg));

    alerts.test();
    expect(env.spoken).toHaveLength(1);
    expect(env.audioRequests).toEqual([]);
    expect(env.getOscillatorCount()).toBeGreaterThan(0);
    expect(feedback.at(-1)).toBe(m.guide_fil_no_voice());
    alerts.close();
  });

  test('preserves English recorded clip fallback when English has no local voice', () => {
    const env = installGuidanceEnv({
      voices: [{ lang: 'fil-PH', localService: true }],
    });
    setAppLocale('en');
    const feedback: string[] = [];
    const alerts = new Alerts(true, true, (msg) => feedback.push(msg));

    alerts.test();
    expect(env.audioRequests).toEqual(['/guidance/test.mp3']);
    expect(feedback).toContain(m.guide_clips());
    alerts.close();
  });

  test('routes TTS and vibration through native Android bridge when running in Android wrapper', async () => {
    installGuidanceEnv({ voices: [] });
    nativeMock.android = true;
    nativeMock.speakResult = true;
    setAppLocale('en');
    const feedback: string[] = [];
    const alerts = new Alerts(true, true, (msg) => feedback.push(msg));
    alerts.rate = 1.1;
    alerts.volume = 0.8;

    alerts.test();
    await Promise.resolve();
    await Promise.resolve();

    expect(nativeMock.vibrateCalls).toContainEqual([60]);
    expect(nativeMock.spokenCalls).toEqual([
      { text: m.settings_sample(), lang: 'en-PH', rate: 1.1, volume: 0.8 },
    ]);
    expect(feedback.at(-1)).toBe(m.guide_confirmed());

    setAppLocale('fil');
    alerts.play({ id: 'left', text: m.guide_left() });
    await Promise.resolve();
    expect(nativeMock.vibrateCalls).toContainEqual([400, 120, 100]);
    expect(nativeMock.spokenCalls.at(-1)).toEqual({
      text: m.guide_left(),
      lang: 'fil-PH',
      rate: 1.1,
      volume: 0.8,
    });

    alerts.close();
    expect(nativeMock.stopSpeechCalls).toBeGreaterThan(0);
    expect(nativeMock.stopVibrationCalls).toBeGreaterThan(0);
  });

  test('pre-flight Filipino voice probe notifies immediately on native Android when fil-PH is missing', async () => {
    installGuidanceEnv({ voices: [] });
    nativeMock.android = true;
    nativeMock.hasVoiceResult = false;
    setAppLocale('fil');

    const feedback: string[] = [];
    const alerts = new Alerts(true, true, (msg) => feedback.push(msg));
    alerts.listen();
    await Promise.resolve();
    await Promise.resolve();

    expect(nativeMock.hasVoiceCalls).toEqual(['fil-PH']);
    expect(feedback).toContain(m.guide_fil_no_voice());
    alerts.close();
  });

  test('pre-flight Filipino voice probe stays silent when fil-PH is available or on web/English', async () => {
    installGuidanceEnv({ voices: [] });
    nativeMock.android = true;
    nativeMock.hasVoiceResult = true;
    setAppLocale('fil');

    const feedback: string[] = [];
    const alerts = new Alerts(true, true, (msg) => feedback.push(msg));
    alerts.listen();
    await Promise.resolve();
    await Promise.resolve();

    expect(nativeMock.hasVoiceCalls).toEqual(['fil-PH']);
    expect(feedback).toEqual([]);
    alerts.close();

    nativeMock.hasVoiceCalls = [];
    setAppLocale('en');
    const enAlerts = new Alerts(true, true, (msg) => feedback.push(msg));
    enAlerts.listen();
    await Promise.resolve();
    expect(nativeMock.hasVoiceCalls).toEqual([]);
    enAlerts.close();

    nativeMock.android = false;
    setAppLocale('fil');
    const webAlerts = new Alerts(true, true, (msg) => feedback.push(msg));
    webAlerts.listen();
    await Promise.resolve();
    expect(nativeMock.hasVoiceCalls).toEqual([]);
    webAlerts.close();
  });

  test('falls back to tones, vibration, and honest Filipino notice when speakNative returns false', async () => {
    const env = installGuidanceEnv({ voices: [] });
    nativeMock.android = true;
    nativeMock.speakResult = false;
    setAppLocale('fil');

    const feedback: string[] = [];
    const alerts = new Alerts(true, true, (msg) => feedback.push(msg));
    alerts.unlock();
    alerts.play({ id: 'left', text: m.guide_left() });
    await Promise.resolve();
    await Promise.resolve();

    expect(nativeMock.spokenCalls).toHaveLength(1);
    expect(nativeMock.spokenCalls[0]?.lang).toBe('fil-PH');
    expect(nativeMock.vibrateCalls).toContainEqual([400, 120, 100]);
    expect(env.audioRequests).toEqual([]);
    expect(env.getOscillatorCount()).toBeGreaterThan(0);
    expect(feedback.at(-1)).toBe(m.guide_fil_no_voice());
    alerts.close();
  });

  test('skips native speech for Filipino prompts once the phone reports no Filipino voice', async () => {
    const env = installGuidanceEnv({ voices: [] });
    nativeMock.android = true;
    nativeMock.hasVoiceResult = false;
    setAppLocale('fil');

    const feedback: string[] = [];
    const alerts = new Alerts(true, true, (msg) => feedback.push(msg));
    expect(alerts.filipinoVoice).toBeNull();
    await alerts.probeVoice();
    expect(alerts.filipinoVoice).toBe(false);
    alerts.unlock();

    alerts.play({ id: 'left', text: m.guide_left() });
    expect(nativeMock.spokenCalls).toEqual([]);
    expect(nativeMock.vibrateCalls).toContainEqual([400, 120, 100]);
    expect(env.getOscillatorCount()).toBeGreaterThan(0);
    expect(env.audioRequests).toEqual([]);
    expect(feedback.at(-1)).toBe(m.guide_fil_no_voice());

    // The sample still asks the phone, so a voice installed later is found.
    nativeMock.speakResult = true;
    alerts.test();
    await Promise.resolve();
    await Promise.resolve();
    expect(nativeMock.spokenCalls.map((call) => call.lang)).toEqual(['fil-PH']);
    expect(alerts.filipinoVoice).toBe(true);
    expect(feedback.at(-1)).toBe(m.guide_confirmed());
    alerts.close();
  });

  test('Filipino voice state stays unknown in English and on the web', async () => {
    installGuidanceEnv({ voices: [] });
    nativeMock.android = true;
    setAppLocale('en');
    const alerts = new Alerts(true, true, () => {});
    await expect(alerts.probeVoice()).resolves.toBeNull();
    expect(alerts.filipinoVoice).toBeNull();
    alerts.play({ id: 'left', text: m.guide_left() });
    expect(nativeMock.spokenCalls.map((call) => call.lang)).toEqual(['en-PH']);
    alerts.close();
  });

  test('ignores resolved pre-flight probe after Alerts.close()', async () => {
    installGuidanceEnv({ voices: [] });
    nativeMock.android = true;
    nativeMock.hasVoiceResult = false;
    setAppLocale('fil');

    const feedback: string[] = [];
    const alerts = new Alerts(true, true, (msg) => feedback.push(msg));
    const pending = alerts.probeVoice();
    alerts.close();
    await pending;

    expect(feedback).toEqual([]);
  });
});
