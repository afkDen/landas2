/**
 * Gabi components: icons (line icons on a 24 grid, 1.75 stroke, round caps, one filled "station dot" accent where a
 * place or a state is meant), the lockup, the turtle, the status line and the strip diagram.
 */
import type { ReactNode } from 'react';
import { theme } from './map';

const turtleTheme = () => (theme() === 'light' ? 'light' : 'lowglare');
const mascot = (name: string) => new URL(`../../../../src/ui/mascot/${name}`, import.meta.url).href;

type IconName =
  | 'menu' | 'search' | 'wheel' | 'half' | 'moon' | 'rain' | 'locate' | 'layers' | 'home' | 'work' | 'train' | 'bus'
  | 'park' | 'close' | 'chev' | 'chevDown' | 'check' | 'bar' | 'qmark' | 'lamp' | 'phone' | 'key' | 'download'
  | 'out' | 'star' | 'street' | 'shop' | 'museum' | 'back' | 'lines' | 'warn' | 'user' | 'heart' | 'people' | 'shield';

const P: Record<IconName, ReactNode> = {
  menu: <><path d="M4 7h16M4 12h16M4 17h10" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></>,
  wheel: <><circle cx="12" cy="4.5" r="1.6" fill="currentColor" stroke="none" /><path d="M11 8v6h5l2 5" /><path d="M8 11.2A5 5 0 1 0 14.6 18" /></>,
  half: <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" /></>,
  moon: <><path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z" /></>,
  rain: <><path d="M4 11a8 8 0 0 1 16 0Z" /><path d="M12 11v7a2 2 0 0 1-4 0" /></>,
  locate: <><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2" fill="currentColor" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>,
  layers: <><path d="m12 4 9 5-9 5-9-5Z" /><path d="m3 14 9 5 9-5" /></>,
  home: <><path d="M4 11 12 4l8 7" /><path d="M6 10v9h12v-9" /><path d="M10 19v-5h4v5" /></>,
  work: <><rect x="3.5" y="8" width="17" height="11" rx="2.5" /><path d="M9 8V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2" /></>,
  train: <><rect x="6" y="3.5" width="12" height="13" rx="3" /><path d="M6 10.5h12" /><circle cx="9.5" cy="13.5" r="1" fill="currentColor" /><circle cx="14.5" cy="13.5" r="1" fill="currentColor" /><path d="m8.5 16.5-2 4M15.5 16.5l2 4" /></>,
  bus: <><rect x="5" y="3.5" width="14" height="14" rx="2.5" /><path d="M5 11h14" /><circle cx="8.5" cy="14.3" r="1" fill="currentColor" /><circle cx="15.5" cy="14.3" r="1" fill="currentColor" /><path d="M7.5 17.5v2.5M16.5 17.5v2.5" /></>,
  park: <><path d="M12 3c3.5 2.5 5 5 5 7.5a5 5 0 0 1-10 0C7 8 8.5 5.5 12 3Z" /><path d="M12 9v12" /></>,
  close: <><path d="M6 6l12 12M18 6 6 18" /></>,
  chev: <><path d="m9 5 7 7-7 7" /></>,
  chevDown: <><path d="m5 9 7 7 7-7" /></>,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8 12.3 2.7 2.7L16.2 9.5" /></>,
  bar: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 12h8" /></>,
  qmark: <><circle cx="12" cy="12" r="8.5" strokeDasharray="3 2.4" /><path d="M9.8 9.6a2.3 2.3 0 1 1 3.2 2.1c-.6.3-1 .8-1 1.5v.4" /><circle cx="12" cy="16.6" r="1" fill="currentColor" stroke="none" /></>,
  lamp: <><path d="M12 21V9" /><path d="M12 9c0-3 2-5 5-5" /><path d="M14.5 4h5l-1 2.5h-3Z" fill="currentColor" /><path d="M9 21h6" /></>,
  phone: <><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></>,
  key: <><circle cx="8" cy="14" r="4" /><path d="m11 11 8-8M16 6l2.5 2.5M14 8l2 2" /></>,
  download: <><path d="M12 4v11M7 10.5l5 5 5-5" /><path d="M5 20h14" /></>,
  out: <><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="M10 8l-4 4 4 4M6 12h10" /></>,
  star: <><path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.3-4.8-2.5-4.8 2.5.9-5.3-3.9-3.8 5.4-.8Z" /></>,
  street: <><path d="M8 3 5 21M16 3l3 18M12 4v3M12 10.5v3M12 17v3" /></>,
  shop: <><path d="M4.5 9 6 4h12l1.5 5" /><path d="M4.5 9a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0" /><path d="M6 11.5V20h12v-8.5" /></>,
  museum: <><path d="M3.5 9 12 4l8.5 5Z" /><path d="M6 11v6M10 11v6M14 11v6M18 11v6M4 20h16" /></>,
  back: <><path d="M15 5 8 12l7 7" /></>,
  lines: <><path d="M3.5 7h10" /><circle cx="17" cy="7" r="2.2" fill="currentColor" /><path d="M3.5 12h3M9.5 12h3M15.5 12h3" /><path d="M3.5 17h17" strokeWidth="3" strokeOpacity=".45" /></>,
  warn: <><path d="M12 4 21 19H3Z" /><path d="M12 10v4" /><circle cx="12" cy="16.6" r="1" fill="currentColor" stroke="none" /></>,
  user: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
  heart: <><path d="M12 19s-7-4.4-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 2.5C19 14.6 12 19 12 19Z" /></>,
  people: <><circle cx="9" cy="9" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><circle cx="17" cy="10" r="2.3" /><path d="M16 14.6a4.5 4.5 0 0 1 5 4.4" /></>,
  shield: <><path d="M12 3 5 6v5.5c0 4.3 3 7.6 7 9.5 4-1.9 7-5.2 7-9.5V6Z" /><path d="m9 12 2.2 2.2L15 10.4" /></>,
};

