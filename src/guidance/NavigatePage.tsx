import { useEffect, useEffectEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import { getDisplay } from '../app/display';
import { m, useLocale } from '../i18n';
import { isNativeAndroid, onStopPressed } from '../platform';
import { spokenFor } from '../profiles/spoken';
import { trip } from '../routing/trip';
import { Turtle } from '../ui/Turtle';
import { Live } from './Live';
import { dropAlerts, takeAlerts } from './ready';
import type { Walk } from './session';
import { AndroidNotice } from './WalkOptions';
import '../places/places.css';
import '../routing/walk.css';
import './guide.css';

export function Component() {
  const profile = useActiveProfile();
  const [walk] = useState(trip.walk);
  // A change of needs ends the walk it was planned for.
  if (walk && walk.profile === profile) return <Guided walk={walk} />;
  return (
    <section className="r2-focus">
      <div className="r2-focus-card r2-empty-hero">
        <Turtle size={140} state="idle" />
        <h1>{m.walk_none_yet()}</h1>
        <p>{m.walk_none_yet_body()}</p>
        <Link className="r2-btn r2-btn-primary" to="/?find=1">{m.shell_home_title()}</Link>
        <AndroidNotice />
      </div>
    </section>
  );
}

function Guided({ walk }: { walk: Walk }) {
  const navigate = useNavigate();
  const locale = useLocale();
  // The web speaks through recorded clips in English and has none in Filipino, until the walker tests a voice.
  const [feedback, say] = useState(() =>
    !spokenFor(getDisplay(), walk.profile.base).voice || isNativeAndroid() ? '' : locale === 'fil' ? m.guide_fil_no_voice() : m.guide_clips());
  const [alerts] = useState(() => takeAlerts(say));
  useEffect(() => {
    alerts.listen();
    alerts.unlock();
    return () => dropAlerts(alerts);
  }, [alerts]);
  useEffect(() => {
    // Android speaks with the phone's voice, and says so when the Filipino voice is missing (alerts.ts).
    if (alerts.enabled) void alerts.probeVoice();
  }, [alerts, locale]);
  const end = () => {
    alerts.close();
    delete trip.walk;
    void navigate('/plan');
  };
  // Stop in the Android notification ends the walk on the screen too.
  const stopPressed = useEffectEvent(end);
  useEffect(() => onStopPressed(() => stopPressed()), []);
  const finish = (home: boolean) => {
    alerts.close();
    delete trip.walk;
    trip.places = {};
    if (home) void navigate('/');
  };
  return <Live walk={walk} alerts={alerts} feedback={feedback} say={say} end={end} finish={finish} />;
}
