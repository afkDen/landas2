import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { formatDayMonth } from '../i18n/format';
import { PictureMap, boxShape, frame } from '../offline/PictureMap';
import { Rows } from '../ui/Page';
import { EmptyState, ErrorState, LoadingRows } from '../ui/States';
import { leftToCheck, listMapathons, type MapathonSummary } from './api';
import { listChecks } from './queue';
import type { QueuedCheck } from './queue-db';

export type MapathonsLoad = { s: 'loading' } | { s: 'error' } | { s: 'ready'; list: MapathonSummary[] };

export function useMapathons() {
  const [load, setLoad] = useState<MapathonsLoad>({ s: 'loading' });
  const fetchList = useCallback(() => {
    listMapathons().then(
      (list) => setLoad({ s: 'ready', list }),
      () => setLoad({ s: 'error' }),
    );
  }, []);
  useEffect(fetchList, [fetchList]);
  const retry = () => {
    setLoad({ s: 'loading' });
    fetchList();
  };
  return { load, retry };
}

/** Streets begun but not sent yet: they are kept on this phone, so they open with no signal. */
export function StartedStreets() {
  const [started, setStarted] = useState<QueuedCheck[]>([]);
  useEffect(() => {
    let live = true;
    listChecks().then(
      (all) => live && setStarted(all.filter((c) => c.state === 'draft').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3)),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  if (!started.length) return null;
  return (
    <Rows label={m.civic_started_label()} rows={started.map((c) => ({
      key: c.taskId, icon: 'save', title: c.street.name ?? m.community_audit_unnamed(), sub: m.civic_started_sub(), to: `/audit/${c.taskId}?m=${c.mapathonId}`,
    }))} />
  );
}

/** The streets begun on this phone, then the mapathons running now: name, how far along in words, and until when. */
export function MapathonRows(props: { load: MapathonsLoad; retry: () => void; most?: number }) {
  return (
    <>
      <StartedStreets />
      <Running {...props} />
    </>
  );
}

function Running({ load, retry, most }: { load: MapathonsLoad; retry: () => void; most?: number }) {
  if (load.s === 'loading') return <LoadingRows count={2} label={m.community_loading()} />;
  if (load.s === 'error') return <ErrorState title={m.community_error()} onRetry={retry} />;
  if (!load.list.length)
    return (
      <div className="r2-card">
        <EmptyState title={m.civic_mapathons_none()} object="mapathon" action={<Link className="r2-link" to="/community/new">{m.civic_mapathons_begin()}</Link>}>
          {m.civic_mapathons_none_body()}
        </EmptyState>
      </div>
    );
  return (
    <Rows rows={load.list.slice(0, most).map((mp) => {
      const left = leftToCheck(mp.counts);
      return {
        key: mp.id, icon: 'layer-street-details', tone: 'jade', title: mp.name, to: `/mapathon/${mp.id}`,
        sub: (
          <>
            {left > 0 ? m.civic_progress({ done: mp.counts.total - left, total: mp.counts.total }) : m.community_list_done()}
            {mp.endsAt && <><br />{m.civic_until({ date: formatDayMonth(new Date(mp.endsAt)) })}</>}
          </>
        ),
      };
    })} />
  );
}

/** Room around each area for the name beside it. */
function roomy([w, s, e, n]: MapathonSummary['bbox']): [number, number, number, number] {
  const x = Math.max((e - w) / 2, 0.002);
  const y = Math.max((n - s) / 2, 0.002);
  return [w - x, s - y, e + x, n + y];
}

/** Where the mapathons are. */
export function MapathonsMap({ list }: { list: readonly MapathonSummary[] }) {
  const shapes = useMemo(() => list.map((mp) => boxShape(mp.bbox)), [list]);
  const places = useMemo(() => list.map((mp) => ({ id: mp.id, name: mp.name, lon: (mp.bbox[0] + mp.bbox[2]) / 2, lat: (mp.bbox[1] + mp.bbox[3]) / 2 })), [list]);
  return <PictureMap shapes={shapes} places={places} view={frame(list.map((mp) => roomy(mp.bbox)))} label={m.civic_mapathons_map()} />;
}

/** The three steps of a street check, the same words wherever they appear. */
export function HowRows() {
  return (
    <Rows rows={[
      { key: 'walk', icon: 'navigate', tone: 'jade', title: m.civic_how_walk(), sub: m.civic_how_walk_body() },
      { key: 'look', icon: 'eye', tone: 'jade', title: m.civic_how_look(), sub: m.civic_how_look_body() },
      { key: 'two', icon: 'state-ok', tone: 'jade', title: m.civic_how_two(), sub: m.civic_how_two_body() },
    ]} />
  );
}
