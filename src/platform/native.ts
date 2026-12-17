import { Capacitor, registerPlugin, type Plugin, type PluginListenerHandle } from '@capacitor/core';

export interface NativeLocationPayload {
  lat: number;
  lon: number;
  accuracy: number;
  timestamp: number;
  speed?: number | null;
}

export interface NativeErrorPayload {
  code?: string;
  message?: string;
}

export interface LandasGuidancePlugin extends Plugin {
  startGuidance(options: { title: string; body: string }): Promise<{ started: boolean }>;
  stopGuidance(): Promise<void>;
  speak(options: { text: string; lang: string; rate?: number; volume?: number }): Promise<{ spoken: boolean }>;
  stopSpeech(): Promise<void>;
  vibrate(options: { timings: number[] }): Promise<{ vibrated: boolean }>;
  stopVibration(): Promise<void>;
  addListener(
    eventName: 'location',
    listenerFunc: (payload: NativeLocationPayload) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'locationError',
    listenerFunc: (payload: NativeErrorPayload) => void,
  ): Promise<PluginListenerHandle>;
}

const LandasGuidance = registerPlugin<LandasGuidancePlugin>('LandasGuidance');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function errorCodeOf(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return undefined;
}

export function mapLocationErrorCode(code?: string): number {
  switch (code) {
    case 'PERMISSION_DENIED':
      return 1;
    case 'TIMEOUT':
      return 3;
    case 'POSITION_UNAVAILABLE':
    case 'UNAVAILABLE':
    case 'UNIMPLEMENTED':
    default:
      return 2;
  }
}

function toGeolocationPosition(payload: NativeLocationPayload): GeolocationPosition | null {
  if (
    !payload ||
    !Number.isFinite(payload.lat) ||
    !Number.isFinite(payload.lon) ||
    !Number.isFinite(payload.accuracy) ||
    !Number.isFinite(payload.timestamp)
  ) {
    return null;
  }
  const speed = typeof payload.speed === 'number' && Number.isFinite(payload.speed) ? payload.speed : null;
  const coords: GeolocationCoordinates = {
    latitude: payload.lat,
    longitude: payload.lon,
    accuracy: payload.accuracy,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed,
    toJSON() {
      return this;
    },
  };
  return {
    timestamp: payload.timestamp,
    coords,
    toJSON() {
      return this;
    },
  };
}

export async function startWalkGuidance(options: { title: string; body: string }): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const result = await LandasGuidance.startGuidance(options);
    return Boolean(result?.started);
  } catch (err) {
    const code = errorCodeOf(err);
    if (code === 'PERMISSION_DENIED' || code === 'UNIMPLEMENTED' || code === 'UNAVAILABLE') {
      return false;
    }
    return false;
  }
}

export async function stopWalkGuidance(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LandasGuidance.stopGuidance();
  } catch (err) {
    const code = errorCodeOf(err);
    if (code === 'UNIMPLEMENTED' || code === 'UNAVAILABLE') return;
  }
}

export async function addNativeLocationListener(
  onFix: (pos: GeolocationPosition) => void,
  onError: (code: number) => void,
): Promise<() => Promise<void>> {
  if (!isNativeAndroid()) return async () => {};
  const handles: PluginListenerHandle[] = [];
  let removed = false;
  try {
    const locationHandle = await LandasGuidance.addListener('location', (payload) => {
      if (removed) return;
      const position = toGeolocationPosition(payload);
      if (position) onFix(position);
    });
    handles.push(locationHandle);

    const errorHandle = await LandasGuidance.addListener('locationError', (payload) => {
      if (removed) return;
      onError(mapLocationErrorCode(payload?.code));
    });
    handles.push(errorHandle);
  } catch (err) {
    await Promise.allSettled(handles.map((handle) => handle.remove()));
    onError(mapLocationErrorCode(errorCodeOf(err)));
    return async () => {};
  }

  return async () => {
    if (removed) return;
    removed = true;
    await Promise.allSettled(handles.map((handle) => handle.remove()));
  };
}

export async function speakNative(options: {
  text: string;
  lang: string;
  rate?: number;
  volume?: number;
}): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  const text = options.text.trim();
  if (!text) return false;
  const payload: { text: string; lang: string; rate?: number; volume?: number } = {
    text,
    lang: options.lang,
  };
  if (typeof options.rate === 'number' && Number.isFinite(options.rate)) {
    payload.rate = Math.min(2, Math.max(0.1, options.rate));
  }
  if (typeof options.volume === 'number' && Number.isFinite(options.volume)) {
    payload.volume = Math.min(1, Math.max(0, options.volume));
  }
  try {
    const result = await LandasGuidance.speak(payload);
    return Boolean(result?.spoken);
  } catch (err) {
    const code = errorCodeOf(err);
    if (code === 'UNIMPLEMENTED' || code === 'UNAVAILABLE') return false;
    return false;
  }
}

export async function stopNativeSpeech(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LandasGuidance.stopSpeech();
  } catch (err) {
    const code = errorCodeOf(err);
    if (code === 'UNIMPLEMENTED' || code === 'UNAVAILABLE') return;
  }
}

export async function vibrateNative(timingsMs: number[]): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  const timings = timingsMs.filter((n) => Number.isFinite(n) && n >= 0).map((n) => Math.round(n));
  if (!timings.length) return false;
  try {
    const result = await LandasGuidance.vibrate({ timings });
    return Boolean(result?.vibrated);
  } catch (err) {
    const code = errorCodeOf(err);
    if (code === 'UNIMPLEMENTED' || code === 'UNAVAILABLE') return false;
    return false;
  }
}

export async function stopNativeVibration(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LandasGuidance.stopVibration();
  } catch (err) {
    const code = errorCodeOf(err);
    if (code === 'UNIMPLEMENTED' || code === 'UNAVAILABLE') return;
  }
}
