import { Link } from 'react-router';
import { m } from '../../i18n';
import { Icon } from '../../ui/Icon';
import { Col, PageGrid, Rows, Section } from '../../ui/Page';
import { Turtle } from '../../ui/Turtle';

/**
 * Help out tab (shell placeholder until the Help out screen is rebuilt): the brand hero with the one main action,
 * then the ways to help and your own reports, each a link to the working screen behind it.
 */
export function Component() {
  return (
    <section className="r2-page" aria-labelledby="help-title">
      <div className="r2-page-inner">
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
        <PageGrid>
          <Col>
            <Section title={m.shell_help_ways()} id="help-ways">
              <Rows rows={[
                { key: 'check', icon: 'layer-street-details', tone: 'jade', title: m.route_community(), sub: m.shell_sub_community(), to: '/community' },
                { key: 'pin', icon: 'report-open', tone: 'jade', title: m.route_report_new(), sub: m.shell_help_hero_body(), to: '/report/new' },
                { key: 'hatid', icon: 'share', tone: 'jade', title: m.route_hatid_new(), sub: m.shell_sub_hatid(), to: '/hatid/new' },
              ]} />
            </Section>
          </Col>
          <Col>
            <Section title={m.shell_help_yours()} id="help-yours">
              <Rows rows={[
                { key: 'mine', icon: 'report-confirmed', tone: 'jade', title: m.route_my_reports(), sub: m.shell_sub_my_reports(), to: '/me/reports' },
                { key: 'how', icon: 'checked-partly', title: m.route_about_coverage(), sub: m.shell_sub_coverage(), to: '/about/coverage' },
              ]} />
            </Section>
          </Col>
        </PageGrid>
      </div>
    </section>
  );
}
