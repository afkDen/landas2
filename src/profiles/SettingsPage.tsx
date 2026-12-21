import { localVoice } from '../guidance/alerts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import {
  clearDeviceData,
  inspectLocalData,
  listenDeviceClear,
  type LocalDataSummary,
} from '../app/clear-device';
import { setDisplay, useDisplay, type ResolvedTheme } from '../app/display';
import { m, prepareLocales, setAppLocale, useLocale, type AppLocale } from '../i18n';
import { useLowData } from '../offline/low-data';
import { LowDataSwitch } from '../offline/LowDataSwitch';
import { TaskMap } from '../reports/MapTask';
import { Icon } from '../ui/Icon';
import { Card, Col, Page, PageGrid, Section } from '../ui/Page';
import { Turtle } from '../ui/Turtle';
import { spokenFor } from './spoken';
import './settings.css';

/** Taft Avenue at United Nations Avenue: crossings, sidewalks and a station in one picture. */
const CORNER = { lon: 120.9848, lat: 14.5826, zoom: 17 };

export function Component() {
  const locale = useLocale();
  const display = useDisplay();
  const spoken = spokenFor(display, useActiveProfile().base);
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
  const lowData = useLowData();
  const [mapOff, setMapOff] = useState(false);
  const turnMapOff = useCallback(() => setMapOff(true), []);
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
  useEffect(prepareLocales, []);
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
    if (spoken.haptics && !navigator.vibrate?.(180)) notes.push(m.settings_no_buzz());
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
      if (spoken.haptics) navigator.vibrate?.(0);
    };
    if (spoken.voice) {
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

  const hasClearWarning = Boolean(inspect?.unreadable || (inspect && inspect.unsentReports > 0));

  // A row on the You tab opens the group it names.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash.startsWith('#set-')) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);

  // Beside what it shows while the looks are chosen; without a map the alerts and device groups take
  // that place. The low-data switch never moves, so it keeps focus when it is turned on.
  const showMap = !lowData && !mapOff;
  const alertsGroup = (
    <Section title={m.settings_guidance()} id="set-alerts">
      <div className="r2-card set-group">
        <p>{m.guide_hint()}</p>
        {alerts.map(([key, label, hint]) => (
          <Toggle
            key={key}
            id={`set-${key}`}
            label={label}
            hint={hint}
            checked={spoken[key]}
            onChange={(on) => {
              cleanup.current();
              setFeedback('');
              setDisplay({ [key]: on });
            }}
          />
        ))}
        <div>
          <button type="button" className="r2-btn r2-btn-secondary" disabled={!spoken.voice && !spoken.haptics} onClick={preview}>
            {m.settings_preview()}
          </button>
        </div>
        <p role="status">{feedback}</p>
      </div>
    </Section>
  );
  const deviceGroup = (
    <section className="r2-section device-settings" aria-labelledby="set-device">
      <h2 id="set-device" className="r2-section-title">{m.settings_device_title()}</h2>
      <Card pad>
        <p className="r2-sub">{m.settings_device_body()}</p>
        {clearAlert && (
          <p className="set-warning" role="alert">
            <Icon name="state-problem" size={20} />
            <span>{clearAlert}</span>
          </p>
        )}
        <div role="status" aria-live="polite">{clearStatus && <p className="set-done">{clearStatus}</p>}</div>
        <div>
          <button
            ref={clearTriggerRef}
            type="button"
            className="r2-btn r2-btn-secondary"
            disabled={inspecting}
            onClick={() => void openClearDialog()}
          >
            {m.settings_clear_button()}
          </button>
        </div>
      </Card>
    </section>
  );

  return (
    <Page title={m.route_settings()} lead={m.settings_display_hint()} back={{ to: '/you', label: m.shell_you_title() }}>
      <PageGrid>
        <Col>
          <Section title={m.share_set_look()} id="set-look">
            <fieldset className="r2-card set-group" aria-describedby="theme-note">
              <legend>{m.settings_theme_label()}</legend>
              <p id="theme-note">{m.settings_theme_hint()}</p>
              <div className="set-options set-themes">
                {themes.map(([theme, label]) => (
                  <label key={theme}>
                    {theme === 'auto' ? (
                      <span className="set-split"><Mini theme="light" /><Mini theme="dark" /></span>
                    ) : (
                      <Mini theme={theme} />
                    )}
                    <span className="set-name">
                      <input
                        type="radio"
                        name="theme"
                        value={theme}
                        checked={display.theme === theme}
                        onChange={() => setDisplay({ theme })}
                      />
                      {label}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="r2-card set-group" aria-describedby="size-note">
              <legend>{m.settings_size()}</legend>
              <p id="size-note">{m.share_set_size_hint()}</p>
              <div className="set-options">
                {sizes.map(([value, label]) => (
                  <label key={value}>
                    <span className="set-size" data-size={value} aria-hidden="true" />
                    <span className="set-name">
                      <input
                        type="radio"
                        name="size"
                        checked={size === value}
                        onChange={() => setDisplay({ largerText: value === 'large', doubleText: value === 'double' })}
                      />
                      {label}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="r2-card set-group">
              <Toggle
                id="set-contrast"
                label={m.settings_contrast_label()}
                hint={m.settings_contrast_hint()}
                checked={display.highContrast}
                onChange={(highContrast) => setDisplay({ highContrast })}
              />
              <div className="set-compare" aria-hidden="true">
                <span><Mini theme={display.resolved} contrast="normal" />{m.settings_regular()}</span>
                <span><Mini theme={display.resolved} contrast="high" />{m.settings_contrast_label()}</span>
              </div>
            </div>
            <div className="r2-card set-group set-motion">
              <Toggle
                id="set-motion"
                label={m.settings_motion_label()}
                hint={m.share_set_motion_hint()}
                checked={display.movingPictures ?? true}
                onChange={(movingPictures) => setDisplay({ movingPictures })}
              />
              <Turtle state={display.movingPictures === false ? 'sleeping' : 'idle'} size={88} />
            </div>
          </Section>
        </Col>
        {showMap ? (
          <div className="set-side">
            <figure className="r2-card r2-mapcard set-map">
              <div className="r2-mapcard-map">
                <TaskMap center={CORNER} still onOff={turnMapOff} />
              </div>
              <figcaption>
                <b>{m.share_set_preview()}</b>
                <span>{m.share_set_preview_sub()}</span>
              </figcaption>
            </figure>
          </div>
        ) : (
          <Col>
            {alertsGroup}
            {deviceGroup}
          </Col>
        )}
      </PageGrid>
      <PageGrid>
        <Col>
          <Section title={m.settings_language_label()} id="set-language">
            <fieldset className="r2-card set-group" aria-describedby="language-note">
              <legend>{m.share_set_language()}</legend>
              <p id="language-note">{m.settings_language_hint()}</p>
              <div className="set-options">
                {languages.map(([value, label]) => (
                  <label key={value}>
                    <span className="set-name">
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
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </Section>
          {showMap && alertsGroup}
        </Col>
        <Col>
          <Section title={m.share_offline_data()} id="set-data">
            <Card><LowDataSwitch /></Card>
          </Section>
          {showMap && deviceGroup}
        </Col>
      </PageGrid>
      <dialog
        ref={dialogRef}
        className="set-dialog"
        aria-labelledby="clear-dialog-title"
        aria-describedby={hasClearWarning ? 'clear-dialog-body clear-dialog-warning' : 'clear-dialog-body'}
        onCancel={(event) => {
          if (clearing) event.preventDefault();
        }}
        onClose={handleDialogClose}
      >
        <h2 id="clear-dialog-title">
          {m.settings_clear_title()}
        </h2>
        <p id="clear-dialog-body" className="set-dialog-body">
          {m.settings_clear_body()}
        </p>
        {inspect?.unreadable ? (
          <p id="clear-dialog-warning" className="set-warning">
            <Icon name="info" size={20} />
            <span>{m.settings_clear_unreadable()}</span>
          </p>
        ) : inspect && inspect.unsentReports > 0 ? (
          <div id="clear-dialog-warning" className="set-warning">
            <Icon name="state-problem" size={20} />
            <div>
              <p>{m.settings_clear_unsent({ count: inspect.unsentReports })}</p>
              <Link
                className="r2-link"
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
        <p className="set-working" role="status">
          {clearing ? m.settings_clear_working() : ''}
        </p>
        <div className="set-dialog-actions">
          <button
            ref={keepButtonRef}
            type="button"
            className="r2-btn r2-btn-primary"
            disabled={clearing}
            onClick={() => dialogRef.current?.close()}
          >
            {m.settings_clear_keep_button()}
          </button>
          <button
            type="button"
            className="r2-btn r2-btn-tonal set-confirm"
            disabled={clearing}
            onClick={() => void confirmClear()}
          >
            {m.settings_clear_button()}
          </button>
        </div>
      </dialog>
    </Page>
  );
}

function Toggle({ id, label, hint, checked, onChange }: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="low-data set-toggle">
      <div>
        <label htmlFor={id}>{label}</label>
        <p id={`${id}-hint`}>{hint}</p>
      </div>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="r2-toggle"
        aria-describedby={`${id}-hint`}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </div>
  );
}

/** A small picture of the app in one theme: streets, a walk and a card, drawn from that theme's own colours. */
function Mini({ theme, contrast }: { theme: ResolvedTheme; contrast?: 'normal' | 'high' }) {
  return (
    <span className="set-mini" data-theme={theme} data-contrast={contrast} aria-hidden="true">
      <svg viewBox="0 0 120 76" preserveAspectRatio="xMidYMid slice">
        <rect width="120" height="76" className="land" />
        <path d="M0 8h30v18H0zM42 0h34v26H42zM88 0h32v26H88zM0 38h30v14H0zM88 38h32v12H88z" className="bldg" />
        <path d="M-4 32h128M36 -4v84M82 -4v84" className="edge" />
        <path d="M-4 32h128M36 -4v84M82 -4v84" className="road" />
        <path d="M36 56V32h46V8" className="way" />
        <circle cx="82" cy="10" r="5" className="goal" />
        <rect x="6" y="52" width="108" height="30" rx="7" className="card" />
        <path d="M14 61h38M14 68h24" className="text" />
        <rect x="80" y="58" width="28" height="12" rx="6" className="button" />
      </svg>
    </span>
  );
}
