import { Link } from 'react-router';
import { m } from '../i18n';
import { Turtle } from '../ui/Turtle';
import { Icon } from '../ui/Icon';
import { Civic, Path } from './Civic';

export function Component() {
  return (
    <Civic
      title={m.map_checked_more_help_link()}
      intro={m.atlas_civic_intro()}
      note={
        <>
          <Turtle state="explaining" size={128} />
          <p>{m.atlas_civic_tip()}</p>
        </>
      }
    >
      <h2>{m.atlas_civic_solo()}</h2>
      <p>{m.atlas_civic_solo_detail()}</p>
      <Link className="btn btn-primary" to="/audit/local">
        <Icon name="layer-street-details" />
        {m.atlas_civic_begin()}
      </Link>
      <nav>
        <Path to="/report/new" icon="report">
          {m.offline_pin_title()}
        </Path>
        <Path to="/me/reports" icon="report-open">
          {m.route_my_reports()}
        </Path>
        <Path to="/mapathon/local" icon="crossing">
          {m.atlas_civic_group()}
        </Path>
        <Path to="/about/coverage" icon="layers">
          {m.map_checked_more_about_link()}
        </Path>
      </nav>
    </Civic>
  );
}
