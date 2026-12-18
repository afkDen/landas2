import { beforeEach, describe, expect, test, vi } from 'vitest';

const state = {
  native: false,
  platform: 'web',
  listeners: new Map<string, Set<(payload: unknown) => void>>(),
  removeCalls: [] as string[],
};

const pluginMock = {
  startGuidance: vi.fn(async () => ({ started: true })),
  stopGuidance: vi.fn(async () => {}),
  hasVoice: vi.fn(async () => ({ available: true })),
  speak: vi.fn(async () => ({ spoken: true })),
  stopSpeech: vi.fn(async () => {}),
  vibrate: vi.fn(async () => ({ vibrated: true })),
  stopVibration: vi.fn(async () => {}),
  addListener: vi.fn(async (eventName: string, fn: (payload: unknown) => void) => {
    let set = state.listeners.get(eventName);
    if (!set) {
      set = new Set();
      state.listeners.set(eventName, set);
    }
    set.add(fn);
    return {
      remove: async () => {
        state.removeCalls.push(eventName);
        set.delete(fn);
      },
    };
  }),
};

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => state.native,
    getPlatform: () => state.platform,
  },
  registerPlugin: () => pluginMock,
}));

const platform = await import('./index');
const { m, resetAppLocale, setAppLocale } = await import('../i18n');

function emit(eventName: string, payload: unknown) {
  for (const fn of state.listeners.get(eventName) ?? []) {
    fn(payload);
  }
}

