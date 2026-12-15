import { Link, useParams } from 'react-router';
import { m } from '../i18n';
import { Turtle } from '../ui/Turtle';
import { Civic, Path } from './Civic';

export function Component() {
  const { id } = useParams();
  return (
    <Civic
      title={m.atlas_civic_group()}
      intro={id === 'local' ? m.atlas_civic_events() : m.atlas_civic_event_missing()}
      note={
        <>
          <Turtle state="idle" size={128} />
          <p>{m.atlas_civic_pair()}</p>
        </>
      }
    >
      <h2>{m.atlas_civic_pair_title()}</h2>
      <ol className="civic-steps">
        <li>{m.atlas_civic_meet()}</li>
        <li>{m.atlas_civic_compare()}</li>
        <li>{m.atlas_civic_once()}</li>
      </ol>
      <Link className="btn btn-primary" to="/audit/local">
        {m.atlas_civic_begin()}
      </Link>
      <Path to="/community" icon="back">
        {m.map_checked_more_help_link()}
      </Path>
    </Civic>
  );
}
