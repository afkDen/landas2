import { Link } from 'react-router';
import { m } from '../i18n';
import type { Profile } from '../routing/types';
import { Icon } from './Icon';

/** "Your needs" (replaces the status card): the active profile, one line of what it means, and Change. */
const BASE = {
  wheelchair: ['profile-wheelchair', m.profile_base_wheelchair_name, m.shell_needs_wheelchair],
  cane_senior: ['profile-cane', m.profile_base_cane_senior_name, m.shell_needs_cane_senior],
  blind_low_vision: ['profile-low-vision', m.profile_base_blind_low_vision_name, m.shell_needs_blind_low_vision],
  ligtas_night: ['profile-ligtas-night', m.profile_base_ligtas_night_name, m.shell_needs_ligtas_night],
  standard: ['profile-standard', m.profile_base_standard_name, m.shell_needs_standard],
} as const;

export function NeedsRow({ profile, name }: { profile: Profile; name?: string }) {
  const [icon, baseName, summary] = BASE[profile.base];
  const title = name ?? baseName();
  return (
    <div className="r2-needs">
      <Icon name={icon} />
      <span className="text">
        <b>{title}</b>
        <span>{summary()}</span>
      </span>
      <Link className="r2-link" to="/profiles" aria-label={`${m.shell_needs_change()}: ${m.shell_needs_label()}, ${title}`}>
        {m.shell_needs_change()}
      </Link>
    </div>
  );
}
