import { useParams } from 'react-router';
import { m } from '../i18n';
import { Civic, Path } from '../community/Civic';
import { Queue } from './Queue';

export function Component() {
  const { id } = useParams();
  return (
    <Civic title={m.route_report()} intro={m.atlas_civic_detail()}>
      <Queue id={id} />
      <Path to="/me/reports" icon="back">
        {m.route_my_reports()}
      </Path>
    </Civic>
  );
}
