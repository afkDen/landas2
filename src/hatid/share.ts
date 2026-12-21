import { ApiError } from '../account/api';
import { confirmItsYou } from '../account/passkey';
import { m } from '../i18n';
import { getShare, resetStatus, setShare, setStatus, type ActiveShare } from './active';
import { call, subscribe, type WalkerView } from './api';
import { importKey, newKeyText, posLabel, randomText, seal, shareLink, thinLine, type Position, type SharedRoute } from './crypto';
import { dropFollow, saveFollow } from './follows';
import { Stillness } from './rules';

/**
 * The walker's side of Hatid: start a share, keep sending small sealed updates, answer check-ins, stop.
 * Loaded only while sharing (see active.ts).
 *
 * Slow data: a sealed position is about 200 bytes and goes out only when the walker moved 15 m or after 30 s on
 * screen, 2 min with the screen off; without a fix the phone sends an 80-byte heartbeat instead. When the network
 * fails, it backs off to at most 2 minutes and says plainly that sharing paused.
 */

const ON_SCREEN_MS = 30_000;
const SCREEN_OFF_MS = 120_000;
const MOVED_M = 15;
const PAUSED_AFTER_MS = 45_000;

type Fix = { lon: number; lat: number; t: number; acc: number };

function metersBetween(a: { lon: number; lat: number }, b: { lon: number; lat: number }) {
  const x = ((b.lon - a.lon) * Math.PI) / 180 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const y = ((b.lat - a.lat) * Math.PI) / 180;
  return Math.hypot(x, y) * 6_371_000;
}

let running: { stop: () => void; tick: () => void } | null = null;

function applyView(v: WalkerView) {
  const share = getShare();
  if (!share) return;
  if (share.deadlineAt !== v.deadline_at || share.expiresAt !== v.expires_at) {
    setShare({ ...share, deadlineAt: v.deadline_at, expiresAt: v.expires_at });
  }
  const was = asked;
  asked = v.ask !== null;
  setStatus({ ask: v.ask, tellAt: v.tell_at, told: v.told, viewers: v.viewers, paused: false });
  if (asked && !was) void remind();
}

let asked = false;

/** A check-in just started: buzz, say it once, and show a message if the screen is off. */
async function remind() {
  navigator.vibrate?.([200, 100, 200]);
  try {
    const say = new SpeechSynthesisUtterance(m.voice_hatid_checkin());
    window.speechSynthesis?.speak(say);
  } catch {
    /* no speech on this phone: the screen and the buzz carry it */
  }
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.showNotification(m.notif_hatid_checkin_title(), { body: m.notif_hatid_checkin_body(), tag: 'hatid-checkin' });
  }
}

function ended(reason: 'arrived' | 'stopped') {
  const share = getShare();
  running?.stop();
  running = null;
  asked = false;
  if (share) void dropFollow(share.id).catch(() => {});
  setShare(null);
  setStatus({ ask: null, tellAt: null, told: false, paused: false, ended: reason });
}

/** Starts sending this phone's position for the active share. Safe to call again. */
export function startPublisher(): void {
  if (running || !getShare()) return;
  const stillness = new Stillness();
  let fix: Fix | null = null;
  let sentAt = 0;
  let sentFix: Fix | null = null;
  let contactAt = Date.now();
  let failures = 0;
  let timer: number | undefined;
  let busy = false;
  let watch: number | undefined;

  const geo = navigator.geolocation;
  try {
    watch = geo?.watchPosition(
      (p) => {
        fix = { lon: p.coords.longitude, lat: p.coords.latitude, t: p.timestamp || Date.now(), acc: Math.round(p.coords.accuracy ?? 0) };
        stillness.fix(fix);
        setStatus({ located: 'ok' });
        // Send at once for the first fix, and when the walker has moved on (at most every 5 s).
        if (!sentFix || (metersBetween(sentFix, fix) >= MOVED_M && Date.now() - sentAt >= 5000)) void tick();
      },
      (err) => {
        if (err.code === 1) setStatus({ located: 'denied' });
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30_000 },
    );
  } catch {
    setStatus({ located: 'denied' });
  }
  if (!geo) setStatus({ located: 'denied' });

  function schedule(ms: number) {
    clearTimeout(timer);
    timer = window.setTimeout(() => void tick(), ms);
  }

  async function tick() {
    const share = getShare();
    if (!share) return stop();
    if (busy) return;
    if (share.expiresAt <= Date.now()) return ended('stopped');
    busy = true;
    const now = Date.now();
    const cadence = document.hidden ? SCREEN_OFF_MS : ON_SCREEN_MS;
    try {
      if (share.arrived) return await stopShare('arrived');
      const freshFix = fix && now - fix.t < 60_000 ? fix : null;
      const stillS = stillness.stillS(now);
      const due = now - Math.max(sentAt, contactAt) >= cadence;
      if (freshFix && (!sentFix || metersBetween(sentFix, freshFix) >= MOVED_M || due)) {
        await sendPosition(share, freshFix, stillS);
        sentFix = freshFix;
        sentAt = contactAt = Date.now();
      } else if (due) {
        applyView(await call<WalkerView>('POST', `/api/hatid/${share.id}/heartbeat`, { token: share.token, still_s: stillS }));
        contactAt = Date.now();
      }
      failures = 0;
      setStatus({ paused: false });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        busy = false;
        // The walker's own stop or arrival got there first: keep the reason it gave.
        if (getShare()?.id !== share.id) return;
        return ended('stopped');
      }
      failures++;
      if (Date.now() - contactAt > PAUSED_AFTER_MS || !navigator.onLine) setStatus({ paused: true });
    } finally {
      busy = false;
    }
    const wait = failures ? Math.min(120_000, 5000 * 2 ** failures) : document.hidden ? 60_000 : 10_000;
    schedule(wait);
  }

  async function sendPosition(share: ActiveShare, at: Fix, stillS: number | null) {
    const key = await importKey(share.key);
    let seq = share.seq + 1;
    for (let attempt = 0; attempt < 2; attempt++) {
      const position: Position = { seq, t: at.t, lon: at.lon, lat: at.lat, acc: at.acc, still: (stillS ?? 0) >= 120 };
      const box = await seal(key, share.id, posLabel(seq), position);
      try {
        const view = await call<WalkerView>('PUT', `/api/hatid/${share.id}/pos`, { token: share.token, seq, ...box, still_s: stillS });
        const current = getShare();
        if (current) setShare({ ...current, seq });
        applyView(view);
        return;
      } catch (err) {
        // The server already has a newer number (another tab, a reload): continue after it.
        const data = (err as { data?: WalkerView }).data;
        if (err instanceof ApiError && err.status === 409 && data) {
          seq = data.seq + 1;
          continue;
        }
        throw err;
      }
    }
  }

  const onVisible = () => void tick();
  const onOnline = () => void tick();
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);

  function stop() {
    clearTimeout(timer);
    if (watch !== undefined) geo?.clearWatch(watch);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
  }
  running = { stop, tick: () => void tick() };
  void tick();
}