export function I({ n, size, label }: { n: IconName; size?: 'sm'; label?: string }) {
  return (
    <svg className={`g-i${size ? ` ${size}` : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label}>
      {P[n]}
    </svg>
  );
}

export function Lockup({ big }: { big?: boolean }) {
  return (
    <span className={`g-lockup${big ? ' big' : ''}`}>
      <img src={mascot(`pawikan-heading-${turtleTheme()}-128.webp`)} alt="" />
      <span className="g-word">landas</span>
    </span>
  );
}

export function Turtle({ size = 120, still, small }: { size?: number; still?: 'rest' | 'heading'; small?: boolean }) {
  if (still) return <img src={mascot(`pawikan-${still}-${turtleTheme()}-256.webp`)} width={size} height={size} alt="" />;
  return (
    <span className={`g-turtle breathe${small ? ' sm' : ''}`} role="img" aria-label="The LANDAS turtle, resting"
      style={{ backgroundImage: `url(${mascot(`pawikan-breathe-${turtleTheme()}-sprite.webp`)})` }} />
  );
}

/** One status line: the profile first, then the area, then night. Each a button that explains itself. */
export function StatusLine({ night, compact }: { night: boolean; compact?: boolean }) {
  return (
    <div className="g-status" role="group" aria-label="What the map is set to">
      <button className="g-st is-profile" type="button"><I n="wheel" />Wheelchair{!compact && <span className="g-st-sub">no steps, gentle slopes</span>}<I n="chevDown" size="sm" /></button>
      <button className="g-st" type="button"><I n="half" />Makati<span className="g-st-sub">Partly checked</span></button>
      {night && <button className="g-st is-night" type="button"><I n="lamp" />Ligtas on</button>}
    </div>
  );
}

export function Strip({ runs, to, label }: { runs: Array<{ share: number; state: string; mark: boolean }>; to: string; label: string }) {
  return (
    <span className="g-strip" role="img" aria-label={label}>
      <span className="end" />
      {runs.map((r, i) => (
        <span key={i} className={`run ${r.state}${r.mark ? ' mark' : ''}`} style={{ width: `calc((100% - 28px) * ${r.share})` }} />
      ))}
      <span className="end to" title={to} />
    </span>
  );
}

/** Legend samples drawn the way the map draws them. */
export function LegendSample({ kind }: { kind: 'fits' | 'blocked' | 'unknown' | 'lit' | 'route' }) {
  const dark = theme() === 'dark';
  return (
    <svg viewBox="0 0 76 28" aria-hidden="true">
      <rect width="76" height="28" rx="8" fill="var(--map-land)" />
      {kind === 'fits' && <>{dark && <path d="M8 14h60" stroke="var(--fits)" strokeWidth="12" strokeLinecap="round" opacity=".3" style={{ filter: 'blur(3px)' }} />}<path d="M8 14h60" stroke="var(--fits)" strokeWidth="4.5" strokeLinecap="round" /></>}
      {kind === 'blocked' && <><path d="M8 14h60" stroke="var(--blocked)" strokeWidth="2" /><path d="M8 14h60" stroke="var(--blocked)" strokeWidth="11" strokeDasharray="2.5 5" /></>}
      {kind === 'unknown' && <path d="M8 14h60" stroke="var(--unknown)" strokeWidth="3" strokeDasharray="7 5.5" />}
      {kind === 'lit' && <><path d="M10 14h56" stroke="var(--lamp)" strokeWidth="12" strokeLinecap="round" opacity={dark ? 0.25 : 0.2} style={{ filter: 'blur(3px)' }} /><path d="M11 14h56" stroke="var(--lamp)" strokeWidth="6.5" strokeLinecap="round" strokeDasharray="0 9" /><path d="M8 14h60" stroke="var(--unknown)" strokeWidth="3" strokeDasharray="7 5.5" /></>}
      {kind === 'route' && <><path d="M8 14h60" stroke="var(--route-casing)" strokeWidth="9" strokeLinecap="round" /><path d="M8 14h60" stroke="var(--route)" strokeWidth="5" strokeLinecap="round" /></>}
    </svg>
  );
}
