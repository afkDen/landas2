import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getMe } from '../account/api';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import { leftToCheck, listMapathons, type MapathonSummary } from './api';
import { Civic, Path } from './Civic';
import { useWaitingChecks } from './useChecks';
import './community.css';

type Load = { s: 'loading' } | { s: 'error' } | { s: 'ready'; list: MapathonSummary[] };

/**
 * "Help check streets" (SPEC AC18): the mapathons running now, each with how many streets still need a person.
 * Organisers and moderators get one extra link each; everything else is the same for everyone.
 */
export function Component() {
  const [load, setLoad] = useState<Load>({ s: 'loading' });
  const [roles, setRoles] = useState<string[]>([]);
  const { waiting, last } = useWaitingChecks();

  const fetchList = useCallback(() => {
    listMapathons().then(
      (list) => setLoad({ s: 'ready', list }),
      () => setLoad({ s: 'error' }),
    );
  }, []);
  const retry = () => {
    setLoad({ s: 'loading' });
    fetchList();
  };

  useEffect(() => {
    fetchList();
    getMe().then(
      (me) => setRoles(me?.roles.map((r) => r.role) ?? []),
      () => setRoles([]),
    );
  }, [fetchList]);

  const organiser = roles.includes('organiser') || roles.includes('admin');
  const moderator = roles.includes('moderator') || roles.includes('admin');

  return (
    <Civic
      className="community"
      title={m.community_title()}
      intro={m.community_intro()}
      note={
        <>
          <Turtle state="explaining" size={128} />
          <p>{m.community_tip()}</p>
        </>
      }
    >
      <p role="status" className="cm-status">
        {last?.sent ? m.community_sent_toast({ count: last.sent }) : ''}
      </p>
      {waiting > 0 && (
        <p className="cm-notice">
          <Icon name="save" />
          <span>{m.community_waiting({ count: waiting })}</span>
        </p>
      )}

      <section aria-labelledby="cm-list-title" className="cm-section">
        <h2 id="cm-list-title">{m.community_list_title()}</h2>
        <p className="cm-quiet">{m.community_list_body()}</p>
        {load.s === 'loading' && (
          <p className="cm-busy" aria-live="polite">
            <span className="cm-spinner" aria-hidden="true" />
            {m.community_loading()}
          </p>
        )}
        {load.s === 'error' && (
          <div className="cm-error">
            <p>{m.community_error()}</p>
            <button type="button" className="btn btn-secondary" onClick={retry}>
              {m.community_retry_button()}
            </button>
          </div>
        )}
        {load.s === 'ready' && load.list.length === 0 && (
          <div className="cm-empty">
            <p>{m.community_list_empty()}</p>
            <Link className="btn btn-primary" to="/report/new">
              <Icon name="report" />
              {m.offline_pin_title()}
            </Link>
          </div>
        )}
        {load.s === 'ready' && load.list.length > 0 && (
          <ul className="cm-list">
            {load.list.map((mp) => {
              const left = leftToCheck(mp.counts);
              return (
                <li key={mp.id}>
                  <Link className="cm-row" to={`/mapathon/${mp.id}`}>
                    <Icon name="layer-street-details" size={32} />
                    <span>
                      <span className="cm-row-name">{mp.name}</span>
                      <small>{left > 0 ? m.community_list_left({ count: left }) : m.community_list_done()}</small>
                    </span>
                    <svg className="cm-chev" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <nav className="cm-paths">
        {organiser && (
          <Path to="/community/new" icon="layers">
            {m.community_start_link()}
          </Path>
        )}
        {moderator && (
          <Path to="/community/review" icon="checked-partly">
            {m.community_review_link()}
          </Path>
        )}
        {load.s === 'ready' && load.list.length > 0 && (
          <Path to="/report/new" icon="report">
            {m.offline_pin_title()}
          </Path>
        )}
        <Path to="/me/reports" icon="report-open">
          {m.route_my_reports()}
        </Path>
        <Path to="/about/coverage" icon="layers">
          {m.map_checked_more_about_link()}
        </Path>
      </nav>
    </Civic>
  );
}
