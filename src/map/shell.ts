/**
 * What the map shell (HomePage.tsx) shares with the surfaces shown over its one map: home, a place, a station. The map
 * stays mounted while they change, so moving between them never reloads it.
 */
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router';
import type { ModeState } from '../modes/modes';
import type { Profile } from '../routing/types';
import type { CoverageArea } from './coverage';
import type { StreetPick } from './inspect';
import type { MapViewState } from './MapView';

export interface Spot {
  lon: number;
  lat: number;
}

/** One reported problem picked on the map or in a list. */
export interface ReportPick {
  id: string;
  /** The street name drawn nearest the mark, when the map has one. */
  street?: string;
}

/** What is open over the map home, kept in the browser history so Back closes it. */
export type HomeState = {
  card?: { kind: 'street'; pick: StreetPick } | { kind: 'report'; pick: ReportPick } | { kind: 'near' };
  /** Search was opened to save a place. */
  add?: boolean;
} | null;

export interface MapShell {
  /** The live map, or null while it is still on its way (or cannot be had). */
  map: MapLibreMap | null;
  /** This phone has no way to draw the map; `map` stays null. */
  cannotDraw: boolean;
  view: MapViewState | null;
  /** Where the map starts, known before it draws. */
  start: { lon: number; lat: number; zoom: number };
  area: CoverageArea | null;
  modes: ModeState;
  profile: Profile;
  online: boolean;
  wide: boolean;
  /** Moves the map to one spot, or so that all of them show. Waits for the map when it is still loading. */
  frame: (spots: Spot[], zoom?: number) => void;
}

export const useMapShell = () => useOutletContext<MapShell>();

/** Opens a card over the map home. From another card it takes that card's place, so one Back closes them all. */
export function useOpenCard() {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(
    (card: NonNullable<NonNullable<HomeState>['card']>) => {
      const over = location.pathname === '/' && !!(location.state as HomeState)?.card;
      void navigate('/', { state: { card } satisfies HomeState, replace: over });
    },
    [navigate, location],
  );
}

/** Reading starts at a place's title once it is known, unless the walker has already moved on or just opened the app here. */
export function useTitleFocus(ready: boolean, id: string) {
  const first = useLocation().key === 'default';
  useEffect(() => {
    if (ready && !first && document.activeElement === document.body) document.getElementById(id)?.focus({ preventScroll: true });
  }, [ready, first, id]);
}

/** Back to where the walker came from, or to the map when they opened this address directly. */
export function useBack() {
  const navigate = useNavigate();
  const first = useLocation().key === 'default';
  return useCallback(() => void (first ? navigate('/', { replace: true }) : navigate(-1)), [first, navigate]);
}
