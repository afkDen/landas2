/** "Say what I pass": names stops and stations as the walker moves, on screen and aloud when voice is on. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getAppLocale, m } from '../i18n';
import { formatDistance, speakDistance } from '../i18n/format';
import { findLocalVoice } from '../i18n/voice';
import type { StopsIndex } from '../places/data';
import type { StationsData } from '../places/stations-types';
import { nearbyStops, type Point, selectAroundCallouts } from './a11y/around';
import { DIRECTION, stopLabel } from './words';

export interface StopData { stops: StopsIndex | null; stations: StationsData | null }

function hush() {
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* speech unavailable */
  }
}

function speak(text: string) {
  try {
    if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return;
    const locale = getAppLocale();
    const voice = findLocalVoice(locale, window.speechSynthesis.getVoices?.() ?? []);
    // Filipino read by an English voice is not understandable; the words stay on screen instead.
    if (locale === 'fil' && !voice) return;
    window.speechSynthesis.cancel();
    const say = new SpeechSynthesisUtterance(text);
    if (voice) say.voice = voice;
    say.lang = voice?.lang ?? (locale === 'fil' ? 'fil-PH' : 'en-PH');
    window.speechSynthesis.speak(say);
  } catch {
    /* speech unavailable */
  }
}

/** Without a location it names what is around the middle of the map once, and says so. */
export function useAroundMe(data: StopData | null, center: Point, voice: boolean) {
  const [on, setOn] = useState(false);
  const [text, setText] = useState('');
  const latest = useRef({ data, center, voice });
  useEffect(() => {
    latest.current = { data, center, voice };
  });
  const said = useRef(new Set<string>());
  const waiting = useRef<{ at: Point; fallback: boolean } | null>(null);

  const call = useCallback((at: Point, fallback: boolean) => {
    const { data: loaded, voice: aloud } = latest.current;
    if (!loaded) {
      waiting.current = { at, fallback };
      return;
    }
    const hits = selectAroundCallouts(at, nearbyStops(at, loaded.stops, loaded.stations, 300, 12), said.current, 120);
    const words = (distance: (m: number) => string) => hits
      .map((s) => m.map_twin_around_callout({ name: s.name || stopLabel(s.kind), distance: distance(s.distanceM), direction: DIRECTION[s.direction]() }))
      .join(' ');
    if (!hits.length) return void (fallback && setText(m.map_twin_around_fallback()));
    setText(fallback ? `${m.map_twin_around_fallback()} ${words(formatDistance)}` : words(formatDistance));
    if (aloud) speak(words(speakDistance));
  }, []);

  useEffect(() => {
    const w = waiting.current;
    if (!data || !w || !on) return;
    waiting.current = null;
    call(w.at, w.fallback);
  }, [data, on, call]);

  useEffect(() => {
    if (!on) return;
    said.current.clear();
    let watch: number | null = null;
    const fallback = () => call(latest.current.center, true);
    if ('geolocation' in navigator) {
      watch = navigator.geolocation.watchPosition(
        (pos) => call({ lon: pos.coords.longitude, lat: pos.coords.latitude }, false),
        () => {
          if (watch !== null) navigator.geolocation.clearWatch(watch);
          watch = null;
          fallback();
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
      );
    } else fallback();
    return () => {
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      waiting.current = null;
      hush();
    };
  }, [on, call]);

  const toggle = () => {
    setText(on ? m.map_twin_around_off() : m.map_twin_around_on());
    setOn(!on);
  };
  return { on, text, toggle };
}