describe('platform native guidance bridge', () => {
  beforeEach(() => {
    state.native = false;
    state.platform = 'web';
    state.listeners.clear();
    state.removeCalls = [];
    vi.clearAllMocks();
  });

  test('reports native Android only when native and platform is android', () => {
    expect(platform.isNativeAndroid()).toBe(false);
    state.native = true;
    state.platform = 'ios';
    expect(platform.isNativeAndroid()).toBe(false);
    state.platform = 'android';
    expect(platform.isNativeAndroid()).toBe(true);
  });

  test('falls back to safe no-ops on web without calling native plugin', async () => {
    const onFix = vi.fn();
    const onError = vi.fn();
    expect(await platform.startWalkGuidance({ title: 'Walking', body: 'Active' })).toBe(false);
    await platform.stopWalkGuidance();
    expect(await platform.hasNativeVoice('fil-PH')).toBeNull();
    const remove = await platform.addNativeLocationListener(onFix, onError);
    await remove();
    expect(await platform.speakNative({ text: 'Turn left.', lang: 'en-US' })).toBe(false);
    await platform.stopNativeSpeech();
    expect(await platform.vibrateNative([100, 80, 100])).toBe(false);
    await platform.stopNativeVibration();

    expect(pluginMock.startGuidance).not.toHaveBeenCalled();
    expect(pluginMock.stopGuidance).not.toHaveBeenCalled();
    expect(pluginMock.hasVoice).not.toHaveBeenCalled();
    expect(pluginMock.addListener).not.toHaveBeenCalled();
    expect(pluginMock.speak).not.toHaveBeenCalled();
    expect(pluginMock.stopSpeech).not.toHaveBeenCalled();
    expect(pluginMock.vibrate).not.toHaveBeenCalled();
    expect(pluginMock.stopVibration).not.toHaveBeenCalled();
    expect(onFix).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  test('starts and stops foreground walk guidance on native Android', async () => {
    state.native = true;
    state.platform = 'android';

    await expect(platform.startWalkGuidance({ title: 'Walking guidance active', body: 'Guiding walk' })).resolves.toBe(true);
    expect(pluginMock.startGuidance).toHaveBeenCalledWith({
      title: 'Walking guidance active',
      body: 'Guiding walk',
      stopLabel: m.guide_stop(),
    });

    await platform.stopWalkGuidance();
    expect(pluginMock.stopGuidance).toHaveBeenCalledTimes(1);
  });

  test('passes optional localized stopLabel on startWalkGuidance', async () => {
    state.native = true;
    state.platform = 'android';

    await expect(
      platform.startWalkGuidance({
        title: 'Aktibo ang gabay sa paglakad',
        body: 'Ginagabayan ang lakad mo kahit patay ang screen.',
        stopLabel: 'Itigil ang gabay',
      }),
    ).resolves.toBe(true);
    expect(pluginMock.startGuidance).toHaveBeenCalledWith({
      title: 'Aktibo ang gabay sa paglakad',
      body: 'Ginagabayan ang lakad mo kahit patay ang screen.',
      stopLabel: 'Itigil ang gabay',
    });

    await platform.startWalkGuidance({ title: 'Walking', body: 'Active', stopLabel: '   ' });
    expect(pluginMock.startGuidance).toHaveBeenLastCalledWith({
      title: 'Walking',
      body: 'Active',
      stopLabel: m.guide_stop(),
    });

    // Without a label the stop button follows the app language.
    setAppLocale('fil');
    try {
      await platform.startWalkGuidance({ title: 'Gabay', body: 'Aktibo' });
      expect(pluginMock.startGuidance).toHaveBeenLastCalledWith({
        title: 'Gabay',
        body: 'Aktibo',
        stopLabel: m.guide_stop({}, { locale: 'fil' }),
      });
      expect(m.guide_stop({}, { locale: 'fil' })).not.toBe(m.guide_stop({}, { locale: 'en' }));
    } finally {
      resetAppLocale();
    }
  });

  test('probes native voice availability on Android and handles plugin errors', async () => {
    state.native = true;
    state.platform = 'android';

    pluginMock.hasVoice.mockResolvedValueOnce({ available: false });
    await expect(platform.hasNativeVoice('fil-PH')).resolves.toBe(false);
    expect(pluginMock.hasVoice).toHaveBeenCalledWith({ lang: 'fil-PH' });

    pluginMock.hasVoice.mockResolvedValueOnce({ available: true });
    await expect(platform.hasNativeVoice()).resolves.toBe(true);
    expect(pluginMock.hasVoice).toHaveBeenLastCalledWith({ lang: 'en-PH' });

    pluginMock.hasVoice.mockRejectedValueOnce(Object.assign(new Error('missing'), { code: 'UNIMPLEMENTED' }));
    await expect(platform.hasNativeVoice('fil-PH')).resolves.toBeNull();

    pluginMock.hasVoice.mockRejectedValueOnce(Object.assign(new Error('unavailable'), { code: 'UNAVAILABLE' }));
    await expect(platform.hasNativeVoice('fil-PH')).resolves.toBeNull();
  });

  test('handles permission denied and unavailable error codes on startGuidance', async () => {
    state.native = true;
    state.platform = 'android';

    pluginMock.startGuidance.mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'PERMISSION_DENIED' }));
    await expect(platform.startWalkGuidance({ title: 'T', body: 'B' })).resolves.toBe(false);

    pluginMock.startGuidance.mockRejectedValueOnce(Object.assign(new Error('missing'), { code: 'UNIMPLEMENTED' }));
    await expect(platform.startWalkGuidance({ title: 'T', body: 'B' })).resolves.toBe(false);

    pluginMock.stopGuidance.mockRejectedValueOnce(Object.assign(new Error('unavailable'), { code: 'UNAVAILABLE' }));
    await expect(platform.stopWalkGuidance()).resolves.toBeUndefined();
  });

  test('converts location payloads to GeolocationPosition, maps error codes, and cleans up listeners', async () => {
    state.native = true;
    state.platform = 'android';

    const onFix = vi.fn();
    const onError = vi.fn();
    const remove = await platform.addNativeLocationListener(onFix, onError);

    emit('location', { lat: 14.58937, lon: 120.98196, accuracy: 4.5, timestamp: 1700000000000, speed: 1.2 });
    expect(onFix).toHaveBeenCalledTimes(1);
    const fix = onFix.mock.calls[0]?.[0] as GeolocationPosition;
    expect(fix.timestamp).toBe(1700000000000);
    expect(fix.coords.latitude).toBe(14.58937);
    expect(fix.coords.longitude).toBe(120.98196);
    expect(fix.coords.accuracy).toBe(4.5);
    expect(fix.coords.speed).toBe(1.2);

    // Invalid coordinates are ignored rather than propagating NaN.
    emit('location', { lat: Number.NaN, lon: 120.98, accuracy: 4, timestamp: 1700000001000 });
    expect(onFix).toHaveBeenCalledTimes(1);

    emit('locationError', { code: 'PERMISSION_DENIED' });
    emit('locationError', { code: 'TIMEOUT' });
    emit('locationError', { code: 'POSITION_UNAVAILABLE' });
    expect(onError.mock.calls).toEqual([[1], [3], [2]]);

    await remove();
    await remove();
    expect(state.removeCalls).toEqual(['location', 'locationError']);

    emit('location', { lat: 14.59, lon: 120.98, accuracy: 5, timestamp: 1700000002000 });
    emit('locationError', { code: 'PERMISSION_DENIED' });
    expect(onFix).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(3);
  });

  test('cleans up partial listeners and forwards error code when listener registration rejects', async () => {
    state.native = true;
    state.platform = 'android';
    const onFix = vi.fn();
    const onError = vi.fn();

    pluginMock.addListener
      .mockImplementationOnce(async (eventName, fn) => {
        state.listeners.set(eventName, new Set([fn]));
        return {
          remove: async () => {
            state.removeCalls.push(eventName);
          },
        };
      })
      .mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'PERMISSION_DENIED' }));

    const remove = await platform.addNativeLocationListener(onFix, onError);
    expect(state.removeCalls).toEqual(['location']);
    expect(onError).toHaveBeenCalledWith(1);
    await expect(remove()).resolves.toBeUndefined();
  });

  test('speaks, stops speech, vibrates, and stops vibration on native Android', async () => {
    state.native = true;
    state.platform = 'android';

    await expect(platform.speakNative({ text: '  Turn left now. ', lang: 'en-US', rate: 1.1, volume: 0.8 })).resolves.toBe(true);
    expect(pluginMock.speak).toHaveBeenCalledWith({
      text: 'Turn left now.',
      lang: 'en-US',
      rate: 1.1,
      volume: 0.8,
    });

    await expect(platform.speakNative({ text: '   ', lang: 'en-US' })).resolves.toBe(false);
    expect(pluginMock.speak).toHaveBeenCalledTimes(1);

    await platform.stopNativeSpeech();
    expect(pluginMock.stopSpeech).toHaveBeenCalledTimes(1);

    await expect(platform.vibrateNative([100, -5, 120.4, Number.NaN, 400])).resolves.toBe(true);
    expect(pluginMock.vibrate).toHaveBeenCalledWith({ timings: [100, 120, 400] });

    await expect(platform.vibrateNative([-10])).resolves.toBe(false);
    expect(pluginMock.vibrate).toHaveBeenCalledTimes(1);

    await platform.stopNativeVibration();
    expect(pluginMock.stopVibration).toHaveBeenCalledTimes(1);
  });

  test('handles UNIMPLEMENTED errors on speak and vibrate gracefully', async () => {
    state.native = true;
    state.platform = 'android';

    pluginMock.speak.mockRejectedValueOnce(Object.assign(new Error('missing'), { code: 'UNIMPLEMENTED' }));
    await expect(platform.speakNative({ text: 'Hello', lang: 'en-US' })).resolves.toBe(false);

    pluginMock.vibrate.mockRejectedValueOnce(Object.assign(new Error('unavailable'), { code: 'UNAVAILABLE' }));
    await expect(platform.vibrateNative([60])).resolves.toBe(false);
  });
});
