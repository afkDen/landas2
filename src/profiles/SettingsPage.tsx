import { localVoice } from '../guidance/alerts';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  clearDeviceData,
  inspectLocalData,
  listenDeviceClear,
  type LocalDataSummary,
} from '../app/clear-device';
import { setDisplay, useDisplay } from '../app/display';
import { m, setAppLocale, useLocale, type AppLocale } from '../i18n';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import './needs.css';

export function Component() {
  const locale = useLocale();
  const display = useDisplay();
  const languages: ReadonlyArray<readonly [AppLocale, string]> = [
    ['en', m.settings_language_en()],
    ['fil', m.settings_language_fil()],
  ];
  const themes = [
    ['auto', m.settings_theme_auto()],
    ['light', m.settings_theme_light()],
    ['dark', m.settings_theme_dark()],
    ['night', m.settings_theme_night()],
  ] as const;
  const [feedback, setFeedback] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [inspect, setInspect] = useState<LocalDataSummary | null>(null);
  const [clearStatus, setClearStatus] = useState('');
  const [clearAlert, setClearAlert] = useState('');
  const cleanup = useRef<() => void>(() => {});
  const clearTriggerRef = useRef<HTMLButtonElement>(null);
  const keepButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const navigatingRef = useRef(false);
  useEffect(() => () => cleanup.current(), []);
  useEffect(
    () =>
      listenDeviceClear(() => {
        cleanup.current();
        setFeedback('');
        setClearAlert('');
        setClearStatus(m.settings_clear_done());
      }),
    [],
  );

  async function openClearDialog() {
    if (inspecting || clearing) return;
    navigatingRef.current = false;
    setInspecting(true);
    try {
      const summary = await inspectLocalData();
      setInspect(summary);
      dialogRef.current?.showModal();
      keepButtonRef.current?.focus();
    } finally {
      setInspecting(false);
    }
  }

  async function confirmClear() {
    if (clearing) return;
    setClearing(true);
    setClearStatus('');
    setClearAlert('');
    cleanup.current();
    setFeedback('');
    try {
      const result = await clearDeviceData();
      if (result.ok) {
        setClearStatus(m.settings_clear_done());
      } else if (result.blocked) {
        setClearAlert(m.settings_clear_blocked());
      } else {
        setClearAlert(m.settings_clear_partial());
      }
    } catch {
      setClearAlert(m.settings_clear_partial());
    } finally {
      setClearing(false);
      dialogRef.current?.close();
    }
  }

  function handleDialogClose() {
    if (!navigatingRef.current) {
      clearTriggerRef.current?.focus();
    }
  }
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

  const hasClearWarning = Boolean(inspect?.unreadable || (inspect && inspect.unsentReports > 0));

  return (
    <div className="folio">
      <header className="folio-heading">
        <h1>{m.route_settings()}</h1>
      </header>
      <div className="folio-body">
        <section className="display-settings" aria-labelledby="display-title">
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
          <fieldset aria-describedby="language-note">
            <legend>{m.settings_language_label()}</legend>
            <div className="theme-options">
              {languages.map(([value, label]) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="language"
                    value={value}
                    checked={locale === value}
                    onChange={() => {
                      cleanup.current();
                      setFeedback('');
                      setAppLocale(value);
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
            <p id="language-note">{m.settings_language_hint()}</p>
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
            <Link className="btn btn-secondary" to="/account/backup">
              {m.settings_backup_label()}
            </Link>
          </div>
        </section>
        <section className="device-settings" aria-labelledby="device-title">
          <h2 id="device-title" className="t-title">
            {m.settings_device_title()}
          </h2>
          <p className="device-body">{m.settings_device_body()}</p>
          {clearAlert ? (
            <p className="clear-alert" role="alert">
              <Icon name="state-problem" size={20} />
              <span>{clearAlert}</span>
            </p>
          ) : null}
          <div className="clear-live" role="status" aria-live="polite">
            {clearStatus ? <p className="clear-status">{clearStatus}</p> : null}
          </div>
          <button
            ref={clearTriggerRef}
            type="button"
            className="btn btn-secondary clear-trigger"
            disabled={inspecting}
            onClick={() => void openClearDialog()}
          >
            {m.settings_clear_button()}
          </button>
        </section>
      </div>
      <aside className="folio-note folio-tip">
        <Turtle state={display.movingPictures === false ? 'sleeping' : 'idle'} size={140} />
        <p>{m.settings_display_hint()}</p>
      </aside>
      <dialog
        ref={dialogRef}
        className="clear-dialog"
        aria-labelledby="clear-dialog-title"
        aria-describedby={hasClearWarning ? 'clear-dialog-body clear-dialog-warning' : 'clear-dialog-body'}
        onCancel={(event) => {
          if (clearing) event.preventDefault();
        }}
        onClose={handleDialogClose}
      >
        <h2 id="clear-dialog-title" className="t-title">
          {m.settings_clear_title()}
        </h2>
        <p id="clear-dialog-body" className="clear-dialog-body">
          {m.settings_clear_body()}
        </p>
        {inspect?.unreadable ? (
          <p id="clear-dialog-warning" className="clear-warning">
            <Icon name="info" size={20} />
            <span>{m.settings_clear_unreadable()}</span>
          </p>
        ) : inspect && inspect.unsentReports > 0 ? (
          <div id="clear-dialog-warning" className="clear-warning">
            <Icon name="state-problem" size={20} />
            <div>
              <p>{m.settings_clear_unsent({ count: inspect.unsentReports })}</p>
              <Link
                className="clear-warning-link"
                to="/me/reports"
                onClick={() => {
                  navigatingRef.current = true;
                  dialogRef.current?.close();
                }}
              >
                {m.settings_clear_reports_link()}
              </Link>
            </div>
          </div>
        ) : null}
        <p className="clear-working" role="status">
          {clearing ? m.settings_clear_working() : ''}
        </p>
        <div className="clear-dialog-actions">
          <button
            ref={keepButtonRef}
            type="button"
            className="btn btn-primary"
            disabled={clearing}
            onClick={() => dialogRef.current?.close()}
          >
            {m.settings_clear_keep_button()}
          </button>
          <button
            type="button"
            className="btn btn-quiet clear-confirm"
            disabled={clearing}
            onClick={() => void confirmClear()}
          >
            {m.settings_clear_button()}
          </button>
        </div>
      </dialog>
    </div>
  );
}
