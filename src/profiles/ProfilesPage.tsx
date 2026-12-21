import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { setActiveProfile, useActiveProfile, useSavedProfiles } from '../app/active-profile';
import { m } from '../i18n';
import { BASE_PROFILES } from '../routing/profiles';
import { profileIcon } from './icons';
import { isSaved, type Saved } from './saved';
import type { Profile, SourceRef } from '../routing/types';
import { Icon } from '../ui/Icon';
import { Card, Col, Page, PageGrid, Rows, Section } from '../ui/Page';
import { Turtle } from '../ui/Turtle';
import standards from './standards.json';
import './needs.css';

const options = [
  ['standard', m.profile_base_standard_name, m.atlas_needs_standard],
  ['wheelchair', m.profile_base_wheelchair_name, m.atlas_needs_wheels],
  ['cane_senior', m.profile_base_cane_senior_name, m.atlas_needs_cane],
  ['blind_low_vision', m.profile_base_blind_low_vision_name, m.atlas_needs_blind],
  ['ligtas_night', m.profile_base_ligtas_night_name, m.atlas_needs_night],
] as const;

const nameOf = (base: Profile['base']) => options.find(([id]) => id === base)![1]();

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
  const own = saved.find((p) => p.id === active.id);
  const [editing, setEditing] = useState<'new' | 'edit' | null>(null);
  const [error, setError] = useState('');
  const { state } = useLocation();
  const [welcome] = useState(firstVisit);
  const navigate = useNavigate();
  const back = state?.fromPlan ? '/plan' : '/you';

  function apply(id: string, entries = saved) {
    dismissWelcome();
    setEditing(null);
    if (!setActiveProfile(id, entries)) setError(m.needs_storage());
    else void navigate(state?.fromPlan ? '/plan' : '/');
  }
  if (editing)
    return (
      <Page title={editing === 'edit' ? m.needs_edit() : m.needs_new()}>
        <Editor
          profile={active}
          entry={editing === 'edit' ? own : undefined}
          entries={saved}
          apply={apply}
          cancel={() => setEditing(null)}
          remove={() => {
            setEditing(null);
            if (!setActiveProfile(active.base, saved.filter((p) => p.id !== active.id))) setError(m.needs_storage());
          }}
        />
      </Page>
    );
  const tile = (id: string, base: Profile['base'], name: string, line: string) => (
    <li key={id}>
      <button type="button" className="needs-tile" aria-pressed={active.id === id} onClick={() => apply(id)}>
        <Icon name={profileIcon(base)} variant="duo" />
        <b>{name}</b>
        <span className="needs-line">{line}</span>
        <span className="needs-use">
          {active.id === id && <Icon name="state-ok" weight="bold" />}
          {active.id === id ? m.walk_needs_on() : m.walk_needs_use()}
        </span>
      </button>
    </li>
  );
  return (
    <Page title={m.atlas_needs_title()} lead={m.atlas_needs_intro()} back={{ to: back }}>
      {welcome && (
        <div className="r2-hero ok r2-decal">
          <div>
            <h2 className="r2-hero-title">{m.atlas_needs_welcome()}</h2>
            <p>{m.needs_welcome()}</p>
            <div className="r2-actions">
              <Link className="r2-btn r2-btn-secondary" to="/" onClick={dismissWelcome}>
                {m.atlas_needs_skip()}
              </Link>
            </div>
          </div>
          <Turtle state="idle" size={132} />
        </div>
      )}
      {error && (
        <p role="alert">
          {error} <Link to="/">{m.atlas_needs_skip()}</Link>
        </p>
      )}
      {saved.length > 0 && (
        <Section title={m.walk_needs_yours()} id="needs-own">
          <ul className="needs-tiles">
            {saved.map((p) => tile(p.id, p.base, p.name, m.needs_based({ profile: nameOf(p.base) })))}
          </ul>
        </Section>
      )}
      <Section title={m.atlas_needs_choose()} id="needs-all">
        <ul className="needs-tiles">{options.map(([id, name, hint]) => tile(id, id, name(), hint()))}</ul>
      </Section>
      <PageGrid>
        <Section title={m.walk_needs_what()} id="needs-what">
          <Limits profile={active} />
        </Section>
        <Col>
          <Card pad>
            <div className="needs-own-card">
              <Turtle state="explaining" size={88} />
              <div>
                <h2 className="r2-section-title">{own ? own.name : m.walk_needs_none()}</h2>
                <p className="r2-sub">{m.atlas_needs_privacy()}</p>
              </div>
            </div>
            <button type="button" className="r2-btn r2-btn-secondary" onClick={() => setEditing(own ? 'edit' : 'new')}>
              {own ? m.needs_edit() : m.needs_new()}
            </button>
            {own && (
              <button type="button" className="r2-link" onClick={() => setEditing('new')}>{m.needs_new()}</button>
            )}
          </Card>
        </Col>
      </PageGrid>
    </Page>
  );
}

