import { Link } from 'react-router';
import { MapathonRows, useMapathons } from '../../community/Mapathons';
import { NearReportsList, NearReportsMap, useNearReports } from '../../community/NearReports';
import { m } from '../../i18n';
import { Icon } from '../../ui/Icon';
import { Rows, Section } from '../../ui/Page';
import { Turtle } from '../../ui/Turtle';
import '../../community/community.css';

/**
 * Help out: report a problem, see the problems reported around you and say whether they are still there, join a group that
 * checks streets, and find what you sent before.
 */
export function Component() {
  const near = useNearReports();
  const { load, retry } = useMapathons();
  return (
    <section className="r2-page" aria-labelledby="help-title">
      <div className="r2-page-inner cm-help">
        <section className="r2-hero r2-decal">
          <div>
            <h1 id="help-title">{m.shell_help_hero()}</h1>
            <p>{m.shell_help_hero_body()}</p>
            <div className="r2-actions">
              <Link className="r2-btn r2-btn-primary" to="/report/new">
                <Icon name="report" weight="bold" />
                {m.shell_help_pin()}
              </Link>
            </div>
          </div>
          <Turtle state="explaining" size={160} moving={false} />
        </section>
        <div className="r2-grid r2-grid-2 cm-help-grid">
          <NearReportsMap near={near} />
          <div className="r2-col">
            <NearReportsList near={near} />
          </div>
          <Section
            title={m.civic_mapathons()}
            id="help-mapathons"
            end={load.s === 'ready' && load.list.length > 0 && <Link className="r2-link" to="/community">{m.civic_mapathons_all()}</Link>}
          >
            <MapathonRows load={load} retry={retry} most={2} />
          </Section>
          <div className="r2-col">
            <Rows rows={[
              { key: 'mine', icon: 'report-open', tone: 'jade', title: m.route_my_reports(), sub: m.shell_sub_my_reports(), to: '/me/reports' },
              { key: 'how', icon: 'checked-partly', title: m.map_checked_more_about_link(), sub: m.shell_sub_coverage(), to: '/about/coverage' },
            ]} />
          </div>
        </div>
      </div>
    </section>
  );
}
