import { Link } from 'react-router';
import { setDisplay, useDisplay } from '../app/display';
import { m } from '../i18n/paraglide/messages.js';
import { Turtle } from '../ui/Turtle';

export function Component() {
  const display = useDisplay();
  const themes = [
    ['auto', m.settings_theme_auto()],
    ['light', m.settings_theme_light()],
    ['dark', m.settings_theme_dark()],
    ['night', m.settings_theme_night()],
  ] as const;
  const switches = [
    ['largerText', m.settings_text_label(), m.settings_text_hint()],
    ['highContrast', m.settings_contrast_label(), m.settings_contrast_hint()],
    ['movingPictures', m.settings_motion_label(), m.settings_motion_hint()],
  ] as const;

  return (
    <div className="folio">
      <header className="folio-heading">
        <h1>{m.route_settings()}</h1>
      </header>
      <section className="folio-body display-settings" aria-labelledby="display-title">
        <h2 id="display-title" className="t-title">
          {m.settings_display_title()}
        </h2>
        <fieldset aria-describedby="theme-note">
          <legend>{m.settings_theme_label()}</legend>
          <div className="theme-options">
            {themes.map(([theme, label]) => (
              <label key={theme}>
                <input
                  type="radio"
                  name="theme"
                  value={theme}
                  checked={display.theme === theme}
                  onChange={() => setDisplay({ theme })}
                />
                {label}
              </label>
            ))}
          </div>
          <p id="theme-note">{m.settings_theme_hint()}</p>
        </fieldset>
        {switches.map(([key, label, hint]) => (
          <label className="display-option" key={key}>
            <span>
              {label}
              <small id={key}>{hint}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label={label}
              aria-describedby={key}
              checked={display[key] ?? true}
              onChange={(event) => setDisplay({ [key]: event.target.checked })}
            />
          </label>
        ))}
        <Link className="btn btn-secondary" to="/account">
          {m.settings_account_title()}
        </Link>
      </section>
      <aside className="folio-note folio-tip">
        <Turtle state={display.movingPictures === false ? 'sleeping' : 'idle'} size={140} />
        <p>{m.settings_display_hint()}</p>
      </aside>
    </div>
  );
}
