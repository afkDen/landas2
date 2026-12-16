import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { setActiveProfile, useActiveProfile, useSavedProfiles } from '../app/active-profile';
import { m } from '../i18n';
import { BASE_PROFILES } from '../routing/profiles';
import { buildProfile, isBase, isSaved, type Saved } from './saved';
import type { Profile, SourceRef } from '../routing/types';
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
  const saved = useSavedProfiles();
  const [choice, setChoice] = useState(active.id);
  const selected = saved.find((p) => p.id === choice);
  const profile = selected ? buildProfile(selected) : BASE_PROFILES[isBase(choice) ? choice : 'standard'];
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const { state } = useLocation();
  const [welcome] = useState(firstVisit);
  const navigate = useNavigate();

  function apply(id: string, entries = saved) {
    dismissWelcome();
    if (!setActiveProfile(id, entries)) {
      setChoice(id);
      setEditing(false);
      setError(m.needs_storage());
      return;
    }
    void navigate(state?.fromPlan ? '/plan' : '/');
  }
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
          {welcome && <p>{m.needs_welcome()}</p>}
          <p>{m.atlas_needs_privacy()}</p>
          {welcome && (
            <Link to="/" onClick={dismissWelcome}>
              {m.atlas_needs_skip()}
            </Link>
          )}
        </div>
      </div>
      {editing ? (
        <Editor
          profile={profile}
          entry={selected}
          entries={saved}
          apply={apply}
          cancel={() => setEditing(false)}
          remove={() => {
            const id = active.id === choice ? 'standard' : active.id;
            setChoice(id);
            setEditing(false);
            if (
              !setActiveProfile(
                id,
                saved.filter((p) => p.id !== choice),
              )
            )
              setError(m.needs_storage());
          }}
          active={active.id === choice}
        />
      ) : (
        <form
          className="folio-body needs-form"
          onSubmit={(event) => {
            event.preventDefault();
            apply(choice);
          }}
        >
          <fieldset className="needs-options">
            <legend className="t-title">{m.atlas_needs_choose()}</legend>
            {saved.map((p) => {
              const [, icon, name] = options.find(([base]) => base === p.base)!;
              return (
                <label key={p.id} className="needs-row">
                  <Icon name={`profile-${icon}`} size={32} />
                  <span>
                    <strong>{p.name}</strong>
                    <small>{m.needs_based({ profile: name() })}</small>
                  </span>
                  <input
                    type="radio"
                    name="profile"
                    value={p.id}
                    checked={p.id === choice}
                    onChange={() => setChoice(p.id)}
                  />
                </label>
              );
            })}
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
          {error && (
            <p role="alert">
              {error} <Link to="/">{m.atlas_needs_skip()}</Link>
            </p>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
            {selected ? m.needs_edit() : m.needs_new()}
          </button>
          <Limits profile={profile} />
        </form>
      )}
    </section>
  );
}

function source(ref: SourceRef) {
  if (ref.standard === 'user') return m.needs_personal();
  const standard = standards.standards[ref.standard as keyof typeof standards.standards];
  const item = (standard.items as Record<string, { pdfPage?: number }>)[ref.item];
  const name = ref.standard === 'bp344_2024' ? m.needs_bp() : standard.name;
  return item?.pdfPage ? m.needs_page({ source: name, page: item.pdfPage }) : name;
}

function Limits({ profile }: { profile: Profile }) {
  const { stairsAllowed, maxInclinePermille, minWidthCm, maxKerbMm, speedMps } = profile.limits;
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
          return (
            <div key={label}>
              <dt>
                {label}
                <small>{source(limit.source)}</small>
              </dt>
              <dd>{value}</dd>
            </div>
          );
        })}
      </dl>
      <p>{profile.missingData === 'cautious' ? m.needs_cautious() : m.atlas_needs_unknown()}</p>
    </details>
  );
}

