import { localVoice } from '../guidance/alerts';
import { useEffect, useRef, useState } from 'react';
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
  const [feedback, setFeedback] = useState('');
  const cleanup = useRef<() => void>(() => {});
  useEffect(() => () => cleanup.current(), []);
  function preview() {
    cleanup.current();
    const notes: string[] = [];
    if (display.haptics && !navigator.vibrate?.(180)) notes.push(m.settings_no_buzz());
    const synth = window.speechSynthesis;
    let sample: SpeechSynthesisUtterance | undefined;
    let timer: number | undefined;
    const cancel = () => {
      clearTimeout(timer);
      if (sample) {
        sample.onerror = sample.onstart = sample.onend = null;
        sample = undefined;
        synth.cancel();
      }
    };
    const failed = () => {
      cancel();
      setFeedback([...notes, m.settings_no_voice()].join(' '));
    };
    function speak() {
      const voice = localVoice();
      if (!voice || !window.SpeechSynthesisUtterance) {
        failed();
        return;
      }
      synth.removeEventListener?.('voiceschanged', speak);
      try {
        sample = new SpeechSynthesisUtterance(m.settings_sample());
        sample.lang = voice.lang;
        sample.voice = voice;
        sample.onerror = failed;
        sample.onstart = () => clearTimeout(timer);
        sample.onend = () => {
          clearTimeout(timer);
          sample = undefined;
        };
        timer = window.setTimeout(failed, 2500);
        setFeedback(notes.join(' '));
        synth.speak(sample);
      } catch {
        failed();
      }
    }
    cleanup.current = () => {
      synth?.removeEventListener?.('voiceschanged', speak);
      cancel();
      if (display.haptics) navigator.vibrate?.(0);
    };
    if (display.voice) {
      synth?.addEventListener?.('voiceschanged', speak);
      speak();
    } else setFeedback(notes.join(' '));
  }
  const size = display.doubleText ? 'double' : display.largerText ? 'large' : 'regular';
  const sizes = [
    ['regular', m.settings_regular()],
    ['large', m.settings_text_label()],
    ['double', m.settings_extra()],
  ] as const;
  const alerts = [
    ['voice', m.settings_voice(), m.settings_voice_hint()],
    ['haptics', m.settings_haptic(), m.settings_haptic_hint()],
  ] as const;
  const switches = [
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
        <fieldset>
          <legend>{m.settings_size()}</legend>
          <div className="theme-options">
            {sizes.map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="size"
                  checked={size === value}
                  onChange={() => setDisplay({ largerText: value === 'large', doubleText: value === 'double' })}
                />
                {label}
              </label>
            ))}
          </div>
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
        <fieldset>
          <legend>{m.settings_guidance()}</legend>
          <p>{m.guide_hint()}</p>
          {alerts.map(([key, label, hint]) => (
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
                checked={!!display[key]}
                onChange={(event) => {
                  cleanup.current();
                  setFeedback('');
                  setDisplay({ [key]: event.target.checked });
                }}
              />
            </label>
          ))}
          <button className="btn btn-secondary" disabled={!display.voice && !display.haptics} onClick={preview}>
            {m.settings_preview()}
          </button>
          <p role="status">{feedback}</p>
        </fieldset>
        <div className="settings-links">
          <Link className="btn btn-secondary" to="/profiles">
            {m.atlas_needs_title()}
          </Link>
          <Link className="btn btn-secondary" to="/account">
            {m.settings_account_title()}
          </Link>
        </div>
      </section>
      <aside className="folio-note folio-tip">
        <Turtle state={display.movingPictures === false ? 'sleeping' : 'idle'} size={140} />
        <p>{m.settings_display_hint()}</p>
      </aside>
    </div>
  );
}
