import { Link } from 'react-router';
import { m } from '../i18n';
import { Turtle } from '../ui/Turtle';
import { Icon } from '../ui/Icon';
import { Civic } from '../community/Civic';
import { Queue } from './Queue';
import { SentReports } from './SentReports';
import './report.css';

export function Component() {
  return (
    <Civic
      title={m.route_my_reports()}
      intro={m.atlas_civic_queue()}
      note={
        <>
          <Turtle state="idle" size={128} />
          <p>{m.atlas_civic_auto()}</p>
        </>
      }
    >
      <Queue />
      <SentReports />
      <Link className="btn btn-primary" to="/report/new">
        <Icon name="report" />
        {m.offline_pin_title()}
      </Link>
    </Civic>
  );
}