function source(ref: SourceRef) {
  if (ref.standard === 'user') return m.needs_personal();
  const standard = standards.standards[ref.standard as keyof typeof standards.standards];
  const item = (standard.items as Record<string, { pdfPage?: number }>)[ref.item];
  const name = ref.standard === 'bp344_2024' ? m.needs_bp() : standard.name;
  return item?.pdfPage ? m.needs_page({ source: name, page: item.pdfPage }) : name;
}

/** What the profile in use asks of a street, one plain line each; the standard behind each number is one tap away. */
function Limits({ profile }: { profile: Profile }) {
  const { stairsAllowed, maxInclinePermille, minWidthCm, maxKerbMm, speedMps } = profile.limits;
  const none = m.atlas_needs_unlimited();
  const rows = [
    ['steps', m.atlas_needs_stairs(), stairsAllowed.value ? m.atlas_needs_allowed() : m.atlas_needs_avoid(), stairsAllowed],
    ['ramp', m.atlas_needs_slope(), maxInclinePermille.value === null ? none : m.atlas_needs_rise({ rise: maxInclinePermille.value / 10 }), maxInclinePermille],
    ['lanes', m.atlas_needs_width(), minWidthCm.value === null ? none : m.atlas_needs_cm({ length: minWidthCm.value }), minWidthCm],
    ['curb-high', m.atlas_needs_curb(), maxKerbMm.value === null ? none : m.atlas_needs_cm({ length: maxKerbMm.value / 10 }), maxKerbMm],
    ['profile-standard', m.atlas_needs_speed(), m.atlas_needs_pace({ speed: speedMps.value }), speedMps],
  ] as const;
  return (
    <>
      <Rows rows={rows.map(([icon, title, value]) => ({ key: icon, icon, title, sub: value }))} />
      <p className="r2-sub">{profile.missingData === 'cautious' ? m.needs_cautious() : m.atlas_needs_unknown()}</p>
      <details className="needs-facts" data-disclosure="more">
        <summary>{m.walk_needs_why()}</summary>
        <dl>
          {rows.map(([icon, title, , limit]) => (
            <div key={icon}>
              <dt>{title}</dt>
              <dd>{source(limit.source)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}

function Editor({
  profile,
  entry,
  entries,
  apply,
  cancel,
  remove,
}: {
  profile: Profile;
  entry?: Saved;
  entries: Saved[];
  apply: (id: string, entries: Saved[]) => void;
  cancel: () => void;
  remove: () => void;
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
  return (
    <form
      className="r2-card r2-card-pad needs-editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirm) return;
        const data = new FormData(event.currentTarget);
        const name = String(data.get('name')).trim();
        if (
          entries.some((p) => p.id !== entry?.id && p.name.toLowerCase() === name.toLowerCase()) ||
          options.some(([, label]) => label().toLowerCase() === name.toLowerCase())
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
      <p className="r2-sub">{m.needs_based({ profile: nameOf(profile.base) })}</p>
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
          <p>{m.needs_default()}</p>
          <button className="r2-btn r2-btn-secondary" type="button" onClick={remove}>
            {m.needs_delete()}
          </button>
          <button className="r2-link" type="button" onClick={() => setConfirm(false)}>
            {m.needs_keep()}
          </button>
        </div>
      ) : (
        <div className="r2-actions">
          <button className="r2-btn r2-btn-primary" type="submit">
            {m.needs_save()}
          </button>
          <button className="r2-btn r2-btn-secondary" type="button" onClick={cancel}>
            {m.needs_cancel()}
          </button>
          {entry && (
            <button className="r2-link" type="button" onClick={() => setConfirm(true)}>
              {m.needs_delete()}
            </button>
          )}
        </div>
      )}
    </form>
  );
}
