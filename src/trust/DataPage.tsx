import { m } from '../i18n';
import { Info, Topic } from './Info';

export function Component() {
  return (
    <Info
      title={m.route_about_data()}
      intro={m.atlas_info_sources()}
      tip={m.atlas_info_age()}
      to="/about/coverage"
      link={m.route_about_coverage()}
    >
      <div data-scope="credits">
        <Topic title={m.atlas_info_streets()}>
          <a href="https://www.openstreetmap.org/copyright">{m.atlas_info_more_osm()}</a>
          <p>{m.atlas_info_more_odbl()}</p>
        </Topic>
        <Topic title={m.terrain_title()}>
          <p>{m.terrain_intro()}</p>
          <a href="https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf">{m.terrain_licence()}</a>
          <p>{m.terrain_notice()}</p>
          <p>{m.terrain_liability()}</p>
          <p>{m.terrain_reuse()}</p>
        </Topic>
        <Topic title={m.atlas_info_weather()}>
          <p>{m.mode_rain_more_flood_map()}</p>
          <a href="https://huggingface.co/datasets/bettergovph/project-noah-hazard-maps">{m.app_credit_flood()}</a>
          <p>{m.atlas_info_more_noah()}</p>
          <a href="https://open-meteo.com/">{m.app_credit_weather()}</a>
          <p>{m.atlas_info_more_cc()}</p>
        </Topic>
        <Topic title={m.atlas_info_type()}>
          <p>{m.atlas_info_more_fonts()}</p>
          <a href="/fonts/OFL.txt">{m.atlas_info_more_atkinson()}</a>
          <a href="/fonts/OFL-Fraunces.txt">{m.atlas_info_more_fraunces()}</a>
        </Topic>
      </div>
    </Info>
  );
}
