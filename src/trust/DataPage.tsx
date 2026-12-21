import { m } from '../i18n';
import { Rows, Section } from '../ui/Page';
import { Info, Topic, Topics } from './Info';

export function Component() {
  return (
    <Info
      title={m.route_about_data()}
      intro={m.atlas_info_sources()}
      tip={m.atlas_info_age()}
      name="data"
      side={(
        <Section title={m.share_trust_you()} id="info-you">
          <Rows rows={[
            { key: 'report', icon: 'report', tone: 'jade', title: m.share_trust_you_title(), sub: m.share_trust_you_sub(), to: '/report/new' },
            { key: 'check', icon: 'eye', tone: 'jade', title: m.route_community(), sub: m.share_trust_check_sub(), to: '/community' },
          ]} />
        </Section>
      )}
    >
      <Section title={m.share_trust_where()} id="info-where">
      <div data-scope="credits">
      <Topics>
        <Topic icon="layer-street-details" title={m.atlas_info_streets()} sub={m.share_trust_streets_sub()}>
          <a href="https://www.openstreetmap.org/copyright">{m.atlas_info_more_osm()}</a>
          <a href="https://protomaps.com/">{m.trust_data_more_base()}</a>
          <p>{m.atlas_info_more_odbl()}</p>
          <a href="https://opendatacommons.org/licenses/odbl/1-0/">{m.trust_data_more_licence()}</a>
        </Topic>
        <Topic icon="place" title={m.trust_data_more_names()} sub={m.share_trust_names_sub()}>
          <a href="https://psa.gov.ph/classification/psgc">{m.trust_data_more_psgc()}</a>
          <p>{m.trust_data_more_boundaries()}</p>
          <a href="https://data.humdata.org/dataset/cod-ab-phl">{m.trust_data_more_hdx()}</a>
        </Topic>
        <Topic icon="ramp" title={m.terrain_title()} sub={m.share_trust_hills_sub()}>
          <p>{m.terrain_intro()}</p>
          <a href="https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf">
            {m.terrain_licence()}
          </a>
          <p>{m.app_credit_terrain_notice()}</p>
          <p>{m.app_credit_terrain_liability()}</p>
          <p>{m.terrain_reuse()}</p>
        </Topic>
        <Topic icon="mode-rain" title={m.atlas_info_weather()} sub={m.share_trust_weather_sub()}>
          <p>{m.mode_rain_more_flood_map()}</p>
          <a href="https://huggingface.co/datasets/bettergovph/project-noah-hazard-maps">{m.app_credit_flood()}</a>
          <p>{m.trust_data_more_flood()}</p>
          <a href="https://open-meteo.com/">{m.app_credit_weather()}</a>
          <p>{m.trust_data_more_rain()}</p>
          <a href="https://creativecommons.org/licenses/by/4.0/">{m.trust_data_more_cc()}</a>
        </Topic>
        <Topic icon="eye" title={m.atlas_info_type()} sub={m.share_trust_type_sub()}>
          <p>{m.atlas_info_more_fonts()}</p>
          <a href="/fonts/OFL.txt">{m.atlas_info_more_atkinson()}</a>
          <a href="/fonts/OFL-Fraunces.txt">{m.atlas_info_more_fraunces()}</a>
        </Topic>
        <Topic icon="info" title={m.atlas_info_when()} sub={m.share_trust_age_sub()}>
          <p>{m.atlas_info_more_date()}</p>
        </Topic>
      </Topics>
      </div>
      </Section>
    </Info>
  );
}
