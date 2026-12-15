import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { setActiveProfile, useActiveProfile } from '../app/active-profile';
import { m } from '../i18n';
import { BASE_PROFILES } from '../routing/profiles';
import type { BaseProfileId } from '../routing/types';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import standards from './standards.json';
import './needs.css';

const options = [
  ['standard', 'standard', m.profile_base_standard_name, m.atlas_needs_standard],
  ['wheelchair', 'wheelchair', m.profile_base_wheelchair_name, m.atlas_needs_wheels],
  ['cane_senior', 'cane', m.profile_base_cane_senior_name, m.atlas_needs_cane],
  ['blind_low_vision', 'low-vision', m.profile_base_blind_low_vision_name, m.atlas_needs_blind],
  ['ligtas_night', 'ligtas-night', m.profile_base_ligtas_night_name, m.atlas_needs_night],
] as const;

const welcomeKey = 'landas.needs.welcome.v1';

function firstVisit() {
  try {
    return !localStorage.getItem(welcomeKey);
  } catch {
    return true;
  }
}

function dismissWelcome() {
  try {
    localStorage.setItem(welcomeKey, 'seen');
  } catch {
    // Navigation and the in-memory profile still work without storage.
  }
}

export function Component() {
  const active = useActiveProfile();
  const [choice, setChoice] = useState<BaseProfileId>(active.base);
  const [welcome] = useState(firstVisit);
  const navigate = useNavigate();

  return (
    <section className="folio">
      <header className="folio-heading">
        <h1>{m.atlas_needs_title()}</h1>
        <p>{m.atlas_needs_intro()}</p>
      </header>
      <div className="folio-note needs-intro">
        <Turtle state={welcome ? 'idle' : 'explaining'} size={88} />
        <div>
          {welcome && <strong>{m.atlas_needs_welcome()}</strong>}
          <p>{m.atlas_needs_privacy()}</p>
          {welcome && (
            <Link to="/" onClick={dismissWelcome}>
              {m.atlas_needs_skip()}
            </Link>
          )}
        </div>
      </div>
      <form
        className="folio-body needs-form"
        onSubmit={(event) => {
          event.preventDefault();
          setActiveProfile(choice);
          dismissWelcome();
          void navigate('/');
        }}
      >
        <fieldset className="needs-options">
          <legend className="t-title">{m.atlas_needs_choose()}</legend>
          {options.map(([id, icon, name, hint]) => (
            <label className="needs-row" key={id}>
              <Icon name={`profile-${icon}`} size={32} />
              <span>
                <strong>{name()}</strong>
                <small>{hint()}</small>
              </span>
              <input type="radio" name="profile" value={id} checked={id === choice} onChange={() => setChoice(id)} />
            </label>
          ))}
        </fieldset>
        <button className="btn btn-primary" type="submit">
          <Icon name="state-ok" />
          {m.atlas_needs_apply_button()}
        </button>
        <Limits choice={choice} />
      </form>
    </section>
  );
}

function Limits({ choice }: { choice: BaseProfileId }) {
  const { stairsAllowed, maxInclinePermille, minWidthCm, maxKerbMm, speedMps } = BASE_PROFILES[choice].limits;
  const none = m.atlas_needs_unlimited();
  const rows = [
    [m.atlas_needs_stairs(), stairsAllowed.value ? m.atlas_needs_allowed() : m.atlas_needs_avoid(), stairsAllowed],
    [
      m.atlas_needs_slope(),
      maxInclinePermille.value === null ? none : m.atlas_needs_rise({ rise: maxInclinePermille.value / 10 }),
      maxInclinePermille,
    ],
    [
      m.atlas_needs_width(),
      minWidthCm.value === null ? none : m.atlas_needs_cm({ length: minWidthCm.value }),
      minWidthCm,
    ],
    [
      m.atlas_needs_curb(),
      maxKerbMm.value === null ? none : m.atlas_needs_cm({ length: maxKerbMm.value / 10 }),
      maxKerbMm,
    ],
    [m.atlas_needs_speed(), m.atlas_needs_pace({ speed: speedMps.value }), speedMps],
  ] as const;
  return (
    <details className="needs-facts" data-disclosure="more">
      <summary>{m.place_more_button()}</summary>
      <dl>
        {rows.map(([label, value, limit]) => {
          const standard = standards.standards[limit.source.standard as keyof typeof standards.standards];
          return (
            <div key={label}>
              <dt>
                {label}
                <small>{standard.name}</small>
              </dt>
              <dd>{value}</dd>
            </div>
          );
        })}
      </dl>
      <p>{m.atlas_needs_unknown()}</p>
    </details>
  );
}