export type StartInput = {
  name: string;
  to: string;
  line: ReadonlyArray<readonly [number, number]>;
  arriveBy: number;
  distanceM: number;
};

/** Starts a share: a new key, the route sealed for it, then a fresh screen-lock check on the server's request. */
export async function startShare(input: StartInput): Promise<ActiveShare> {
  const keyText = newKeyText();
  const key = await importKey(keyText);
  const id = randomText(16);
  const route: SharedRoute = {
    name: input.name,
    to: input.to,
    line: thinLine(input.line),
    arriveBy: input.arriveBy,
    distanceM: Math.round(input.distanceM),
  };
  // The name is also sealed on its own, so contacts still see who arrived after the route is deleted.
  const body = {
    id,
    arrive_by: input.arriveBy,
    route: await seal(key, id, 'route', route),
    name: await seal(key, id, 'name', { name: input.name }),
  };
  type Started = { id: string; token: string; expires_at: number };
  let started: Started;
  try {
    started = await call<Started>('POST', '/api/hatid', body);
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== 'confirm_needed') throw err;
    await confirmItsYou();
    started = await call<Started>('POST', '/api/hatid', body);
  }
  const share: ActiveShare = {
    v: 1,
    id,
    key: keyText,
    token: started.token,
    seq: 0,
    name: input.name,
    to: input.to,
    deadlineAt: input.arriveBy,
    expiresAt: started.expires_at,
  };
  resetStatus();
  setShare(share);
  startPublisher();
  return share;
}

export async function answerCheckin(action: 'ok' | 'more' | 'tell'): Promise<void> {
  const share = getShare();
  if (!share) return;
  const view = await call<WalkerView>('POST', `/api/hatid/${share.id}/checkin`, { token: share.token, action });
  applyView(view);
}

/** Ends the share: the server deletes it and tells contacts who turned on messages. */
export async function stopShare(reason: 'arrived' | 'stopped'): Promise<void> {
  const share = getShare();
  if (!share) return;
  // Kept first: with no signal the publisher sends it later, so contacts are not told the walker is late.
  if (reason === 'arrived' && !share.arrived) setShare({ ...share, arrived: true });
  try {
    await call('DELETE', `/api/hatid/${share.id}`, { reason });
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 404) throw err;
  }
  ended(reason);
}

/** Stops every share of this account, on any phone. Answers with how many stopped. */
export async function stopEverywhere(): Promise<number> {
  const { ended: count } = await call<{ ended: number }>('DELETE', '/api/hatid', {});
  if (getShare()) ended('stopped');
  return count;
}

/** Turns on check-in messages for this phone. */
export async function enableCheckinMessages(): Promise<void> {
  const share = getShare();
  if (!share) return;
  const { outcome } = await subscribe(share.id, share.token);
  if (outcome === 'on') {
    await saveFollow({
      sid: share.id,
      role: 'walker',
      link: '/hatid/new',
      expiresAt: share.expiresAt,
      texts: { checkin: { title: m.notif_hatid_checkin_title(), body: m.notif_hatid_checkin_body() } },
    }).catch(() => {});
  }
  setStatus({ push: outcome === 'on' ? 'on' : outcome === 'unavailable' ? 'unavailable' : 'refused' });
}

/** A fresh link to send again (the key is kept on this phone only). */
export function linkFor(share: ActiveShare): string {
  return shareLink(location.origin, share.id, share.key);
}
