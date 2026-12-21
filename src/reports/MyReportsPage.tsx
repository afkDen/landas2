import { Link } from 'react-router';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Col, Notice, Page, PageGrid, Section } from '../ui/Page';
import { HAZARD_UI } from './hazards';
import { Queue } from './Queue';
import { ReportSteps } from './ReportSteps';
import { SentReports } from './SentReports';
import './report.css';

/** Pins saved on this phone and reports already sent (/me/reports). */
export function Component() {
  return (
    <Page
      title={m.route_my_reports()}
      lead={m.share_reports_lead()}
      back={{ to: '/help', label: m.shell_help_title() }}
      actions={
        <Link className="r2-btn r2-btn-primary" to="/report/new">
          <Icon name="report" />
          {m.offline_pin_title()}
        </Link>
      }
    >
      <PageGrid>
        <Col>
          <Queue />
          <SentReports />
          <Section title={m.share_reports_quick()} id="rp-quick">
            <nav className="rp-tile-grid rp-tiles-3" aria-labelledby="rp-quick">
              {HAZARD_UI.map((h) => (
                <Link key={h.id} className="rp-tile" to={'/report/new#kind=' + h.id}>
                  <Icon name={h.icon} size={28} variant="tint" />
                  <span>{h.label()}</span>
                </Link>
              ))}
            </nav>
          </Section>
        </Col>
        <Col>
          <ReportSteps />
          <Notice title={m.atlas_needs_pin()}>{m.queue_time()}</Notice>
        </Col>
      </PageGrid>
    </Page>
  );
}
