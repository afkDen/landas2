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
          <a href="https://protomaps.com/">{m.trust_data_more_base()}</a>
          <p>{m.atlas_info_more_odbl()}</p>
          <a href="https://opendatacommons.org/licenses/odbl/1-0/">{m.trust_data_more_licence()}</a>
        </Topic>
        <Topic title={m.trust_data_more_names()}>
          <a href="https://psa.gov.ph/classification/psgc">{m.trust_data_more_psgc()}</a>
          <p>{m.trust_data_more_boundaries()}</p>
          <a href="https://data.humdata.org/dataset/cod-ab-phl">{m.trust_data_more_hdx()}</a>
        </Topic>
        <Topic title={m.terrain_title()}>
          <p>{m.terrain_intro()}</p>
          <a href="https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf">
            {m.terrain_licence()}
          </a>
          <p>{m.app_credit_terrain_notice()}</p>
          <p>{m.app_credit_terrain_liability()}</p>
          <p>{m.terrain_reuse()}</p>
        </Topic>
        <Topic title={m.atlas_info_weather()}>
          <p>{m.mode_rain_more_flood_map()}</p>
          <a href="https://huggingface.co/datasets/bettergovph/project-noah-hazard-maps">{m.app_credit_flood()}</a>
          <p>{m.trust_data_more_flood()}</p>
          <a href="https://open-meteo.com/">{m.app_credit_weather()}</a>
          <p>{m.trust_data_more_rain()}</p>
          <a href="https://creativecommons.org/licenses/by/4.0/">{m.trust_data_more_cc()}</a>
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