function Editor({
  profile,
  entry,
  entries,
  apply,
  cancel,
  remove,
  active,
}: {
  profile: Profile;
  entry?: Saved;
  entries: Saved[];
  apply: (id: string, entries: Saved[]) => void;
  cancel: () => void;
  remove: () => void;
  active: boolean;
}) {
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [personal, setPersonal] = useState<Record<string, boolean>>({});
  const defaults = BASE_PROFILES[profile.base].limits;
  const nameField = useRef<HTMLInputElement>(null);
  useEffect(() => nameField.current?.focus(), []);
  const modes = ['optimistic', 'cautious'] as const;
  const fields = [
    ['maxInclinePermille', m.needs_rise(), 10, 0, 100, 0.1],
    ['minWidthCm', m.needs_width(), 1, 1, 1000, 1],
    ['maxKerbMm', m.needs_curb(), 10, 0, 100, 0.1],
    ['speedMps', m.needs_speed(), 1, 0.1, 10, 0.01],
  ] as const;
  const [, , baseName] = options.find(([id]) => id === profile.base)!;
  return (
    <form
      className="folio-body needs-form needs-editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirm) return;
        const data = new FormData(event.currentTarget);
        const name = String(data.get('name')).trim();
        if (
          entries.some((p) => p.id !== entry?.id && p.name.toLowerCase() === name.toLowerCase()) ||
          options.some(([, , label]) => label().toLowerCase() === name.toLowerCase())
        ) {
          setError(m.needs_duplicate());
          return;
        }
        const id = entry?.id ?? 'custom:' + crypto.randomUUID();
        const limits = Object.fromEntries(
          fields.map(([key, , scale]) => {
            const raw = data.get(key);
            return [key, raw === '' ? null : scale === 10 ? Math.round(Number(raw) * scale) : Number(raw)];
          }),
        );
        const next = {
          name,
          id,
          base: profile.base,
          missingData: data.get('missing'),
          limits: { ...limits, stairsAllowed: data.has('stairs') },
        };
        if (!isSaved(next)) {
          setError(m.needs_error());
          return;
        }
        apply(id, [next, ...entries.filter((p) => p.id !== id)]);
      }}
    >
      <h2 className="t-title">{m.needs_based({ profile: baseName() })}</h2>
      <label>
        {m.needs_name()}
        <input ref={nameField} name="name" defaultValue={entry?.name} required maxLength={32} autoComplete="off" />
      </label>
      <p>{m.needs_blank()}</p>
      <div className="needs-fields">
        {fields.map(([key, label, scale, min, max, step]) => {
          const limit = profile.limits[key];
          return (
            <label key={key}>
              {label}
              <input
                aria-label={label}
                type="number"
                inputMode="decimal"
                name={key}
                aria-describedby={key}
                onChange={({ target }) =>
                  setPersonal({
                    ...personal,
                    [key]: (target.value === '' ? null : Number(target.value) * scale) !== defaults[key].value,
                  })
                }
                min={min}
                max={max}
                step={step}
                required={key === 'speedMps'}
                placeholder={key === 'speedMps' ? undefined : m.atlas_needs_unlimited()}
                defaultValue={limit.value === null ? '' : limit.value / scale}
              />
              <small id={key}>
                {(personal[key] ?? limit.source.standard === 'user')
                  ? m.needs_personal()
                  : source(defaults[key].source)}
              </small>
            </label>
          );
        })}
      </div>
      <label className="display-option">
        <span>
          {m.needs_stairs()}
          <small>
            {(personal.stairs ?? profile.limits.stairsAllowed.source.standard === 'user')
              ? m.needs_personal()
              : source(defaults.stairsAllowed.source)}
          </small>
        </span>
        <input
          name="stairs"
          onChange={({ target }) =>
            setPersonal({ ...personal, stairs: target.checked !== defaults.stairsAllowed.value })
          }
          type="checkbox"
          defaultChecked={profile.limits.stairsAllowed.value}
        />
      </label>
      <fieldset className="needs-options">
        <legend>{m.needs_missing()}</legend>
        {modes.map((mode) => (
          <label key={mode} className="needs-row">
            <input type="radio" name="missing" value={mode} defaultChecked={profile.missingData === mode} />
            <span>{mode === 'optimistic' ? m.needs_open() : m.needs_cautious()}</span>
          </label>
        ))}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {entry && confirm ? (
        <div key="confirm" role="group">
          <strong>{m.needs_confirm({ name: entry.name })}</strong>
          {active && <p>{m.needs_default()}</p>}
          <button className="btn btn-secondary" type="button" onClick={remove}>
            {m.needs_delete()}
          </button>
          <button className="btn btn-quiet" type="button" onClick={() => setConfirm(false)}>
            {m.needs_keep()}
          </button>
        </div>
      ) : (
        <div>
          <button className="btn btn-primary" type="submit">
            {m.needs_save()}
          </button>
          <button className="btn btn-secondary" type="button" onClick={cancel}>
            {m.needs_cancel()}
          </button>
          {entry && (
            <button className="btn btn-quiet" type="button" onClick={() => setConfirm(true)}>
              {m.needs_delete()}
            </button>
          )}
        </div>
      )}
    </form>
  );
}
