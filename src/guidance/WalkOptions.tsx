import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { setDisplay } from '../app/display';
import { m } from '../i18n';
import { isNativeAndroid } from '../platform';
import { Icon } from '../ui/Icon';
import { Rows } from '../ui/Page';
import type { Alerts } from './alerts';

export function AndroidNotice() {
  if (isNativeAndroid()) return null;
  return (
    <p className="r2-sub" role="note">
      {m.guide_android_note()}{' '}
      <a href="https://github.com/afkDen/landas2/releases" target="_blank" rel="noopener noreferrer">
        {m.guide_android_link()}
      </a>
    </p>
  );
}

/** Behind More: voice and vibration, pocket view, live sharing. Directions keep going underneath. */
export function WalkOptions({ alerts, feedback, say, sharing, pocket, close, changed }: {
  alerts: Alerts;
  feedback: string;
  say: (message: string) => void;
  sharing: boolean;
  pocket: () => void;
  close: () => void;
  /** Voice was turned on or off. */
  changed: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [voice, setVoice] = useState(alerts.enabled);
  const [buzz, setBuzz] = useState(alerts.buzz);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const toggleVoice = (on: boolean) => {
    alerts.cancel();
    alerts.configure({ enabled: on });
    if (on) alerts.unlock();
    setVoice(on);
    setDisplay({ voice: on });
    say('');
    changed();
  };
  return (
    <dialog
      ref={dialog}
      className="guide-more"
      aria-labelledby="guide-more-title"
      onCancel={close}
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
    >
      <div className="guide-more-body">
        <header>
          <h2 className="r2-section-title" id="guide-more-title">{m.walk_more_title()}</h2>
          <button type="button" className="btn-icon-quiet" aria-label={m.app_icon_close_aria()} onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        <label className="display-option">
          {m.guide_audio()}
          <input type="checkbox" checked={voice} onChange={(e) => toggleVoice(e.target.checked)} />
        </label>
        <label className="display-option">
          {m.settings_haptic()}
          <input
            type="checkbox"
            checked={buzz}
            onChange={({ target }) => {
              alerts.configure({ buzz: target.checked });
              setBuzz(target.checked);
              setDisplay({ haptics: target.checked });
              if (target.checked && !navigator.vibrate?.(60)) say(m.settings_no_buzz());
            }}
          />
        </label>
        {voice && (
          <div className="r2-card r2-card-pad">
            <label className="guide-slider">
              {m.guide_volume()}
              <input
                type="range" min="0" max="1" step="0.1" defaultValue={alerts.volume}
                onChange={(e) => alerts.configure({ volume: Number(e.target.value) })}
              />
            </label>
            <label className="guide-slider">
              {m.guide_rate()}
              <input
                type="range" min="0.6" max="1.6" step="0.1" defaultValue={alerts.rate}
                onChange={(e) => alerts.configure({ rate: Number(e.target.value) })}
              />
            </label>
            <button type="button" className="r2-btn r2-btn-secondary" onClick={() => alerts.test()}>
              <Icon name="voice" />
              {m.guide_test()}
            </button>
            {feedback === m.guide_question() && (
              <div className="r2-actions">
                <button type="button" className="r2-btn r2-btn-tonal" onClick={() => alerts.confirm()}>{m.guide_heard()}</button>
                <button type="button" className="r2-btn r2-btn-tonal" onClick={() => alerts.test(true)}>{m.guide_silent()}</button>
              </div>
            )}
          </div>
        )}
        <p role="status" className="r2-sub">{feedback}</p>
        <Rows rows={[{ key: 'pocket', icon: 'pocket', title: m.guide_pocket(), sub: m.guide_pocket_how(), onClick: pocket }]} />
        {!sharing && (
          <Link className="r2-btn r2-btn-secondary" to="/hatid/new">
            <Icon name="share" />
            {m.guide_hatid_button()}
          </Link>
        )}
        <AndroidNotice />
      </div>
    </dialog>
  );
}
