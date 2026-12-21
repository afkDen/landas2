import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Rows, Section } from '../ui/Page';
import { Info, Topic, Topics } from './Info';

export function Component() {
  return (
    <Info
      title={m.route_safety()}
      intro={m.trust_safety_aid()}
      tip={m.atlas_info_change()}
      name="safety"
      side={(
        <Section title={m.share_trust_help()} id="info-help">
          <Rows rows={[
            { key: 'hatid', icon: 'share', tone: 'jade', title: m.share_trust_walk(), sub: m.share_trust_walk_sub(), to: '/hatid/new' },
            { key: 'report', icon: 'report', tone: 'jade', title: m.share_report_title(), sub: m.share_trust_report_sub(), to: '/report/new' },
          ]} />
        </Section>
      )}
    >
      <div className="r2-card info-911">
        <a className="r2-btn r2-btn-primary" href="tel:911">
          <Icon name="call" weight="bold" />
          {m.trust_safety_call()}
        </a>
        <p>{m.share_trust_911_sub()}</p>
      </div>
      <Section title={m.share_trust_do()} id="info-do">
        <Rows rows={[
          { key: 'look', icon: 'eye', tone: 'ok', title: m.share_trust_look(), sub: m.share_trust_look_sub() },
          { key: 'flood', icon: 'mode-flood', tone: 'warn', title: m.share_trust_flood(), sub: m.share_trust_flood_sub() },
          { key: 'night', icon: 'lamp', tone: 'ok', title: m.share_trust_night(), sub: m.share_trust_night_sub() },
        ]} />
      </Section>
      <Topics>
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
        <p>{m.share_trust_hatid_more()}</p>
        <p>{m.atlas_info_more_help()}</p>
      </Topic>
      </Topics>
    </Info>
  );
}
