import { BASE_PROFILES, makeProfile } from '../routing/profiles';
import type { BaseProfileId, HardLimits, Profile } from '../routing/types';

export interface Saved {
  id: string;
  name: string;
  base: BaseProfileId;
  missingData: Profile['missingData'];
  limits: { [K in keyof HardLimits]: HardLimits[K]['value'] };
}

export function isBase(id: unknown): id is BaseProfileId {
  return typeof id === 'string' && Object.hasOwn(BASE_PROFILES, id);
}

function optional(value: unknown, min: number, max: number) {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max);
}

export function isSaved(value: unknown): value is Saved {
  const p = value as Saved;
  const l = p?.limits;
  return (
    !!l &&
    isBase(p.base) &&
    typeof p.id === 'string' &&
    p.id.startsWith('custom:') &&
    typeof p.name === 'string' &&
    !!p.name.trim() &&
    p.name.length <= 32 &&
    (p.missingData === 'optimistic' || p.missingData === 'cautious') &&
    optional(l.maxInclinePermille, 0, 1000) &&
    optional(l.minWidthCm, 1, 1000) &&
    optional(l.maxKerbMm, 0, 1000) &&
    typeof l.stairsAllowed === 'boolean' &&
    Number.isFinite(l.speedMps) &&
    l.speedMps >= 0.1 &&
    l.speedMps <= 10
  );
}

export function buildProfile(saved: Saved): Profile {
  const { base, id, limits, missingData } = saved;
  return makeProfile(base, { id, limits, missingData });
}
