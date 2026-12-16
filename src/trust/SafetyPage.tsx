import { m } from '../i18n';
import { Info, Topic } from './Info';

export function Component() {
  return (
    <Info
      title={m.route_safety()}
      intro={m.trust_safety_aid()}
      tip={m.atlas_info_change()}
      to="/about/coverage"
      link={m.route_about_coverage()}
    >
      <a className="emergency" href="tel:911">
        {m.trust_safety_call()}
      </a>
      <Topic title={m.atlas_info_limits()}>
        <p>{m.atlas_info_more_limits()}</p>
        <p>{m.atlas_info_more_likely()}</p>
      </Topic>
      <Topic title={m.atlas_info_rain()}>
        <p>{m.mode_flood_more_map()}</p>
        <p>{m.atlas_info_more_flood()}</p>
        <p>{m.trust_safety_more_rain()}</p>
      </Topic>
      <Topic title={m.atlas_info_dark()}>
        <p>{m.atlas_info_more_dark()}</p>
      </Topic>
      <Topic title={m.atlas_info_help()}>
        <p>{m.atlas_civic_hatid_intro()}</p>
        <p>{m.atlas_info_more_help()}</p>
      </Topic>
    </Info>
  );
}
