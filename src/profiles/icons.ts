import type { BaseProfileId } from '../routing/types';

const ICONS: Record<BaseProfileId, string> = {
  standard: 'profile-standard',
  wheelchair: 'profile-wheelchair',
  cane_senior: 'profile-cane',
  blind_low_vision: 'profile-low-vision',
  ligtas_night: 'profile-ligtas-night',
};

/** The icon of a walking profile; a custom one wears the icon of the profile it is based on. */
export const profileIcon = (base: BaseProfileId) => ICONS[base];
