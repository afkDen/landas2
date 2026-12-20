import { useCallback, useState } from 'react';
import type { Profile } from '../routing/types';

/**
 * The map's layer switches (DIRECTION §0.1 "Quiet by default, everything one tap away"). On at first: route fit and the
 * train stations (few, and they carry the step-free badge). Off at first: flood areas, bus and jeepney stops and rest
 * stops, except that a profile that relies on rest stops (wheelchair, cane and senior) turns rest stops on until the
 * walker chooses. Choices are saved on this device and stay between visits.
 */
export interface LayerChoice {
  fit: boolean;
  flood: boolean;
  stations: boolean;
  stops: boolean;
  /** Unset: follow the need profile. */
  rest?: boolean;
}

export const LAYER_DEFAULTS: LayerChoice = { fit: true, flood: false, stations: true, stops: false };
const KEY = 'landas.map.layers.v1';

/** Need profiles that plan around places to sit and rest. */
export const restByProfile = (profile: Pick<Profile, 'base'>) => profile.base === 'wheelchair' || profile.base === 'cane_senior';

export function readLayerChoice(): LayerChoice {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<LayerChoice> | null;
    if (!raw || typeof raw !== 'object') return { ...LAYER_DEFAULTS };
    const flag = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
    return {
      fit: flag(raw.fit, LAYER_DEFAULTS.fit),
      flood: flag(raw.flood, LAYER_DEFAULTS.flood),
      stations: flag(raw.stations, LAYER_DEFAULTS.stations),
      stops: flag(raw.stops, LAYER_DEFAULTS.stops),
      ...(typeof raw.rest === 'boolean' && { rest: raw.rest }),
    };
  } catch {
    return { ...LAYER_DEFAULTS };
  }
}

function saveLayerChoice(c: LayerChoice) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // Private mode or full storage: the choice holds for this visit only.
  }
}

/** The layers the map draws (style.ts and places/map-style.ts names) and the switches that set them. */
export function useLayerChoice(profile: Pick<Profile, 'base'>) {
  const [choice, setChoice] = useState(readLayerChoice);
  const set = useCallback((patch: Partial<LayerChoice>) => {
    setChoice((c) => {
      const next = { ...c, ...patch };
      saveLayerChoice(next);
      return next;
    });
  }, []);
  const fromProfile = choice.rest === undefined && restByProfile(profile);
  const rest = choice.rest ?? restByProfile(profile);
  return {
    choice,
    set,
    /** Rest stops are on because the need profile asks for them (the sheet says so). */
    restFromProfile: fromProfile,
    layers: { fit: choice.fit, flood: choice.flood, stations: choice.stations, transit: choice.stops, rest },
  };
}
