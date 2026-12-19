import { useDisplay } from '../app/display';
import { Alerts } from './alerts';
import { Live } from './Live';
import './guide.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { savedName, useActiveProfile } from '../app/active-profile';
import { m, useLocale } from '../i18n';
import { formatDistance } from '../i18n/format';
import { isNativeAndroid } from '../platform';
import { Measures, WalkDetail } from '../routing/WalkDetail';
import { message, trip } from '../routing/trip';
import type { Route } from '../routing/types';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';

function AndroidNotice() {
  if (isNativeAndroid()) return null;
  return (
    <div className="card" role="note">
      <p>{m.guide_android_note()}</p>
      <a
        className="btn btn-quiet"
        href="https://github.com/afkDen/landas2/releases"
        target="_blank"
        rel="noopener noreferrer"
      >
        {m.guide_android_link()}
      </a>
    </div>
  );
}

function Streets({ route }: { route: Route }) {
  const streets: { name: string; meters: number }[] = [];
  for (const step of route.steps) {
    const name =
      step.kind === 'crossing'
        ? m.atlas_trip_crossing()
        : step.kind === 'steps'
          ? m.atlas_trip_stairs()
          : step.name || m.atlas_trip_path();
    const last = streets.at(-1);
    if (last?.name === name) last.meters += step.lengthM;
    else streets.push({ name, meters: step.lengthM });
  }
  return (
    <section>
      <h2 className="t-title">{m.atlas_trip_streets()}</h2>
      <ol className="trip-streets">
        {streets.map(({ name, meters }, i) => (
          <li key={i}>
            <span>{name}</span>
            <strong>{formatDistance(meters)}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Component() {
  const locale = useLocale();
  const profile = useActiveProfile();
  const [done, setDone] = useState(false);
  const walk = trip.walk;
  const display = useDisplay();
  const [feedback, feedbackTo] = useState('');
  const [audio, setAudio] = useState(!!display.voice);
  const [buzz, setBuzz] = useState(!!display.haptics);
  const [alerts] = useState(() => new Alerts(audio, buzz, feedbackTo));
  const [started, start] = useState(false);
  useEffect(() => {
    alerts.listen();
    return () => alerts.close();
  }, [alerts]);
  useEffect(() => {
    // Ask again when the language changes, so the Filipino notice shows before directions start.
    if (audio) void alerts.probeVoice();
  }, [alerts, audio, locale]);
  function finish() {
    alerts.close();
    delete trip.walk;
    trip.places = {};
    setDone(true);
    window.scrollTo(0, 0);
  }
  if (done || !walk || walk.profile !== profile)
    return (
      <section className="folio">
        <header className="folio-heading">
          <h1>{done ? m.atlas_trip_finish() : m.atlas_trip_walk()}</h1>
        </header>
        <div className="folio-body trip-stack">
          <Turtle size={144} state={done ? 'success' : 'idle'} />
          {!done && <p>{m.atlas_trip_empty()}</p>}
          <Link className="btn btn-primary" to="/plan">
            {m.atlas_trip_title()}
          </Link>
          {!done && <AndroidNotice />}
        </div>
      </section>
    );
  if (started) return <Live walk={walk} alerts={alerts} feedback={feedback} finish={finish} />;
  const { from, to, route } = walk;
  return (
    <section className="folio">
      <header className="folio-heading">
        <h1>{m.atlas_trip_walk()}</h1>
        <p>{m.guide_intro()}</p>
      </header>
      <div className="folio-body trip-stack">
        <div className="trip-stops">
          <p className="trip-stop">
            {m.atlas_trip_from()} <strong>{from.name}</strong>
          </p>
          <p className="trip-stop">
            {m.atlas_trip_to()} <strong>{to.name}</strong>
          </p>
        </div>
        <div className="guide-setup">
          <label>
            <input
              type="checkbox"
              checked={audio}
              onChange={(e) => {
                alerts.cancel();
                alerts.configure({ enabled: e.target.checked });
                setAudio(e.target.checked);
                feedbackTo('');
              }}
            />
            {m.guide_audio()}
          </label>
          <label>
            <input
              type="checkbox"
              checked={buzz}
              onChange={(e) => {
                alerts.configure({ buzz: e.target.checked });
                setBuzz(e.target.checked);
                if (e.target.checked && !navigator.vibrate?.(60)) feedbackTo(m.settings_no_buzz());
              }}
            />
            {m.settings_haptic()}
          </label>
        </div>
        <button
          className="btn btn-secondary"
          onClick={() => {
            setAudio(true);
            alerts.test();
          }}
        >
          {m.guide_test()}
        </button>
        <p role="status">{feedback}</p>
        {feedback === m.guide_question() && (
          <div className="guide-actions">
            <button className="btn btn-secondary" onClick={() => alerts.confirm()}>
              {m.guide_heard()}
            </button>
            <button className="btn btn-secondary" onClick={() => alerts.test(true)}>
              {m.guide_silent()}
            </button>
          </div>
        )}
        <button
          className="btn btn-primary"
          onClick={() => {
            alerts.cancel();
            alerts.unlock();
            if (audio && feedback !== m.guide_confirmed()) {
              // Android speaks with the phone's voice and says so only when the Filipino voice is missing.
              // The web has recorded clips in English and none in Filipino.
              if (isNativeAndroid()) {
                if (locale === 'fil' && alerts.filipinoVoice === false) feedbackTo(m.guide_fil_no_voice());
              } else {
                feedbackTo(locale === 'fil' ? m.guide_fil_no_voice() : m.guide_clips());
              }
            }
            start(true);
            window.scrollTo(0, 0);
          }}
        >
          {m.guide_start()}
        </button>
        <Link className="btn btn-secondary" to="/hatid/new">
          <Icon name="share" />
          {m.guide_hatid_button()}
        </Link>
        <AndroidNotice />
        {audio && (
          <details>
            <summary>{m.guide_options()}</summary>
            <label className="guide-slider">
              {m.guide_volume()}
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                defaultValue="1"
                onChange={(e) => {
                  alerts.configure({ volume: Number(e.target.value) });
                }}
              />
            </label>
            <label className="guide-slider">
              {m.guide_rate()}
              <input
                type="range"
                min="0.6"
                max="1.6"
                step="0.1"
                defaultValue="1"
                onChange={(e) => {
                  alerts.configure({ rate: Number(e.target.value) });
                }}
              />
            </label>
          </details>
        )}
        <Measures route={route} />
        <WalkDetail {...walk} />
        <Link className="btn btn-secondary" to="/plan">
          {m.atlas_trip_back()}
        </Link>
        <Streets route={route} />
        <button className="btn btn-secondary" onClick={finish}>
          {m.atlas_trip_done()}
        </button>
      </div>
      <aside className="folio-note folio-tip">
        <Turtle state="explaining" />
        <div>
          <h2>{savedName(profile) ?? message(profile.nameKey)}</h2>
          <p>{message(route.headline.key, route.headline.params)}</p>
        </div>
      </aside>
    </section>
  );
}
