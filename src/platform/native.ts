import { Capacitor, registerPlugin, type Plugin, type PluginListenerHandle } from '@capacitor/core';
import { m } from '../i18n';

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
  startGuidance(options: { title: string; body: string; stopLabel?: string }): Promise<{ started: boolean }>;
  stopGuidance(): Promise<void>;
  hasVoice(options?: { lang?: string }): Promise<{ available: boolean }>;
  speak(options: { text: string; lang: string; rate?: number; volume?: number }): Promise<{ spoken: boolean }>;
  stopSpeech(): Promise<void>;
  vibrate(options: { timings: number[] }): Promise<{ vibrated: boolean }>;
  stopVibration(): Promise<void>;
  /** Whether passkeys work inside the app: the phone's WebView has to support them. */
  passkeys(): Promise<{ available: boolean }>;
  /** Opens the sign-in page of the website in the phone's browser. */
  openInBrowser(): Promise<{ opened: boolean }>;
  /** Asks the phone where to keep a text file and writes it there. */
  saveFile(options: { name: string; text: string; type: string }): Promise<{ saved: boolean }>;
  addListener(
    eventName: 'location',
    listenerFunc: (payload: NativeLocationPayload) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'locationError',
    listenerFunc: (payload: NativeErrorPayload) => void,
  ): Promise<PluginListenerHandle>;
  addListener(eventName: 'stopPressed', listenerFunc: () => void): Promise<PluginListenerHandle>;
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

export async function startWalkGuidance(options: {
  title: string;
  body: string;
  stopLabel?: string;
}): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    // The notification's stop button is in the app language, never the English default of the service.
    const result = await LandasGuidance.startGuidance({
      title: options.title,
      body: options.body,
      stopLabel: options.stopLabel?.trim() || m.guide_stop(),
    });
    return Boolean(result?.started);
  } catch (err) {
    const code = errorCodeOf(err);
    if (code === 'PERMISSION_DENIED' || code === 'UNIMPLEMENTED' || code === 'UNAVAILABLE') {
      return false;
    }
    return false;
  }
}

export async function hasNativeVoice(lang = 'en-PH'): Promise<boolean | null> {
  if (!isNativeAndroid()) return null;
  const normalized = lang.trim() || 'en-PH';
  try {
    const result = await LandasGuidance.hasVoice({ lang: normalized });
    return typeof result?.available === 'boolean' ? result.available : null;
  } catch {
    // UNIMPLEMENTED (older shell) or UNAVAILABLE: unknown, so the caller keeps its own fallback.
    return null;
  }
}

export async function nativePasskeys(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    return (await LandasGuidance.passkeys())?.available === true;
  } catch {
    return false;
  }
}

export async function openInBrowser(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    return (await LandasGuidance.openInBrowser())?.opened === true;
  } catch {
    return false;
  }
}

export async function saveNativeFile(options: { name: string; text: string; type: string }): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    return (await LandasGuidance.saveFile(options))?.saved === true;
  } catch {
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

/** Runs when the walker presses Stop in the Android notification. Returns how to stop listening. */
export function onStopPressed(run: () => void): () => void {
  if (!isNativeAndroid()) return () => {};
  const handle = LandasGuidance.addListener('stopPressed', run);
  handle.catch(() => {});
  return () => void handle.then((h) => h.remove()).catch(() => {});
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
