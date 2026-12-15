import { useParams } from 'react-router';
import { m } from '../i18n';
import { Civic, Path } from '../community/Civic';
import { Icon } from '../ui/Icon';

export function Component() {
  const { id } = useParams();
  return (
    <Civic
      className="civic-viewer"
      title={m.atlas_civic_hatid()}
      intro={id === 'check-in' ? m.atlas_civic_reminder() : m.atlas_civic_missing()}
    >
      <h2>{m.atlas_civic_contact()}</h2>
      <p>{m.atlas_civic_contact_body()}</p>
      <p>{m.atlas_civic_aid()}</p>
      <Path to="/safety" icon="info">
        {m.route_safety()}
      </Path>
      <a className="btn btn-secondary" href="tel:911">
        <Icon name="call" />
        {m.atlas_civic_call()}
      </a>
    </Civic>
  );
}
